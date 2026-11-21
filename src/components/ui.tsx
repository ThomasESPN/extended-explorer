import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useOwner, type Assets } from '../api/explorer';
import { copy, heat, ok, pctText, short } from '../lib/format';
import { useNickname } from '../lib/wallets';

export function Flash({ value, children }: { value: number | null | undefined; children: ReactNode }) {
  const prev = useRef(value);
  const [tick, setTick] = useState<{ n: number; dir: 'up' | 'down' } | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = value;
    if (value == null || p == null || value === p || !isFinite(value) || !isFinite(p)) return;
    setTick(t => ({ n: (t?.n || 0) + 1, dir: value > p ? 'up' : 'down' }));
  }, [value]);
  return <span key={tick?.n || 0} className={'flash' + (tick ? ' flash-' + tick.dir : '')}>{children}</span>;
}

export function Panel({ title, sub, right, children, className = '', pad = true }: {
  title?: ReactNode; sub?: ReactNode; right?: ReactNode; children?: ReactNode; className?: string; pad?: boolean;
}) {
  return (
    <section className={'panel ' + className}>
      {(title || right) && (
        <header className="panel-head">
          <div>
            {title && <h3>{title}</h3>}
            {sub && <p className="panel-sub">{sub}</p>}
          </div>
          {right && <div className="panel-right">{right}</div>}
        </header>
      )}
      <div className={pad ? 'panel-body' : 'panel-body flush'}>{children}</div>
    </section>
  );
}

export function PageHead({ title, sub, right, crumbs }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; crumbs?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        {crumbs && <div className="crumbs">{crumbs}</div>}
        <h1>{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {right && <div className="page-head-right">{right}</div>}
    </div>
  );
}

export function Stat({ label, value, note, big, accent }: { label: ReactNode; value: ReactNode; note?: ReactNode; big?: boolean; accent?: boolean }) {
  return (
    <div className={'stat' + (big ? ' big' : '') + (accent ? ' accent' : '')}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {note && <div className="stat-note">{note}</div>}
    </div>
  );
}

export function KV({ rows }: { rows: ([ReactNode, ReactNode] | null | false)[] }) {
  return (
    <dl className="kv">
      {rows.filter(Boolean).map((r, i) => {
        const [k, v] = r as [ReactNode, ReactNode];
        return <div key={i}><dt>{k}</dt><dd>{v}</dd></div>;
      })}
    </dl>
  );
}

export function Tabs<T extends string>({ value, options, onChange, small }: {
  value: T; options: [T, ReactNode][]; onChange: (v: T) => void; small?: boolean;
}) {
  return (
    <div className={'seg' + (small ? ' small' : '')} role="tablist">
      {options.map(([k, label]) => (
        <button key={k} role="tab" aria-pressed={k === value} aria-selected={k === value} onClick={() => onChange(k)}>{label}</button>
      ))}
    </div>
  );
}

