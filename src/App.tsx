import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useAssets, useSummary } from './api/explorer';
import { useExtMarkets } from './api/extended';
import { Search } from './components/Search';
import { Loading } from './components/ui';
import { ago, price, ticker, pctText } from './lib/format';

const Arena = lazy(() => import('./pages/Arena'));
const Markets = lazy(() => import('./pages/Markets'));
const Market = lazy(() => import('./pages/Market'));
const Position = lazy(() => import('./pages/Position'));
const Wallet = lazy(() => import('./pages/Wallet'));
const Settlements = lazy(() => import('./pages/Settlements'));
const Settlement = lazy(() => import('./pages/Settlement'));
const Protocol = lazy(() => import('./pages/Protocol'));
const Risk = lazy(() => import('./pages/Risk'));
const Changes = lazy(() => import('./pages/Changes'));
const Verify = lazy(() => import('./pages/Verify'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const Watchlists = lazy(() => import('./pages/Watchlists'));

const NAV: [string, string][] = [
  ['/', 'Arena'],
  ['/markets', 'Markets'],
  ['/trade', 'Terminal'],
  ['/watchlists', 'Watchlists'],
  ['/settlements', 'Settlements'],
  ['/protocol', 'Protocol'],
  ['/risk', 'Risk'],
  ['/changes', 'Changes'],
  ['/verify', 'Verify'],
];

function Tape() {
  const { data: as } = useAssets();
  const ext = useExtMarkets();
  const rows = Object.values(as || {})
    .filter(a => a.type === 'Synthetic' && a.long_usd > 0)
    .sort((a, b) => b.long_usd - a.long_usd)
    .slice(0, 24);
  if (!rows.length) return <div className="tape" />;
  const items = rows.map(a => {
    const m = ext.resolve(a.name);
    const p = m ? +m.marketStats.lastPrice : a.price;
    const c = m ? +m.marketStats.dailyPriceChangePercentage : a.change_24h;
    return (
      <Link key={a.ordinal} to={'/market/' + a.ordinal} className="tape-item">
        <b>{ticker(a.name)}</b>
        <span className="mono">{price(p)}</span>
        <span className={'mono ' + ((c ?? 0) >= 0 ? 'up' : 'down')}>{pctText(c)}</span>
      </Link>
    );
  });
  return (
    <div className="tape" aria-label="Market prices">
      <div className="tape-track">{items}{items.map((x, i) => <span key={'d' + i} aria-hidden>{x}</span>)}</div>
    </div>
  );
}

function SyncBadge() {
  const { data } = useSummary();
  if (!data) return null;
  const st = data.status;
  const [cls, label] = st.halted ? ['bad', 'Halted'] : st.caught_up ? ['good', 'Synced'] : ['warn', 'Syncing'];
  return (
    <Link to="/protocol" className={'sync ' + cls} title={`Block ${st.cursor.toLocaleString()} / ${st.chain_head.toLocaleString()}`}>
      <i />{label}{data.latest && <span className="muted"> · #{data.latest.idx} {ago(data.latest.block_time)}</span>}
    </Link>
  );
}

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function Shell() {
  return (
    <>
      <header className="top">
        <div className="top-inner">
          <Link to="/" className="brand" aria-label="Extended Explorer home">
            <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden><rect width="32" height="32" rx="7" fill="#0f1b1d" /><path d="M8 22 L14 10 L18 18 L21 13 L25 22" fill="none" stroke="#3ce0b0" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span>extended <small>explorer</small></span>
          </Link>
          <nav aria-label="Explorer">
            {NAV.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>
            ))}
          </nav>
          <Search />
          <SyncBadge />
        </div>
      </header>
      <Tape />
      <ScrollTop />
      <main>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Arena />} />
            <Route path="/markets" element={<Markets />} />
            <Route path="/trade" element={<Market />} />
            <Route path="/market/:ordinal" element={<Market />} />
            <Route path="/position/:id" element={<Position />} />
            <Route path="/wallet/:addr" element={<Wallet />} />
            <Route path="/settlements" element={<Settlements />} />
            <Route path="/settlement/:idx" element={<Settlement />} />
            <Route path="/protocol" element={<Protocol />} />
            <Route path="/risk" element={<Risk />} />
            <Route path="/changes" element={<Changes />} />
            <Route path="/verify" element={<Verify />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/watchlists" element={<Watchlists />} />
            <Route path="*" element={<p className="sub">Page not found.</p>} />
          </Routes>
        </Suspense>
      </main>
      <footer className="foot">
        <span>
          Data: Arc settlements rebuilt by the Extended explorer indexer · live prices from the Extended API ·
          charts by <a href="https://www.tradingview.com/" target="_blank" rel="noopener">TradingView Lightweight Charts™</a>
        </span>
        <Link to="/verify">Verify state ↗</Link>
      </footer>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  );
}
