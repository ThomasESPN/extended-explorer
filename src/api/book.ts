import { useEffect, useMemo, useReducer } from 'react';

const WS = 'wss://api.starknet.extended.exchange/stream.extended.exchange/v1/orderbooks/';
const NOTIFY_MS = 120;
const LINGER_MS = 5000;

export interface BookState {
  market: string;
  bids: Map<number, number>;
  asks: Map<number, number>;
  seq: number;
  ts: number;
  live: boolean;
  version: number;
}

interface RawLevel { p: string; q: string; c?: string }

class BookStore {
  state: BookState;
  private subs = new Set<() => void>();
  private ws: WebSocket | null = null;
  private retry = 0;
  private closed = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private notifyTimer: ReturnType<typeof setTimeout> | null = null;
  refs = 0;
  lingerTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(public market: string) {
    this.state = { market, bids: new Map(), asks: new Map(), seq: 0, ts: 0, live: false, version: 0 };
    this.open();
  }

  private open() {
    const ws = new WebSocket(WS + encodeURIComponent(this.market));
    this.ws = ws;
    ws.onopen = () => { this.retry = 0; };
    ws.onmessage = e => {
      let m: any;
      try { m = JSON.parse(e.data); } catch { return; }
      this.onMessage(m, ws);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.state.live = false;
      this.schedule();
      if (!this.closed) this.reconnectTimer = setTimeout(() => this.open(), Math.min(10_000, 500 * 2 ** this.retry++));
    };
    ws.onerror = () => ws.close();
  }

  private onMessage(m: any, ws: WebSocket) {
    const d = m?.data;
    if (!d) return;
    const type = m.type || d.t;
    const s = this.state;
    if (type === 'SNAPSHOT') {
      s.bids = new Map();
      s.asks = new Map();
      for (const l of d.b as RawLevel[]) { const q = +l.q; if (q > 0) s.bids.set(+l.p, q); }
      for (const l of d.a as RawLevel[]) { const q = +l.q; if (q > 0) s.asks.set(+l.p, q); }
      s.live = true;
    } else if (type === 'DELTA') {
      if (!s.live || m.seq !== s.seq + 1) {
        s.live = false;
        ws.close();
        return;
      }
      const apply = (side: Map<number, number>, levels: RawLevel[]) => {
        for (const l of levels) {
          const p = +l.p;
          const size = l.c != null ? +l.c : (side.get(p) || 0) + +l.q;
          if (size > 0) side.set(p, size); else side.delete(p);
        }
      };
      apply(s.bids, d.b || []);
      apply(s.asks, d.a || []);
    } else {
      return;
    }
    s.seq = m.seq;
    s.ts = m.ts;
    this.schedule();
  }

  private schedule() {
    if (this.notifyTimer) return;
    this.notifyTimer = setTimeout(() => {
      this.notifyTimer = null;
      this.state.version++;
      this.subs.forEach(f => f());
    }, NOTIFY_MS);
  }

  subscribe(f: () => void) {
    this.subs.add(f);
    return () => { this.subs.delete(f); };
  }

  destroy() {
    this.closed = true;
    clearTimeout(this.reconnectTimer);
    if (this.notifyTimer) clearTimeout(this.notifyTimer);
    this.ws?.close();
    this.ws = null;
  }
}

const stores = new Map<string, BookStore>();

function acquire(market: string): BookStore {
  let s = stores.get(market);
  if (!s) { s = new BookStore(market); stores.set(market, s); }
  clearTimeout(s.lingerTimer);
  s.refs++;
  return s;
}

function release(market: string) {
  const s = stores.get(market);
  if (!s) return;
  s.refs--;
  if (s.refs <= 0) {
    s.lingerTimer = setTimeout(() => {
      if (s.refs <= 0) { s.destroy(); stores.delete(market); }
    }, LINGER_MS);
  }
}

export function watchBook(market: string, onChange: (b: BookState) => void): () => void {
  const s = acquire(market);
  const un = s.subscribe(() => onChange(s.state));
  if (s.state.version) onChange(s.state);
  return () => { un(); release(market); };
}

export interface Level { price: number; qty: number }

export function topLevels(b: BookState, n: number): { bids: Level[]; asks: Level[] } {
  const take = (side: Map<number, number>, desc: boolean) => {
    const prices = [...side.keys()].sort((x, y) => (desc ? y - x : x - y)).slice(0, n);
    return prices.map(p => ({ price: p, qty: side.get(p)! }));
  };
  return { bids: take(b.bids, true), asks: take(b.asks, false) };
}

export function useLiveBook(market: string | undefined, depth = 14) {
  const [version, bump] = useReducer((x: number) => x + 1, 0);
  const [state, setState] = useReducer((_: BookState | null, b: BookState | null) => b, null);
  useEffect(() => {
    if (!market) return;
    setState(null);
    return watchBook(market, b => { setState(b); bump(); });
  }, [market]);
  const top = useMemo(() => (state ? topLevels(state, depth) : null), [state, version, depth]);
  return { top, live: !!state?.live, ts: state?.ts ?? 0 };
}
