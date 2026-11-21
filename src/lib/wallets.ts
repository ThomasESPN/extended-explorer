import { useSyncExternalStore } from 'react';

export interface WatchList { id: string; name: string; wallets: string[]; created: number }
export interface WalletStore { names: Record<string, string>; lists: WatchList[] }

const KEY = 'xx:wallets';
const LEGACY_KEY = 'xx:watched';
export const NAME_MAX = 40;

export const norm = (addr: string) => addr.trim().toLowerCase();
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function sanitize(raw: any): WalletStore {
  const names: Record<string, string> = {};
  if (raw && typeof raw.names === 'object') {
    for (const [a, n] of Object.entries(raw.names)) {
      if (typeof n === 'string' && n.trim()) names[norm(a)] = n.trim().slice(0, NAME_MAX);
    }
  }
  const lists: WatchList[] = Array.isArray(raw?.lists)
    ? raw.lists
      .filter((l: any) => l && typeof l.name === 'string')
      .map((l: any) => ({
        id: typeof l.id === 'string' ? l.id : newId(),
        name: l.name.trim().slice(0, NAME_MAX) || 'Untitled',
        wallets: [...new Set<string>((Array.isArray(l.wallets) ? l.wallets : []).filter((w: any) => typeof w === 'string').map(norm))],
        created: Number(l.created) || Date.now(),
      }))
    : [];
  return { names, lists };
}

function load(): WalletStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return sanitize(JSON.parse(raw));
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || '[]');
    if (Array.isArray(legacy) && legacy.length) {
      return sanitize({ lists: [{ name: 'Watchlist', wallets: legacy }] });
    }
  } catch {}
  return { names: {}, lists: [] };
}

let state: WalletStore = load();
const listeners = new Set<() => void>();

function commit(next: WalletStore) {
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  listeners.forEach(l => l());
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', e => {
    if (e.key !== KEY) return;
    state = load();
    listeners.forEach(l => l());
  });
}

const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
const snapshot = () => state;

export const useWallets = () => useSyncExternalStore(subscribe, snapshot, snapshot);
export const useNickname = (addr: string | null | undefined) => {
  const s = useWallets();
  return addr ? s.names[norm(addr)] : undefined;
};
export const getNickname = (addr: string) => state.names[norm(addr)];

export function setNickname(addr: string, name: string) {
  const names = { ...state.names };
  const n = name.trim().slice(0, NAME_MAX);
  if (n) names[norm(addr)] = n; else delete names[norm(addr)];
  commit({ ...state, names });
}

const mapList = (id: string, f: (l: WatchList) => WatchList) =>
  commit({ ...state, lists: state.lists.map(l => (l.id === id ? f(l) : l)) });

export function createList(name: string, wallets: string[] = []): string {
  const id = newId();
  commit({
    ...state,
    lists: [...state.lists, { id, name: name.trim().slice(0, NAME_MAX) || 'Untitled', wallets: [...new Set(wallets.map(norm))], created: Date.now() }],
  });
  return id;
}
export const renameList = (id: string, name: string) =>
  mapList(id, l => ({ ...l, name: name.trim().slice(0, NAME_MAX) || l.name }));
export const deleteList = (id: string) => commit({ ...state, lists: state.lists.filter(l => l.id !== id) });
export const addToList = (id: string, addr: string) =>
  mapList(id, l => (l.wallets.includes(norm(addr)) ? l : { ...l, wallets: [norm(addr), ...l.wallets] }));
export const removeFromList = (id: string, addr: string) =>
  mapList(id, l => ({ ...l, wallets: l.wallets.filter(w => w !== norm(addr)) }));
export const toggleInList = (id: string, addr: string) => {
  const l = state.lists.find(x => x.id === id);
  if (l?.wallets.includes(norm(addr))) removeFromList(id, addr); else addToList(id, addr);
};

export const exportStore = () => JSON.stringify({ app: 'extended-explorer', version: 1, ...state }, null, 2);

export function importStore(text: string): { names: number; lists: number; wallets: number } {
  const incoming = sanitize(JSON.parse(text));
  const lists = state.lists.map(l => ({ ...l, wallets: [...l.wallets] }));
  let added = 0;
  for (const l of incoming.lists) {
    const same = lists.find(x => x.name.toLowerCase() === l.name.toLowerCase());
    if (same) {
      for (const w of l.wallets) if (!same.wallets.includes(w)) { same.wallets.push(w); added++; }
    } else {
      lists.push({ ...l, id: newId() });
      added += l.wallets.length;
    }
  }
  commit({ names: { ...state.names, ...incoming.names }, lists });
  return { names: Object.keys(incoming.names).length, lists: incoming.lists.length, wallets: added };
}
