import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ticker } from '../lib/format';

const REST = '/ext/api/v1';
const WS = 'wss://api.starknet.extended.exchange/stream.extended.exchange/v1';

async function ext<T>(path: string): Promise<T> {
  const r = await fetch(REST + path);
  const body = await r.json().catch(() => null);
  if (!r.ok || !body || body.status !== 'OK') {
    throw new Error(body?.error?.message || r.statusText || 'Extended API error');
  }
  return body.data as T;
}

export interface ExtMarket {
  name: string;
  uiName: string;
  category: string;
  assetName: string;
  assetPrecision: number;
  description: string;
  active: boolean;
  status: string;
  marketStats: {
    dailyVolume: string;
    dailyPriceChangePercentage: string;
    dailyLow: string;
    dailyHigh: string;
    lastPrice: string;
    askPrice: string;
    bidPrice: string;
    markPrice: string;
    indexPrice: string;
    fundingRate: string;
    nextFundingRate: number;
    openInterest: string;
    openInterestBase: string;
  };
  tradingConfig: { maxLeverage: string; minPriceChange: string; minOrderSize: string };
}

export function useExtMarkets() {
  const q = useQuery({
    queryKey: ['ext-markets'],
    queryFn: () => ext<ExtMarket[]>('/info/markets'),
    refetchInterval: 10_000,
    staleTime: 5_000,
  });
  const index = useMemo(() => {
    const byName = new Map<string, ExtMarket>();
    const byLower = new Map<string, ExtMarket>();
    for (const m of q.data || []) {
      byName.set(m.name, m);
      byLower.set(m.name.toLowerCase(), m);
    }
    return { byName, byLower };
  }, [q.data]);
  const resolve = (explorerName: string | null | undefined): ExtMarket | undefined => {
    if (!explorerName) return undefined;
    const t = ticker(explorerName);
    for (const c of [t + '-USD', t, t.replace(/-USD$/, '') + '-USD']) {
      const m = index.byName.get(c) || index.byLower.get(c.toLowerCase());
      if (m) return m;
    }
    return undefined;
  };
  return { ...q, resolve, byName: index.byName };
}

export type CandleType = 'trades' | 'mark-prices' | 'index-prices';
export type Interval = 'PT1M' | 'PT5M' | 'PT15M' | 'PT30M' | 'PT1H' | 'PT2H' | 'PT4H' | 'P1D';
export const INTERVALS: [Interval, string][] = [
  ['PT1M', '1m'], ['PT5M', '5m'], ['PT15M', '15m'], ['PT1H', '1h'], ['PT4H', '4h'], ['P1D', '1D'],
];

export interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number }
interface RawCandle { o: string; h: string; l: string; c: string; v?: string; T: number }

const toCandle = (c: RawCandle): Candle => ({
  time: Math.floor(c.T / 1000), open: +c.o, high: +c.h, low: +c.l, close: +c.c, volume: c.v ? +c.v : 0,
});

export const fetchCandles = async (market: string, type: CandleType, interval: Interval, limit = 1000) => {
  const raw = await ext<RawCandle[]>(`/info/candles/${market}/${type}?interval=${interval}&limit=${limit}`);
  const out = raw.map(toCandle).sort((a, b) => a.time - b.time);
  return out.filter((c, i) => i === 0 || c.time !== out[i - 1].time);
};

export function useStream(path: string | null, onMessage: (msg: any) => void): boolean {
  const handler = useRef(onMessage);
  handler.current = onMessage;
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!path) return;
    let ws: WebSocket | null = null;
    let closed = false;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      ws = new WebSocket(WS + path);
      ws.onopen = () => { retry = 0; setLive(true); };
      ws.onmessage = e => {
        try { handler.current(JSON.parse(e.data)); } catch {}
      };
      ws.onclose = () => {
        setLive(false);
        if (!closed) timer = setTimeout(open, Math.min(15_000, 1000 * 2 ** retry++));
      };
      ws.onerror = () => ws?.close();
    };
    open();
    return () => {
      closed = true;
      clearTimeout(timer);
      ws?.close();
      setLive(false);
    };
  }, [path]);
  return live;
}

export const candleStreamPath = (market: string, type: CandleType, interval: Interval) =>
  `/candles/${market}/${type}?interval=${interval}`;

export const parseStreamCandle = (msg: any): Candle | null => {
  const c = Array.isArray(msg?.data) ? msg.data[msg.data.length - 1] : msg?.data;
  return c && c.T != null ? toCandle(c) : null;
};

export interface Trade { id: string; side: 'BUY' | 'SELL'; price: number; qty: number; t: number; type: string }
interface RawTrade { i: number | string; m: string; S: 'BUY' | 'SELL'; tT: string; T: number; p: string; q: string }
const toTrade = (r: RawTrade): Trade => ({ id: String(r.i), side: r.S, price: +r.p, qty: +r.q, t: r.T, type: r.tT });

export function useTrades(market: string | undefined, max = 60) {
  const [trades, setTrades] = useState<Trade[]>([]);
  useEffect(() => { setTrades([]); }, [market]);
  const live = useStream(market ? `/publicTrades/${market}` : null, msg => {
    const rows: RawTrade[] = Array.isArray(msg?.data) ? msg.data : [];
    if (!rows.length) return;
    setTrades(prev => {
      const seen = new Set(prev.map(t => t.id));
      const fresh = rows.map(toTrade).filter(t => !seen.has(t.id)).sort((a, b) => b.t - a.t);
      return [...fresh, ...prev].slice(0, max);
    });
  });
  return { trades, live };
}

export function useFundingHistory(market: string | undefined, days = 7) {
  return useQuery({
    queryKey: ['ext-funding', market, days],
    enabled: !!market,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const end = Date.now(), start = end - days * 86400_000;
      const rows = await ext<{ f: string; T: number }[]>(
        `/info/${market}/funding?startTime=${start}&endTime=${end}&limit=1000`);
      return rows.map(r => ({ t: Math.floor(r.T / 1000), rate: +r.f })).sort((a, b) => a.t - b.t);
    },
  });
}
