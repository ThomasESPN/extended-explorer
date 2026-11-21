import { Link, useSearchParams } from 'react-router-dom';
import { useChanges } from '../api/explorer';
import { ChangeTable } from '../components/shared';
import { ErrorBox, Loading, PageHead, Panel } from '../components/ui';

export default function Changes() {
  const [params] = useSearchParams();
  const before = params.get('before');
  const q = useChanges(before);
  const rows = q.data || [];
  return (
    <>
      <PageHead title="Configuration changes" sub="Every governance-visible field that changed, by settlement. Prices, funding indices and clocks are excluded." />
      {q.isError ? <ErrorBox error={q.error} /> : !q.data ? <Loading /> : <>
        <Panel pad={false}><ChangeTable rows={rows} /></Panel>
        <div className="pager">
          {before && <Link className="btn" to="/changes">← Latest</Link>}
          {rows.length === 100 && <Link className="btn" to={'/changes?before=' + rows[rows.length - 1].id}>Older →</Link>}
        </div>
      </>}
    </>
  );
}
