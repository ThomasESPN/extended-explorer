import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchProof, sizeOf, useAssets, usePosition, useSummary, type Assets, type PositionDetail } from '../api/explorer';
import { HBars } from '../components/Bars';
import { PositionsPanel } from '../components/PositionsPanel';
import { usePositionRows } from '../lib/positionRows';
import { TimeChart } from '../components/TimeChart';
import { effectDetail, KindPill } from '../components/shared';
import {
  AssetLink, DataTable, ErrorBox, Flash, Hex, Loading, PageHead, Panel, Pill, SettleLink, Stat, Tabs, WalletLink,
} from '../components/ui';
import { ago, num, ticker, time, usd } from '../lib/format';
import { SERIES } from '../lib/theme';

function HistoryChart({ history, as }: { history: PositionDetail['history']; as: Assets | undefined }) {
  const assets = useMemo(() => [...new Set(history.map(h => h.asset))], [history]);
  const [pick, setPick] = useState<number | null>(null);
  const cur = pick ?? (assets.includes(0) ? 0 : assets[0]);
  const pts = useMemo(() => history.filter(h => h.asset === cur)
    .map(h => [h.t, sizeOf(as, h.asset, h.balance)] as [number, number])
    .sort((a, b) => a[0] - b[0]), [history, cur, as]);
  if (!assets.length) return null;
  const name = as?.[cur]?.name || 'asset ' + cur;
  return (
    <Panel title="Balance over time" sub="Balance after each settlement in which it changed. Settlements net every transaction in their window."
      right={assets.length > 1 && (
        <select value={cur} onChange={e => setPick(+e.target.value)}>
          {assets.map(a => <option key={a} value={a}>{as?.[a]?.name || 'asset ' + a}</option>)}
        </select>
      )}>
      <TimeChart zero series={[{ name, color: SERIES[assets.indexOf(cur) % SERIES.length], points: pts, kind: pts.length > 1 ? 'step' : 'line' }]} fmt={v => num(v)} />
    </Panel>
  );
}

export function ProofButton({ id }: { id: number }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button className="btn" disabled={busy} onClick={async () => {
        setBusy(true); setErr(null);
        try {
          const proof = await fetchProof(id);
          const blob = new Blob([JSON.stringify(proof, null, 2)], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `position-${id}-proof.json`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        } catch (e) { setErr((e as Error).message); }
        setBusy(false);
      }}>{busy ? 'Building proof…' : 'Download membership proof'}</button>
      {err && <span className="down"> {err}</span>}
    </>
  );
}