export const RANGES: [string, number][] = [['24h', 86400], ['7d', 604800], ['30d', 2592000], ['All', 1e10]];
export function RangeTabs({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return <Tabs small value={String(value)} options={RANGES.map(([l, s]) => [String(s), l])} onChange={v => onChange(+v)} />;
}

export function Pct({ v, digits = 2 }: { v: number | null | undefined; digits?: number }) {
  if (!ok(v)) return <span className="muted">–</span>;
  return <span className={v > 0 ? 'up' : v < 0 ? 'down' : ''}>{pctText(v, digits)}</span>;
}

export function Pill({ kind, children }: { kind?: string; children: ReactNode }) {
  return <span className={'pill ' + (kind || '')}>{children}</span>;
}

export function Side({ side }: { side: string }) {
  return <span className={'pill ' + side}>{side}</span>;
}

export function Fuse({ c }: { c: number }) {
  const width = Math.max(2, Math.sqrt(Math.min(1, Math.max(0, c) / 0.3)) * 100);
  return <div className="track"><div className="burn" style={{ width: width + '%', background: heat(c) }} /></div>;
}

export function Hex({ v, head = 10, tail = 6, full }: { v: string | null | undefined; head?: number; tail?: number; full?: boolean }) {
  const [done, setDone] = useState(false);
  if (!v) return <span className="muted">–</span>;
  return (
    <span className="hex">
      <code title={v}>{full ? v : short(v, head, tail)}</code>
      <button className="copy" title="Copy" onClick={e => {
        e.preventDefault(); e.stopPropagation(); copy(v); setDone(true); setTimeout(() => setDone(false), 1200);
      }}>{done ? '✓' : '⧉'}</button>
    </span>
  );
}

export const PosLink = ({ id }: { id: number | null | undefined }) =>
  id == null ? <span className="muted">–</span> : <Link className="pos" to={'/position/' + id}>#{id}</Link>;
export const SettleLink = ({ idx }: { idx: number }) => <Link to={'/settlement/' + idx}>#{idx}</Link>;
export const AssetLink = ({ as, o }: { as: Assets | undefined; o: number }) =>
  <Link to={'/market/' + o}>{as && as[o] ? as[o].name : 'asset ' + o}</Link>;
export function WalletLink({ addr, head = 6, tail = 4, note }: { addr: string; head?: number; tail?: number; note?: string }) {
  const name = useNickname(addr);
  const title = addr + (note ? '\n' + note : '');
  return name
    ? <Link className="nick wallet-link" to={"/wallet/" + addr} title={title}>{name}</Link>
    : <Link className="mono wallet-link" to={"/wallet/" + addr} title={title}>{short(addr, head, tail)}</Link>;
}

export function OwnerLink({ id }: { id: number | null | undefined }) {
  const owner = useOwner(id);
  if (id == null) return <span className="muted">–</span>;
  if (owner === undefined) return <span className="muted mono" title={'position #' + id}>0x…</span>;
  if (!owner) return <PosLink id={id} />;
  return <WalletLink addr={owner} note={'position #' + id} />;
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return <div className="loading"><span className="spinner" />{label}…</div>;
}

export function ErrorBox({ error }: { error: unknown }) {
  return (
    <div className="banner bad"><span className="icon">✕</span><span>{(error as Error)?.message || String(error)}</span></div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export interface Col<T> {
  label: ReactNode;
  get?: (r: T) => any;
  render?: (r: T) => ReactNode;
  num?: boolean;
  width?: string | number;
  className?: string;
}

export function DataTable<T>({ cols, rows, empty = 'Nothing here yet.', initialSort, limit, dense, rowKey, onRow }: {
  cols: Col<T>[];
  rows: T[];
  empty?: ReactNode;
  initialSort?: [number, 1 | -1];
  limit?: number;
  dense?: boolean;
  rowKey?: (r: T, i: number) => string | number;
  onRow?: (r: T) => void;
}) {
  const [sort, setSort] = useState<[number, 1 | -1] | null>(initialSort || null);
  const [shown, setShown] = useState(limit || Infinity);
  const sorted = useMemo(() => {
    if (!sort || !cols[sort[0]]?.get) return rows;
    const g = cols[sort[0]].get!;
    return [...rows].sort((a, b) => {
      const x = g(a), y = g(b);
      return (x > y ? 1 : x < y ? -1 : 0) * sort[1];
    });
  }, [rows, sort, cols]);
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="table-wrap">
      <table className={dense ? 'dense' : ''}>
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th key={i} className={(c.num ? 'num ' : '') + (c.get ? 'sortable' : '')} style={{ width: c.width }}
                aria-sort={sort && sort[0] === i ? (sort[1] > 0 ? 'ascending' : 'descending') : undefined}
                onClick={c.get ? () => setSort(s => [i, s && s[0] === i ? (-s[1] as 1 | -1) : c.num ? -1 : 1]) : undefined}>
                {c.label}
                {sort && sort[0] === i && <span className="arrow">{sort[1] > 0 ? '▲' : '▼'}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, shown).map((r, ri) => (
            <tr key={rowKey ? rowKey(r, ri) : ri} onClick={onRow ? () => onRow(r) : undefined} className={onRow ? 'clickable' : ''}>
              {cols.map((c, i) => (
                <td key={i} className={(c.num ? 'num ' : '') + (c.className || '')}>{c.render ? c.render(r) : String(c.get ? c.get(r) ?? '' : '')}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {sorted.length > shown && (
        <button className="more" onClick={() => setShown(s => s + (limit || 50))}>
          Show more ({(sorted.length - shown).toLocaleString()} left)
        </button>
      )}
    </div>
  );
}
