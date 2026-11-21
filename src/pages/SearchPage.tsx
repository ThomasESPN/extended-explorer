import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useSearch, type SearchHit } from '../api/explorer';
import { ErrorBox, Loading, PageHead } from '../components/ui';

const route = (x: SearchHit) =>
  x.kind === 'position' ? '/position/' + x.id : x.kind === 'market' ? '/market/' + x.id : '/settlement/' + x.id;

export default function SearchPage() {
  const [params] = useSearchParams();
  const q = (params.get('q') || '').trim();
  const s = useSearch(q);
  if (!q) return <PageHead title="Search" sub="Type a wallet, position, market, Stark key or settlement transaction in the search bar." />;
  if (s.isError) return <ErrorBox error={s.error} />;
  if (!s.data) return <Loading label="Searching" />;
  const hits = s.data;
  if (hits.length === 1) return <Navigate to={route(hits[0])} replace />;
  if (hits.length > 1 && /^0x[0-9a-fA-F]+$/.test(q) && hits.every(h => h.kind === 'position')) {
    return <Navigate to={'/wallet/' + q} replace />;
  }
  return (
    <>
      <PageHead title="Search" sub={q} />
      {hits.length ? (
        <ul className="hits">
          {hits.map(x => (
            <li key={x.kind + x.id}><Link to={route(x)}><span className="pill">{x.kind}</span> {x.name || '#' + x.id}</Link></li>
          ))}
        </ul>
      ) : <p className="sub">No position, market or settlement matches.</p>}
    </>
  );
}
