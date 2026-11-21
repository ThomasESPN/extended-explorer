import { useEffect, useSyncExternalStore } from 'react';

const URL = 'wss://api.starknet.extended.exchange/stream.extended.exchange/v1/prices/mark';
const NOTIFY_MS = 250;
const LINGER_MS = 5000;

const marks = new Map<string, number>();
const watched = new Map<string, number>();
const listeners = new Set<() => void>();
let version = 0;
let live = false;
let ws: WebSocket | null = null;
let retry = 0;
let reconnect: ReturnType<typeof setTimeout> | null = null;
let closeTimer: ReturnType<typeof setTimeout> | null = null;
let notifyTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;

function notify(now = false) {
  if (now) { version++; listeners.forEach(l => l()); return; }
  dirty = true;
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    if (dirty) { dirty = false; version++; listeners.forEach(l => l()); }
  }, NOTIFY_MS);
}

function open() {
  if (ws || !watched.size) return;
  const s = new WebSocket(URL);
  ws = s;
  s.onopen = () => { retry = 0; live = true; notify(true); };
  s.onmessage = e => {
    try {
      const d = JSON.parse(e.data)?.data;
      const p = d ? +d.p : NaN;
      if (!(p > 0) || marks.get(d.m) === p) return;
      marks.set(d.m, p);
      if (watched.has(d.m)) notify();
    } catch {}
  };
  s.onclose = () => {
    if (ws === s) ws = null;
    if (live) { live = false; notify(true); }
    if (watched.size) reconnect = setTimeout(open, Math.min(15_000, 1000 * 2 ** retry++));
  };
  s.onerror = () => s.close();
}

function close() {
  if (reconnect) { clearTimeout(reconnect); reconnect = null; }
  const s = ws;
  ws = null;
  s?.close();
}

function watch(names: string[]) {
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
  names.forEach(n => watched.set(n, (watched.get(n) || 0) + 1));
  open();
  return () => {
    names.forEach(n => {
      const c = (watched.get(n) || 1) - 1;
      if (c) watched.set(n, c); else watched.delete(n);
    });
    if (!watched.size) closeTimer = setTimeout(() => { closeTimer = null; if (!watched.size) close(); }, LINGER_MS);
  };
}

const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
const snapshot = () => version;

export function useLiveMarks(names: string[]): { marks: ReadonlyMap<string, number>; live: boolean } {
  const key = [...new Set(names)].sort().join(',');
  useEffect(() => (key ? watch(key.split(',')) : undefined), [key]);
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return { marks, live };
}