export default function Position() {
  const id = +(useParams().id || 0);
  const pos = usePosition(id);
  const { data: as } = useAssets();
  const sum = useSummary();
  const [tab, setTab] = useState<'activity' | 'history'>('activity');
  const p = pos.data?.position;
  const { rows: live, accounts, live: streaming } = usePositionRows(pos.data ? [pos.data] : [], as);
  if (pos.isError) return <ErrorBox error={pos.error} />;
  if (!pos.data) return <Loading label={`Loading position #${id}`} />;
  const d = pos.data;
  const collateral = p ? p.balances.filter(b => b.type !== 'Synthetic') : [];
  const pnl = live.reduce((s, r) => s + (r.pnl ?? 0), 0);
  const priced = live.filter(r => r.pnl != null).length;
  const gross = live.reduce((s, r) => s + Math.abs(r.value), 0);
  const acc = accounts[0];
  const contract = sum.data?.status.contract || '<settlement-contract>';

  return (
    <>
      <PageHead
        crumbs={<>Position{p?.owner_address && <> · wallet <WalletLink addr={p.owner_address} /></>}</>}
        title={<>Position #{id}{p?.role && <Pill kind="role">{p.role}</Pill>}</>}
        sub={p ? <>
          Owner Stark key <Hex v={p.owner_public_key} />
          {p.owner_address && <> · EVM owner <Link className="mono" to={'/wallet/' + p.owner_address}>{p.owner_address}</Link></>}
        </> : 'This position is closed.'}
        right={p?.owner_address && <Link className="btn" to={'/wallet/' + p.owner_address}>View wallet →</Link>}
      />
      {p && acc && <>
        <div className="statstrip">
          <Stat big label={<>Total value<span className="est">EST. LIVE</span></>} value={<Flash value={acc.tvLive}>{usd(acc.tvLive)}</Flash>}
            note={`${usd(acc.tv)} proven at the last settlement`} />
          <Stat label={<>Total risk<span className="est">EST. LIVE</span></>} value={<Flash value={acc.trLive}>{usd(acc.trLive)}</Flash>}
            note={`maintenance requirement · proven ${usd(acc.tr)}`} />
          <Stat label={<>Health<span className="est">EST. LIVE</span></>} value={<span className={'pill ' + acc.stateLive}>{acc.stateLive || '–'}</span>}
            note={acc.tvLive > 0 ? `risk / value ${(acc.trLive / acc.tvLive * 100).toFixed(1)}%${acc.state !== acc.stateLive ? ` · ${acc.state} at the last settlement` : ''}` : undefined} />
          <Stat label="Leverage" value={<Flash value={gross / acc.tvLive}>{acc.tvLive > 0 ? (gross / acc.tvLive).toFixed(2) + '×' : '–'}</Flash>} note="notional at mark / live value" />
          <Stat label="Gross exposure" value={<Flash value={gross}>{usd(gross)}</Flash>} note={`${live.length} open market${live.length === 1 ? '' : 's'}`} />
          <Stat label="Unrealized PnL"
            value={live.some(r => r.pending) ? '…' : priced === 0 ? '–' : <Flash value={pnl}><span className={pnl >= 0 ? 'up' : 'down'}>{pnl >= 0 ? '+' : ''}{usd(pnl)}</span></Flash>}
            note={priced === 0 ? 'no entry price available' : priced < live.length ? `${live.length - priced} of ${live.length} legs without an entry price, not counted` : 'from estimated entry prices, at live mark'} />
        </div>

        <PositionsPanel rows={live} live={streaming} sub="Mark, PnL, funding, exposure and liquidation prices follow the live mark. Entry prices are estimated from the proven prices of the settlements where the position grew." />
        <div className="grid2 wallet-side">
          <Panel title="Exposure" sub="Signed notional per market at mark">
            {live.length
              ? <HBars fmt={usd} rows={[...live].sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 14).map(r => ({
                  key: r.asset, label: <Link to={'/market/' + r.asset}>{ticker(r.name)}</Link>, value: r.value,
                }))} />
              : <div className="empty">No exposure.</div>}
          </Panel>
        <Panel title="Balances" sub="Every balance the position holds, as proven." pad={false}>
          <DataTable
            rows={[...collateral, ...p.balances.filter(b => b.type === 'Synthetic')]}
            empty="No balances."
            cols={[
              { label: 'Asset', get: r => r.name, render: r => r.name ? <Link to={'/market/' + r.asset}>{r.name}</Link> : <AssetLink as={as} o={r.asset} /> },
              { label: 'Type', get: r => r.type },
              { label: 'Size', num: true, get: r => r.size, render: r => num(r.size) },
              { label: 'Value', num: true, get: r => r.value_usd, render: r => usd(r.value_usd) },
              { label: 'Raw balance', num: true, get: r => r.balance_raw, render: r => <code>{String(r.balance_raw)}</code> },
            ]}
          />
        </Panel>
        </div>
      </>}

      <HistoryChart history={d.history} as={as} />

      <div className="row-between" style={{ marginTop: 20 }}>
        <Tabs value={tab} onChange={setTab} options={[
          ['activity', `Deposits, withdrawals and liquidations (${d.effects.length})`],
          ['history', `Balance history (${d.history.length})`],
        ]} />
      </div>
      {tab === 'activity' ? (
        <DataTable
          rows={d.effects}
          limit={50}
          empty="None recorded."
          cols={[
            { label: 'Settlement', get: r => r.settle, render: r => <SettleLink idx={r.settle} /> },
            { label: 'Time', get: r => r.t, render: r => <span title={time(r.t)}>{ago(r.t)}</span> },
            { label: 'Kind', get: r => r.kind, render: r => <KindPill kind={r.kind} /> },
            { label: 'Detail', render: r => <code className="wrap">{effectDetail(r.data, as)}</code> },
          ]}
        />
      ) : (
        <>
          <p className="sub">One row per settlement in which this balance changed. Settlements net all transactions in their window, so individual trades are not visible.</p>
          <DataTable
            rows={d.history}
            limit={50}
            empty="No history."
            cols={[
              { label: 'Settlement', get: r => r.settle, render: r => <SettleLink idx={r.settle} /> },
              { label: 'Time', get: r => r.t, render: r => time(r.t) },
              { label: 'Asset', get: r => r.asset, render: r => <AssetLink as={as} o={r.asset} /> },
              { label: 'Balance after', num: true, get: r => r.balance, render: r => num(sizeOf(as, r.asset, r.balance)) },
            ]}
          />
        </>
      )}

      {p && (
        <Panel title="Verify this position" className="mt">
          <p>The proof opens this position's storage slots in the Patricia tree whose root the settlement contract holds. Check it with nothing but an Arc RPC:</p>
          <pre className="block">{`perp-explorer verify position-${id}-proof.json --rpc-url $ARC_RPC --settlement-address ${contract}`}</pre>
          <ProofButton id={id} />
        </Panel>
      )}
    </>
  );
}
