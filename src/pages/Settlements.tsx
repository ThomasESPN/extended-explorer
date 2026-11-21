import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSettlements } from '../api/explorer';
import { SettlementTable } from '../components/shared';
import { TimeChart } from '../components/TimeChart';
import { ErrorBox, Loading, PageHead, Panel } from '../components/ui';
import { int } from '../lib/format';
import { C } from '../lib/theme';

export default function Settlements() {
  const [params] = useSearchParams();
  const before = params.get('before');
  const q = useSettlements(before);
  const rows = q.data || [];
  const series = useMemo(() => ({
    tx: rows.map(r => [r.t, r.applied] as [number, number]),
    pos: rows.map(r => [r.t, r.positions_changed] as [number, number]),
  }), [rows]);
  return (
    <>
      <PageHead title="Settlements" sub="Each settlement proves a batch of engine transactions and publishes the resulting state diff as calldata." />
      {q.isError ? <ErrorBox error={q.error} /> : !q.data ? <Loading /> : <>
        <Panel title="Throughput" sub={`Engine transactions and positions changed per settlement, for the ${rows.length} settlements on this page`}>
          <TimeChart height={180} series={[
            { name: 'Transactions', color: C.s1, points: series.tx, kind: 'histogram' },
            { name: 'Positions changed', color: C.s2, points: series.pos, kind: 'line' },
          ]} fmt={v => int(v)} />
        </Panel>
        <Panel pad={false}><SettlementTable rows={rows} /></Panel>
        <div className="pager">
          {before && <Link className="btn" to="/settlements">← Latest</Link>}
          {rows.length === 50 && <Link className="btn" to={'/settlements?before=' + rows[rows.length - 1].idx}>Older →</Link>}
        </div>
      </>}
    </>
  );
}
