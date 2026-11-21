import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { fetchPosition, search, useAssets, type Effect, type PositionDetail } from '../api/explorer';
import { HBars } from '../components/Bars';
import { PositionsPanel } from '../components/PositionsPanel';
import { effectDetail, KindPill } from '../components/shared';
import { DataTable, ErrorBox, Flash, Hex, Loading, Panel, PosLink, SettleLink, Stat } from '../components/ui';
import { ListMenu, NicknameEditor } from '../components/WalletTools';
import { ago, num, ticker, time, usd } from '../lib/format';
import { usePositionRows } from '../lib/positionRows';

const MAX_POSITIONS = 40;
const ACTIVITY_KEY = 'xx:walletActivity';
const STATE_RANK: Record<string, number> = { deleveragable: 0, liquidatable: 1, healthy: 2 };

export default function Wallet() {
  const addr = useParams().addr || '';
  const { data: as } = useAssets();
  const hits = useQuery({ queryKey: ['search', addr], queryFn: () => search(addr) });
  const ids = (hits.data || []).filter(h => h.kind === 'position').map(h => h.id).slice(0, MAX_POSITIONS);
  const results = useQueries({
    queries: ids.map(id => ({ queryKey: ['position', id], queryFn: () => fetchPosition(id), refetchInterval: 60_000 })),
  });
  const loaded = results.map((r, i) => ({ id: ids[i], d: r.data })).filter(r => r.d) as { id: number; d: PositionDetail }[];
  const open = loaded.filter(r => r.d.position);
  const { rows, accounts, live } = usePositionRows(open.map(r => r.d), as);
  const [showActivity, setShowActivity] = useState(() => {
    try { return localStorage.getItem(ACTIVITY_KEY) !== 'collapsed'; } catch { return true; }
  });
  const toggleActivity = () => setShowActivity(v => {
    try { localStorage.setItem(ACTIVITY_KEY, v ? 'collapsed' : 'open'); } catch {}
    return !v;
  });

  if (hits.isError) return <ErrorBox error={hits.error} />;
  if (!hits.data) return <Loading label="Looking up wallet" />;

  const head = (
    <header className="wallet-head">
      <div className="wallet-id">
        <span className="wallet-addr"><Hex v={addr} full /></span>
        <NicknameEditor addr={addr} big />
      </div>
      <ListMenu addr={addr} />
    </header>
  );
  if (!ids.length) {
    return <>{head}<div className="empty">No position is owned by this address. Search accepts EVM owner addresses and Stark keys.</div></>;
  }
  if (loaded.length < ids.length) return <>{head}<Loading label={`Loading positions ${loaded.length}/${ids.length}`} /></>;

  const tv = accounts.reduce((s, a) => s + a.tv, 0);
  const risk = accounts.reduce((s, a) => s + a.tr, 0);
  const tvLive = accounts.reduce((s, a) => s + a.tvLive, 0);
  const riskLive = accounts.reduce((s, a) => s + a.trLive, 0);
  const gross = rows.reduce((s, r) => s + Math.abs(r.value), 0);
  const pnl = rows.reduce((s, r) => s + (r.pnl ?? 0), 0);
  const pnlReady = rows.every(r => !r.pending);
  const priced = rows.filter(r => r.pnl != null).length;
  const byRank = (a: string, b: string) => (STATE_RANK[a] ?? 3) - (STATE_RANK[b] ?? 3);
  const worst = accounts.map(a => a.state).sort(byRank)[0];
  const worstLive = accounts.map(a => a.stateLive).sort(byRank)[0];

  const net = new Map<number, { name: string; value: number }>();
  for (const r of rows) {
    const e = net.get(r.asset) || { name: r.name, value: 0 };
    e.value += r.value;
    net.set(r.asset, e);
  }
  const collateral = new Map<number, { name: string; size: number; value: number }>();
  for (const b of open.flatMap(r => r.d.position!.balances).filter(b => b.type !== 'Synthetic')) {
    const e = collateral.get(b.asset) || { name: b.name || as?.[b.asset]?.name || 'asset ' + b.asset, size: 0, value: 0 };
    e.size += b.size; e.value += b.value_usd;
    collateral.set(b.asset, e);
  }
  const effects: (Effect & { position: number })[] = loaded
    .flatMap(r => r.d.effects.map(e => ({ ...e, position: r.id })))
    .sort((a, b) => b.t - a.t);

  return (
    <>
      {head}
      <div className="statstrip">
        <Stat big label={<>Total equity<span className="est">EST. LIVE</span></>}
          value={<Flash value={tvLive}>{usd(tvLive)}</Flash>}
          note={`${usd(tv)} proven at the last settlement · ${open.length} open position${open.length === 1 ? '' : 's'}`} />
        <Stat label={<>Total risk<span className="est">EST. LIVE</span></>}
          value={<Flash value={riskLive}>{usd(riskLive)}</Flash>}
          note={tvLive > 0 ? `risk / value ${(riskLive / tvLive * 100).toFixed(1)}% · proven ${usd(risk)}` : `proven ${usd(risk)}`} />
        <Stat label="Gross exposure" value={<Flash value={gross}>{usd(gross)}</Flash>} note={tvLive > 0 ? `${(gross / tvLive).toFixed(2)}× leverage at mark` : undefined} />
        <Stat label={<>Worst health<span className="est">EST. LIVE</span></>}
          value={worstLive ? <span className={'pill ' + worstLive}>{worstLive}</span> : '–'}
          note={worst && worst !== worstLive ? `${worst} at the last settlement` : undefined} />
        <Stat label="Unrealized PnL"
          value={!pnlReady ? '…' : priced === 0 ? '–' : <Flash value={pnl}><span className={pnl >= 0 ? 'up' : 'down'}>{pnl >= 0 ? '+' : ''}{usd(pnl)}</span></Flash>}
          note={!pnlReady ? undefined
            : priced === 0 ? 'no entry price available for these positions'
              : priced < rows.length ? `${rows.length - priced} of ${rows.length} positions without an entry price, not counted`
                : 'from estimated entry prices, at live mark'} />
      </div>

      <PositionsPanel
        rows={rows}
        live={live}
        sub="Mark, PnL, funding, exposure and liquidation prices follow the live mark. Entry prices are estimated from the proven prices of the settlements where each position grew."
      />

      <div className="grid2 wallet-side">
        <Panel title="Net exposure" sub="Signed notional per market at mark, all positions combined">
          {net.size
            ? <HBars fmt={usd} rows={[...net.entries()].sort((a, b) => Math.abs(b[1].value) - Math.abs(a[1].value)).slice(0, 12)
                .map(([o, e]) => ({ key: o, label: <Link to={'/market/' + o}>{ticker(e.name)}</Link>, value: e.value }))} />
            : <div className="empty">No exposure.</div>}
        </Panel>
        <Panel title="Collateral" pad={false}>
          <DataTable dense rows={[...collateral.entries()]} empty="No collateral."
            cols={[
              { label: 'Asset', get: ([, e]) => e.name, render: ([o, e]) => <Link to={'/market/' + o}>{e.name}</Link> },
              { label: 'Size', num: true, get: ([, e]) => e.size, render: ([, e]) => num(e.size) },
              { label: 'Value', num: true, get: ([, e]) => e.value, render: ([, e]) => usd(e.value) },
            ]} />
        </Panel>
      </div>

      <Panel
        title={<span title="Deposits, withdrawals and liquidations across every position">Activity <span className="muted">{effects.length}</span></span>}
        right={
          <button type="button" className="chevron" aria-expanded={showActivity} aria-controls="wallet-activity"
            aria-label={showActivity ? 'Collapse activity' : 'Expand activity'} onClick={toggleActivity}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        }
        pad={false}
        className={'collapsible' + (showActivity ? ' open' : '')}
      >
        <div className="collapse-body" id="wallet-activity"><div>
        <DataTable
          rows={effects}
          limit={50}
          empty="None recorded."
          cols={[
            { label: 'Settlement', get: r => r.settle, render: r => <SettleLink idx={r.settle} /> },
            { label: 'Time', get: r => r.t, render: r => <span title={time(r.t)}>{ago(r.t)}</span> },
            { label: 'Position', get: r => r.position, render: r => <PosLink id={r.position} /> },
            { label: 'Kind', get: r => r.kind, render: r => <KindPill kind={r.kind} /> },
            { label: 'Detail', render: r => <code className="wrap">{effectDetail(r.data, as)}</code> },
          ]}
        />
        </div></div>
      </Panel>
    </>
  );
}
