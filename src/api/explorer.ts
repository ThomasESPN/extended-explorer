import { useEffect, useSyncExternalStore } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';

export async function api<T>(path: string): Promise<T> {
  const r = await fetch(path);
  let body: any = null;
  try { body = await r.json(); } catch {}
  if (!r.ok) throw new Error((body && body.error) || r.statusText || 'Request failed');
  return body as T;
}

export type AssetType = 'Synthetic' | 'SpotCollateral' | 'VaultShareCollateral' | string;

export interface Asset {
  active: boolean;
  change_24h: number | null;
  funding_index: number | null;
  funding_24h?: number | null;
  holders: number;
  interest_cap_usd: number | null;
  interest_divergence_usd: number | null;
  last_price_ts: number;
  long: number;
  long_usd: number;
  name: string;
  oracle: { max_age_secs: number; quorum: number; sources: number } | null;
  ordinal: number;
  price: number;
  price_raw: number;
  quantum: number;
  resolution: number;
  settlement_asset: number | null;
  short: number;
  short_usd: number;
  token: string | null;
  type: AssetType;
}
export type Assets = Record<number, Asset>;

export interface SettlementRow {
  applied: number;
  block: number;
  block_time: number;
  chunks?: number;
  diff_bytes: number;
  engine_time: number;
  idx: number;
  positions_changed: number;
  slots: number;
  t: number;
  tx: string;
  events_root?: string;
  fulfillment_root?: string;
  new_root?: string;
  prev_root?: string;
}

export interface ChangeRow {
  id?: number;
  field: string;
  new: any;
  old: any;
  settle: number;
  subject: string;
  t?: number;
}

export interface Totals {
  collateral: Record<string, string>;
  deleveragable: number;
  fee_tv: string;
  funded: number;
  insurance_tv: string | number;
  liquidatable: number;
  open: number;
  open_interest: string;
  positions: number;
  total_value: string;
  unlabelled: number;
  vault_shares: number;
  vault_tv: string | number;
}

export interface Summary {
  latest: SettlementRow | null;
  positions: number;
  recent: SettlementRow[];
  recent_changes: ChangeRow[];
  state_root: string;
  status: {
    caught_up: boolean;
    chain_head: number;
    contract: string;
    cursor: number;
    custody: Record<string, string>;
    custody_active: boolean;
    halted: string | null;
    last_error: string | null;
    treasury: string;
  };
  system: {
    active_synthetics: number;
    exchange_time: number;
    governance: { address: string; chain_id: number; nonce: number; verifying_contract: string };
    import: any;
    last_funding_ts: number;
    max_funding_interval: number;
    max_price_interval: number;
    registered_assets: number;
    timestamp: number;
    vault: {
      asset_ordinal: number;
      last_tv_check_ts: number;
      limit_percent: number;
      max_tv_loss: number;
      position_id: number;
      total_shares: number;
      tv_at_check: number;
    };
  };
  totals: Totals;
  unlabelled: number;
}

export interface TotalsPoint { data: Totals; settle: number; t: number }

export interface Bet {
  cushion: number;
  exposure_usd: number;
  leverage: number;
  position: number;
  role: string | null;
  top: { asset: number; name: string; side: 'long' | 'short'; size: number; value_usd: number } | null;
  total_risk_usd: number;
  total_value_usd: number;
}
export interface Move {
  action: string; asset: number; name: string; position: number; settle: number;
  side: string; size: number; t: number; value_usd: number;
}
export interface Rekt {
  asset: number; liquidator: number; liquidator_role: string | null; name: string; position: number;
  raw_size: number; settle: number; size: number; t: number; value_usd: number;
}
export interface MiniMapData {
  asset: number; down_usd: number[]; up_usd: number[]; hi: number; lo: number;
  in_range_usd: number; name: string; total_usd: number;
}
export interface Trouble { position: number; state: string; total_value_usd: number; total_risk_usd: number }
export interface Arena {
  bets: Bet[];
  crowd: { asset: number; long_holders: number; name: string; open_interest_usd: number; short_holders: number }[];
  danger: Bet[];
  degens: Bet[];
  edge: Bet[];
  maps: MiniMapData[];
  moves: Move[];
  rekt: Rekt[];
  settle: number;
  step: number;
  trouble: Trouble[];
  whales: Bet[];
}

