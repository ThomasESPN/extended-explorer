import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { api, sizeOf, type Assets, type MarketDetail, type PositionDetail } from '../api/explorer';
import { useExtMarkets } from '../api/extended';
import { useLiveMarks } from '../api/marks';

export interface PosRow {
  key: string;
  position: number;
  asset: number;
  name: string;
  side: 'long' | 'short';
  size: number;
  provenPx: number;
  mark: number | null;
  value: number;
  entry: number | null;
  liq: number | null;
  pnl: number | null;
  fundingRate: number | null;
  funding1h: number | null;
  pending: boolean;
  openedBeforeHistory: boolean;
}

export interface LiveAccount {
  id: number;
  tv: number; tr: number; state: string;
  tvLive: number; trLive: number; stateLive: string;
  exact: boolean;
}

type Hist = PositionDetail['history'][number];
const SINCE = [86_400, 604_800, 2_592_000, 7_776_000, 31_536_000, 1e10];
const HISTORY_CAP = 1000;

function currentLeg(hist: Hist[], size: (h: Hist) => number): { leg: Hist[]; sawOpen: boolean } {
  let start = 0, prev = 0, sawOpen = false;
  hist.forEach((h, i) => {
    const s = size(h);
    if (s === 0) { start = i + 1; sawOpen = true; }
    else if (prev !== 0 && Math.sign(s) !== Math.sign(prev)) { start = i; sawOpen = true; }
    prev = s;
  });
  return { leg: hist.slice(start), sawOpen };
}

function priceAt(md: MarketDetail, settle: number): number | null {
  const ps = md.prices;
  if (!ps.length) return null;
  if (ps[0].settle > settle) return ps[0].price * md.price_scale;
  let lo = 0, hi = ps.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ps[mid].settle <= settle) lo = mid; else hi = mid - 1;
  }
  return ps[lo].price * md.price_scale;
}

type Tiers = { tiers: number[]; first: number; step: number };
function tiersOf(md: MarketDetail | undefined): Tiers | null {
  const c = md?.config;
  if (!c?.risk_factor_tiers?.length) return null;
  return { tiers: c.risk_factor_tiers, first: +c.risk_factor_first_tier_boundary / 1e6, step: +c.risk_factor_tier_size / 1e6 };
}
function riskFactor(t: Tiers, notional: number): number {
  const i = notional <= t.first || !(t.step > 0) ? 0 : Math.min(t.tiers.length - 1, 1 + Math.floor((notional - t.first) / t.step));
  return t.tiers[i] / 1000;
}

const stateOf = (tv: number, tr: number) => (tv < 0 ? 'deleveragable' : tv < tr ? 'liquidatable' : 'healthy');

