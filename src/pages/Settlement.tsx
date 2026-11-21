import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { micro, sizeOf, useAssets, useSettlement } from '../api/explorer';
import { ChangeTable, effectDetail, KindPill } from '../components/shared';
import { AssetLink, DataTable, ErrorBox, Hex, KV, Loading, PageHead, Panel, PosLink, Stat, Tabs } from '../components/ui';
import { ago, int, num, time, usd } from '../lib/format';

export default function Settlement() {
  const idx = +(useParams().idx || 0);
  const q = useSettlement(idx);
  const { data: as } = useAssets();
  const [tab, setTab] = useState<'effects' | 'balances' | 'changes'>('effects');
  if (q.isError) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading label={`Loading settlement #${idx}`} />;
  const d = q.data, s = d.settlement, t = d.totals;
  return (
    <>
      <PageHead
        crumbs={<Link to="/settlements">Settlements</Link>}
        title={`Settlement #${s.idx}`}
        sub={<>{time(s.t)}{s.engine_time ? '' : ' (block time; engine clock not yet set)'} · {ago(s.t)}</>}
        right={<div className="pager">
          {idx > 0 && <Link className="btn" to={'/settlement/' + (idx - 1)}>← previous</Link>}
          <Link className="btn" to={'/settlement/' + (idx + 1)}>next →</Link>
        </div>}
      />
      <div className="statstrip">
        <Stat label="Engine transactions" value={int(s.applied)} />
        <Stat label="Positions changed" value={int(s.positions_changed)} />
        <Stat label="State diff" value={`${int(s.diff_bytes)} B`} note={`${s.chunks} chunk(s), ${int(s.slots)} slots`} />
        {t && <Stat label="Open interest after" value={usd(micro(t.open_interest))} />}
        {t && <Stat label="Account equity after" value={usd(micro(t.total_value))} />}
      </div>
      <Panel title="Proof">
        <KV rows={[
          ['Settle transaction', <Hex v={s.tx} full />],
          ['Block', `${int(s.block)} · ${time(s.block_time)}`],
          ['Engine transactions', int(s.applied)],
          ['State diff', `${s.chunks} chunk(s), ${int(s.diff_bytes)} bytes, ${int(s.slots)} slots`],
          ['Previous state root', <Hex v={s.prev_root} full />],
          ['New state root', <Hex v={s.new_root} full />],
          ['Fulfillment root', <Hex v={s.fulfillment_root} full />],
          ['Events root', <Hex v={s.events_root} full />],
        ]} />
      </Panel>
      <div className="row-between mt">
        <Tabs value={tab} onChange={setTab} options={[
          ['effects', `Effects (${d.effects.length})`],
          ['balances', `Balance changes (${d.balances.length})`],
          ['changes', `Configuration changes (${d.changes.length})`],
        ]} />
      </div>
      {tab === 'effects' ? (
        <DataTable
          rows={d.effects}
          empty="No effects."
          cols={[
            { label: '#', get: r => r.idx, num: true },
            { label: 'Kind', get: r => r.kind, render: r => <KindPill kind={r.kind} /> },
            { label: 'Position', get: r => r.position ?? -1, render: r => <PosLink id={r.position} /> },
            { label: 'Detail', render: r => <code className="wrap">{effectDetail(r.data, as)}</code> },
          ]}
        />
      ) : tab === 'balances' ? (
        <>
          <p className="sub">{int(s.positions_changed)} positions changed{d.balances.length >= 1000 ? ' (first 1,000 balances shown)' : ''}.</p>
          <DataTable
            rows={d.balances}
            limit={100}
            empty="No balance changes."
            cols={[
              { label: 'Position', get: r => r.position, render: r => <PosLink id={r.position} /> },
              { label: 'Asset', get: r => r.asset, render: r => <AssetLink as={as} o={r.asset} /> },
              { label: 'Balance after', num: true, get: r => r.balance, render: r => num(sizeOf(as, r.asset, r.balance)) },
            ]}
          />
        </>
      ) : (
        <ChangeTable rows={d.changes.map(c => ({ ...c, settle: s.idx }))} />
      )}
    </>
  );
}