export interface MarketDetail {
  asset: Asset;
  changes: ChangeRow[];
  config: any;
  open_interest: { holders: number; long: string; settle: number; short: string; t: number }[];
  price_scale: number;
  prices: { funding_index: number; price: number; settle: number; t: number }[];
  resolution: number | null;
  top_holders: { position: number; size: number; value_usd: number }[];
}

export interface Liquidations {
  down_usd: number[]; up_usd: number[]; now_long_usd: number; now_short_usd: number; price: number; step: number;
}

export interface Balance {
  asset: number; balance_raw: number; effective_raw?: string; name: string | null;
  size: number; type: string; value_usd: number;
}
export interface Effect { data: Record<string, any>; kind: string; settle: number; t: number; idx?: number; position?: number | null }
export interface PositionDetail {
  effects: Effect[];
  history: { asset: number; balance: number; settle: number; t: number }[];
  position: {
    balances: Balance[];
    id: number;
    leverage: number | null;
    owner_address: string | null;
    owner_public_key: string;
    role: string | null;
    state: string;
    total_risk_usd: number;
    total_value_usd: number;
  } | null;
}

export interface SettlementDetail {
  balances: { asset: number; balance: number; position: number }[];
  changes: ChangeRow[];
  effects: (Effect & { idx: number; position: number | null })[];
  settlement: SettlementRow & { chunks: number; events_root: string; fulfillment_root: string; new_root: string; prev_root: string };
  totals: Totals;
}

export interface SearchHit { id: number; kind: 'position' | 'market' | 'settlement'; name?: string }

const MIN = 60_000;

export const useAssets = () =>
  useQuery({
    queryKey: ['markets'],
    queryFn: async () => Object.fromEntries((await api<Asset[]>('/api/markets')).map(a => [a.ordinal, a])) as Assets,
    staleTime: MIN,
    refetchInterval: MIN,
  });

export const useSummary = () =>
  useQuery({ queryKey: ['summary'], queryFn: () => api<Summary>('/api/summary'), refetchInterval: 30_000 });

export const useTotals = (since: number) =>
  useQuery({
    queryKey: ['totals', since],
    queryFn: () => api<TotalsPoint[]>('/api/totals?since=' + since),
    placeholderData: keepPreviousData,
  });

export const useArena = () =>
  useQuery({ queryKey: ['arena'], queryFn: () => api<Arena>('/api/arena'), refetchInterval: 30_000 });

export const useMarket = (ordinal: number, since: number) =>
  useQuery({
    queryKey: ['market', ordinal, since],
    queryFn: () => api<MarketDetail>(`/api/markets/${ordinal}?since=${since}`),
    placeholderData: keepPreviousData,
    refetchInterval: MIN,
  });

export const useLiquidations = (ordinal: number) =>
  useQuery({
    queryKey: ['liq', ordinal],
    queryFn: () => api<Liquidations>(`/api/markets/${ordinal}/liquidations`).catch(() => null),
    refetchInterval: MIN,
  });

export const usePosition = (id: number) =>
  useQuery({ queryKey: ['position', id], queryFn: () => api<PositionDetail>('/api/positions/' + id), refetchInterval: MIN });

export const fetchPosition = (id: number) => api<PositionDetail>('/api/positions/' + id);

const OWNERS_KEY = 'xx:owners';
type OwnerMap = Record<string, string | null>;
const ownerStore: OwnerMap = (() => {
  try { return JSON.parse(localStorage.getItem(OWNERS_KEY) || '{}'); } catch { return {}; }
})();