export function usePositionRows(details: PositionDetail[], as: Assets | undefined): { rows: PosRow[]; accounts: LiveAccount[]; live: boolean } {
  const ext = useExtMarkets();
  const now = Date.now() / 1000;
  const legs = details.flatMap(d => {
    const p = d.position;
    if (!p) return [];
    const truncated = d.history.length >= HISTORY_CAP;
    return p.balances.filter(b => b.type === 'Synthetic' && b.size !== 0).map(b => {
      const hist = d.history.filter(h => h.asset === b.asset).sort((x, y) => x.settle - y.settle);
      const { leg, sawOpen } = currentLeg(hist, h => sizeOf(as, h.asset, h.balance));
      const openedBeforeHistory = truncated && !sawOpen;
      return { p, b, leg: openedBeforeHistory ? [] : leg, openedBeforeHistory };
    });
  });

  const since = new Map<number, number>();
  for (const { b, leg } of legs) {
    const age = leg.length ? now - leg[0].t + 3600 : 0;
    since.set(b.asset, Math.max(since.get(b.asset) || 0, SINCE.find(s => s >= age) ?? 1e10));
  }
  const markets = [...since];
  const qs = useQueries({
    queries: markets.map(([o, s]) => ({
      queryKey: ['market', o, s],
      queryFn: () => api<MarketDetail>(`/api/markets/${o}?since=${s}`),
      staleTime: 60_000,
    })),
  });
  const mdOf = new Map(markets.map(([o], i) => [o, qs[i]]));

  const sig = legs.map(l => `${l.p.id}:${l.b.asset}:${l.b.balance_raw}:${l.leg.length}`).join() + '|' + qs.map(q => q.dataUpdatedAt).join();
  const entries = useMemo(() => legs.map(({ b, leg }) => {
    const md = mdOf.get(b.asset)?.data;
    if (!md || !leg.length) return null;
    let s = 0, avg = 0;
    for (const h of leg) {
      const nb = sizeOf(as, h.asset, h.balance);
      const P = priceAt(md, h.settle);
      if (P == null) continue;
      if (s === 0 || Math.sign(nb) !== Math.sign(s)) avg = P;
      else if (Math.abs(nb) > Math.abs(s)) avg = (avg * Math.abs(s) + P * (Math.abs(nb) - Math.abs(s))) / Math.abs(nb);
      s = nb;
    }
    return s ? avg : null;
  }), [sig]);

  const extOf = legs.map(({ b }) => ext.resolve(b.name));
  const stream = useLiveMarks(extOf.map(m => m?.name).filter(Boolean) as string[]);

  const accounts = new Map<number, LiveAccount & { legRiskProven: number }>();
  const legLive = legs.map(({ p, b }, i) => {
    const m = extOf[i];
    const mark = m ? stream.marks.get(m.name) ?? +m.marketStats.markPrice : null;
    const provenPx = b.value_usd / b.size;
    const px = mark ?? provenPx;
    const t = tiersOf(mdOf.get(b.asset)?.data);
    let a = accounts.get(p.id);
    if (!a) {
      a = { id: p.id, tv: p.total_value_usd, tr: p.total_risk_usd, state: p.state, tvLive: p.total_value_usd, trLive: 0, stateLive: p.state, exact: true, legRiskProven: 0 };
      accounts.set(p.id, a);
    }
    a.tvLive += b.size * (px - provenPx);
    const notional = Math.abs(b.size * px);
    if (t) {
      a.legRiskProven += Math.abs(b.value_usd) * riskFactor(t, Math.abs(b.value_usd));
      a.trLive += notional * riskFactor(t, notional);
    } else {
      a.exact = false;
    }
    return { mark, px, t };
  });
  for (const a of accounts.values()) {
    a.trLive = a.exact ? Math.max(0, a.tr - a.legRiskProven) + a.trLive : a.tr;
    a.stateLive = a.exact ? stateOf(a.tvLive, a.trLive) : a.state;
  }

  const rows: PosRow[] = legs.map(({ p, b, openedBeforeHistory }, i) => {
    const { mark, px, t } = legLive[i];
    const a = accounts.get(p.id)!;
    const m = extOf[i];
    const entry = entries[i] ?? null;

    let liq: number | null = null;
    if (t && a.exact) {
      const rf = riskFactor(t, Math.abs(b.size * px));
      const den = b.size - Math.abs(b.size) * rf;
      const v = px + (a.trLive - a.tvLive) / den;
      liq = den !== 0 && v > 0 && isFinite(v) ? v : null;
    }
    const rate = m ? +m.marketStats.fundingRate : null;
    return {
      key: p.id + ':' + b.asset,
      position: p.id,
      asset: b.asset,
      name: b.name || 'asset ' + b.asset,
      side: b.size > 0 ? 'long' : 'short',
      size: b.size,
      provenPx: b.value_usd / b.size,
      mark,
      value: px * b.size,
      entry,
      liq,
      pnl: entry != null ? (px - entry) * b.size : null,
      fundingRate: rate,
      funding1h: rate != null ? -rate * b.size * px : null,
      pending: !!mdOf.get(b.asset)?.isPending,
      openedBeforeHistory,
    };
  });

  for (const d of details) {
    const p = d.position;
    if (p && !accounts.has(p.id)) {
      accounts.set(p.id, { id: p.id, tv: p.total_value_usd, tr: p.total_risk_usd, state: p.state, tvLive: p.total_value_usd, trLive: p.total_risk_usd, stateLive: p.state, exact: true, legRiskProven: 0 });
    }
  }
  return { rows, accounts: [...accounts.values()], live: stream.live };
}
