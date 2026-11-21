import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAssets } from '../api/explorer';
import { isEvmAddress, isStarkKey, price, short, ticker } from '../lib/format';
import { useWallets } from '../lib/wallets';

interface Item { label: string; hint: string; to: string }

export function routeFor(q: string): string {
  const s = q.trim().replace(/^#/, '');
  if (isEvmAddress(s) || (isStarkKey(s) && s.length < 66)) return '/wallet/' + s;
  return '/search?q=' + encodeURIComponent(s);
}

export function Search() {
  const nav = useNavigate();
  const { data: as } = useAssets();
  const wallets = useWallets();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !/input|textarea|select/i.test((e.target as HTMLElement).tagName))) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const items = useMemo<Item[]>(() => {
    const s = q.trim().replace(/^#/, '');
    if (!s) return [];
    const out: Item[] = [];
    if (/^\d+$/.test(s)) {
      out.push({ label: `Position #${s}`, hint: 'position', to: '/position/' + s });
      out.push({ label: `Settlement #${s}`, hint: 'settlement', to: '/settlement/' + s });
    }
    if (isEvmAddress(s)) out.push({ label: s, hint: 'EVM wallet', to: '/wallet/' + s });
    else if (isStarkKey(s)) out.push({ label: s, hint: s.length === 66 ? 'Stark key or tx' : 'Stark key', to: routeFor(s) });
    const low = s.toLowerCase();
    for (const [addr, name] of Object.entries(wallets.names)) {
      if (out.length < 6 && name.toLowerCase().includes(low)) out.push({ label: name, hint: 'wallet · ' + short(addr, 6, 4), to: '/wallet/' + addr });
    }
    for (const l of wallets.lists) {
      if (l.name.toLowerCase().includes(low)) out.push({ label: l.name, hint: `watchlist · ${l.wallets.length}`, to: '/watchlists?list=' + l.id });
    }
    const mk = Object.values(as || {})
      .filter(a => a.name.toLowerCase().includes(low))
      .sort((a, b) => b.long_usd - a.long_usd)
      .slice(0, 8)
      .map(a => ({ label: ticker(a.name), hint: `${a.type === 'Synthetic' ? 'perp' : 'collateral'} · ${price(a.price)}`, to: '/market/' + a.ordinal }));
    out.push(...mk);
    if (!out.length || !/^\d+$/.test(s)) out.push({ label: `Search “${s}”`, hint: 'all', to: '/search?q=' + encodeURIComponent(s) });
    return out;
  }, [q, as, wallets]);

  const go = (to: string) => {
    nav(to);
    setQ('');
    setOpen(false);
    input.current?.blur();
  };

  return (
    <form className="search" role="search" onSubmit={e => {
      e.preventDefault();
      if (items[sel]) go(items[sel].to);
      else if (q.trim()) go(routeFor(q));
    }}>
      <span className="search-icon" aria-hidden>⌕</span>
      <input
        ref={input}
        value={q}
        onChange={e => { setQ(e.target.value); setOpen(true); setSel(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(items.length - 1, s + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
          if (e.key === 'Escape') { setOpen(false); input.current?.blur(); }
        }}
        type="search"
        placeholder="Wallet, position, market, Stark key, tx…"
        aria-label="Search by position ID, EVM wallet, Stark key, market, or settlement transaction"
      />
      <kbd>⌘K</kbd>
      {open && items.length > 0 && (
        <ul className="search-drop" role="listbox">
          {items.map((it, i) => (
            <li key={it.to + i} role="option" aria-selected={i === sel}
              onMouseDown={e => { e.preventDefault(); go(it.to); }} onMouseEnter={() => setSel(i)}>
              <span className="mono">{it.label}</span>
              <span className="muted">{it.hint}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