const OWNERS_BATCH = 100;
const queued = new Set<string>();
const inflight = new Set<string>();
const failed = new Set<string>();
const ownerListeners = new Set<() => void>();
let ownerVersion = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function requestOwners(ids: number[]) {
  for (const id of ids) {
    const k = String(id);
    if (!(k in ownerStore) && !inflight.has(k)) { failed.delete(k); queued.add(k); }
  }
  if (queued.size && !flushTimer) flushTimer = setTimeout(flushOwners, 10);
}

async function flushOwners() {
  flushTimer = null;
  const all = [...queued];
  queued.clear();
  all.forEach(k => inflight.add(k));
  await Promise.all(Array.from({ length: Math.ceil(all.length / OWNERS_BATCH) }, async (_, i) => {
    const chunk = all.slice(i * OWNERS_BATCH, (i + 1) * OWNERS_BATCH);
    try { Object.assign(ownerStore, await api<OwnerMap>('/owners?ids=' + chunk.join(','))); } catch {}
    chunk.forEach(k => { inflight.delete(k); if (!(k in ownerStore)) failed.add(k); });
  }));
  try { localStorage.setItem(OWNERS_KEY, JSON.stringify(ownerStore)); } catch {}
  ownerVersion++;
  ownerListeners.forEach(l => l());
}

const subscribeOwners = (cb: () => void) => { ownerListeners.add(cb); return () => { ownerListeners.delete(cb); }; };
const ownerSnapshot = () => ownerVersion;

export function useOwners(ids: number[] | undefined) {
  const list = ids || [];
  useSyncExternalStore(subscribeOwners, ownerSnapshot, ownerSnapshot);
  const key = list.join(',');
  useEffect(() => { requestOwners(list); }, [key]);
  const owners = new Map<number, string | null>();
  for (const id of list) if (id in ownerStore) owners.set(id, ownerStore[id]);
  return { owners, loading: list.some(id => !(id in ownerStore) && !failed.has(String(id))) };
}

export function useOwner(id: number | null | undefined): string | null | undefined {
  const { owners, loading } = useOwners(id == null ? [] : [id]);
  if (id == null) return null;
  return owners.has(id) ? owners.get(id)! : loading ? undefined : null;
}

export const useSettlements = (before: string | null) =>
  useQuery({
    queryKey: ['settlements', before],
    queryFn: () => api<SettlementRow[]>('/api/settlements?limit=50' + (before ? '&before=' + before : '')),
    refetchInterval: before ? false : 30_000,
  });

export const useSettlement = (idx: number) =>
  useQuery({ queryKey: ['settlement', idx], queryFn: () => api<SettlementDetail>('/api/settlements/' + idx) });

export const useAtRisk = () =>
  useQuery({ queryKey: ['at-risk'], queryFn: () => api<Trouble[]>('/api/at-risk'), refetchInterval: 30_000 });

export const useChanges = (before: string | null) =>
  useQuery({
    queryKey: ['changes', before],
    queryFn: () => api<ChangeRow[]>('/api/config-log?limit=100' + (before ? '&before=' + before : '')),
  });

export const search = (q: string) => api<SearchHit[]>('/api/search?q=' + encodeURIComponent(q));

export const useSearch = (q: string) =>
  useQuery({ queryKey: ['search', q], queryFn: () => search(q), enabled: !!q });

export const fetchProof = (id: number) => api<unknown>(`/api/positions/${id}/proof`);

export const micro = (v: string | number | null | undefined) => (v == null ? NaN : +v / 1e6);

export function sizeOf(as: Assets | undefined, ordinal: number, raw: number): number {
  const a = as && as[ordinal];
  return a && a.resolution ? raw / a.resolution : raw;
}

export function dayRange(prices: MarketDetail['prices'], scale: number, now: number) {
  if (!prices.length || !(now > 0)) return null;
  const end = prices[prices.length - 1].t;
  const day = prices.filter(p => p.t >= end - 86400).map(p => p.price * scale);
  const before = prices.filter(p => p.t < end - 86400).pop();
  if (before) day.push(before.price * scale);
  day.push(now);
  return { lo: Math.min(...day) / now - 1, hi: Math.max(...day) / now - 1 };
}
