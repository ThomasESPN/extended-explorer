import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, Flash, Panel, Side } from './ui';
import { num, price, ticker, usd, usdFull } from '../lib/format';
import type { PosRow } from '../lib/positionRows';

const signed = (v: number) => <span className={v >= 0 ? 'up' : 'down'} title={usdFull(v)}>{v >= 0 ? '+' : ''}{usd(v)}</span>;
const dash = <span className="muted">–</span>;

export function PositionsPanel({ rows, title = 'Open positions', sub, live }: { rows: PosRow[]; title?: ReactNode; sub?: ReactNode; live?: boolean }) {
  const [market, setMarket] = useState('all');
  const [side, setSide] = useState<'all' | 'long' | 'short'>('all');
  const markets = [...new Map(rows.map(r => [String(r.asset), ticker(r.name)])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const shown = rows.filter(r => (market === 'all' || String(r.asset) === market) && (side === 'all' || r.side === side));
  const loading = (r: PosRow, v: ReactNode) => (r.pending ? <span className="muted">…</span> : v);

  return (
    <Panel
      title={<>{title} <span className={'live-dot' + (live ? ' on' : '')} title="Mark prices from the Extended WebSocket">{live ? 'live' : 'connecting'}</span></>}
      sub={sub}
      pad={false}
      right={rows.length > 0 && (
        <div className="filters">
          <select value={market} onChange={e => setMarket(e.target.value)} aria-label="Filter by market">
            <option value="all">All markets</option>
            {markets.map(([o, t]) => <option key={o} value={o}>{t}</option>)}
          </select>
          <div className="seg small" role="group" aria-label="Filter by side">
            {(['all', 'long', 'short'] as const).map(s => (
              <button key={s} aria-pressed={side === s} onClick={() => setSide(s)}>{s === 'all' ? 'All' : s === 'long' ? 'Long' : 'Short'}</button>
            ))}
          </div>
        </div>
      )}
    >
      <DataTable
        rows={shown}
        rowKey={r => r.key}
        initialSort={[2, -1]}
        limit={25}
        empty={rows.length ? 'No position matches these filters.' : 'No open perpetual positions.'}
        cols={[
          { label: 'Market', get: r => ticker(r.name), render: r => <Link to={'/market/' + r.asset}><b>{ticker(r.name)}</b></Link> },
          { label: 'Side', get: r => r.side, render: r => <Side side={r.side} /> },
          {
            label: 'Size', num: true, get: r => Math.abs(r.value),
            render: r => <span title={`${usd(Math.abs(r.value))} notional at mark`}>{num(Math.abs(r.size))} <span className="muted">{ticker(r.name)}</span></span>,
          },
          {
            label: 'Entry price', num: true, get: r => r.entry ?? -1,
            render: r => loading(r, r.entry != null
              ? <span title="Estimated: average of the proven prices at the settlements where the position grew">{price(r.entry)}</span>
              : r.openedBeforeHistory
                ? <span className="muted" title="Opened before the last 1,000 balance changes the explorer keeps for this account, so its entry cannot be estimated">n/a</span>
                : dash),
          },
          { label: 'Mark price', num: true, get: r => r.mark ?? r.provenPx, render: r => <Flash value={r.mark}>{price(r.mark ?? r.provenPx)}</Flash> },
          {
            label: 'Liq. price', num: true, get: r => r.liq ?? -1,
            render: r => loading(r, r.liq != null
              ? <Flash value={r.liq}><span className="liq-px" title={`Estimated at live mark: ${(((r.liq / (r.mark ?? r.provenPx)) - 1) * 100).toFixed(1)}% from mark, other markets unchanged`}>{price(r.liq)}</span></Flash>
              : <span className="muted" title="No liquidation price: collateral covers this leg">none</span>),
          },
          { label: 'PnL', num: true, get: r => r.pnl ?? 0, render: r => loading(r, r.pnl != null ? <Flash value={r.pnl}>{signed(r.pnl)}</Flash> : dash) },
          {
            label: 'Funding 1h', num: true, get: r => r.funding1h ?? 0,
            render: r => r.funding1h != null && r.fundingRate != null
              ? <span title={`Rate ${(r.fundingRate * 100).toFixed(4)}% per hour; positive rates are paid by longs`}><Flash value={r.funding1h}>{signed(r.funding1h)}</Flash> <span className="muted small">{(r.side === 'long' ? -r.fundingRate * 100 : r.fundingRate * 100).toFixed(4)}%</span></span>
              : dash,
          },
        ]}
      />
    </Panel>
  );
}
