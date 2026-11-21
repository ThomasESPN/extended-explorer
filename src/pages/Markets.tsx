import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAssets, type Asset } from '../api/explorer';
import { useExtMarkets } from '../api/extended';
import { DataTable, ErrorBox, Loading, PageHead, Pct, Stat, Tabs } from '../components/ui';
import { compact, int, price, ticker, usd } from '../lib/format';

const KINDS: [string, string][] = [['Synthetic', 'Perpetuals'], ['SpotCollateral', 'Spot collateral'], ['VaultShareCollateral', 'Vault shares'], ['all', 'All']];

export default function Markets() {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const kind = params.get('type') || 'Synthetic';
  const [q, setQ] = useState('');
  const [openOnly, setOpenOnly] = useState(true);
  const { data: as, isError, error } = useAssets();
  const ext = useExtMarkets();
  if (isError) return <ErrorBox error={error} />;
  if (!as) return <Loading label="Loading markets" />;

  const all = Object.values(as);
  const rows = all.filter(r =>
    (kind === 'all' || r.type === kind) &&
    r.name.toLowerCase().includes(q.toLowerCase()) &&
    (!openOnly || kind !== 'Synthetic' || r.holders > 0));
  const synth = all.filter(a => a.type === 'Synthetic');
  const oi = synth.reduce((s, a) => s + (a.long_usd || 0), 0);
  const vol = (ext.data || []).reduce((s, m) => s + (+m.marketStats.dailyVolume || 0), 0);
  const live = (a: Asset) => ext.resolve(a.name);

  return (
    <>
      <PageHead title="Markets" sub="Oracle prices and funding as proven in the latest settlement. Open interest is long-side notional at the proven price. Live columns come from the Extended order books." />
      <div className="statstrip">
        <Stat label="Perpetual markets" value={int(synth.filter(a => a.active).length)} note={`${int(synth.filter(a => a.holders > 0).length)} with open positions`} />
        <Stat label="Open interest (proven)" value={usd(oi)} note="long side, all markets" />
        <Stat label="24h volume (Extended)" value={ext.data ? usd(vol) : '–'} note="all Extended markets" />
        <Stat label="Holders" value={int(synth.reduce((s, a) => s + a.holders, 0))} note="position-market pairs" />
      </div>
      <div className="toolbar">
        <Tabs value={kind} options={KINDS} onChange={v => setParams(v === 'Synthetic' ? {} : { type: v })} />
        <input className="filter" placeholder="Filter markets" value={q} onChange={e => setQ(e.target.value)} />
        {kind === 'Synthetic' && (
          <label className="check"><input type="checkbox" checked={openOnly} onChange={e => setOpenOnly(e.target.checked)} /> With open positions only</label>
        )}
        <span className="muted">{rows.length} markets</span>
      </div>
      <DataTable
        rows={rows}
        limit={100}
        rowKey={r => r.ordinal}
        initialSort={[5, -1]}
        onRow={r => nav('/market/' + r.ordinal)}
        cols={[
          { label: 'Market', get: r => r.name, render: r => <Link to={'/market/' + r.ordinal} className="mkt"><b>{ticker(r.name)}</b><span className="muted">{r.name !== ticker(r.name) ? r.name : ''}</span></Link> },
          { label: 'Oracle price', num: true, get: r => r.price, render: r => price(r.price) },
          { label: 'Last (live)', num: true, get: r => +(live(r)?.marketStats.lastPrice ?? -1), render: r => { const m = live(r); return m ? price(+m.marketStats.lastPrice) : <span className="muted">–</span>; } },
          { label: '24h', num: true, get: r => r.change_24h ?? -Infinity, render: r => <Pct v={r.change_24h} /> },
          { label: 'Funding 24h (longs pay)', num: true, get: r => r.funding_24h ?? -Infinity, render: r => r.type === 'Synthetic' ? <Pct v={r.funding_24h} digits={4} /> : <span className="muted">n/a</span> },
          { label: 'Open interest', num: true, get: r => r.long_usd, render: r => usd(r.long_usd) },
          { label: '24h volume', num: true, get: r => +(live(r)?.marketStats.dailyVolume ?? -1), render: r => { const m = live(r); return m ? '$' + compact(+m.marketStats.dailyVolume) : <span className="muted">–</span>; } },
          { label: 'Holders', num: true, get: r => r.holders, render: r => int(r.holders) },
          { label: 'Status', get: r => r.active, render: r => r.active ? <span className="pill good">active</span> : <span className="muted">inactive</span> },
        ]}
      />
    </>
  );
}
