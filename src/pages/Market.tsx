import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  dayRange, useAssets, useLiquidations, useMarket, useOwners, type Asset, type Assets, type MarketDetail,
} from '../api/explorer';
import { useExtMarkets, useFundingHistory, type ExtMarket } from '../api/extended';
import { CandleChart } from '../components/CandleChart';
import { OrderBook, TradesTape } from '../components/Book';
import { LiqMap } from '../components/LiqMap';
import { TimeChart } from '../components/TimeChart';
import { ChangeTable } from '../components/shared';
import { TierChart } from '../components/Bars';
import {
  AssetLink, DataTable, ErrorBox, KV, Loading, Panel, Pct, PosLink, RangeTabs, Side, Stat, Tabs, WalletLink,
} from '../components/ui';
import { compact, hexOf, num, pctText, price, thin, ticker, usd, ago, time } from '../lib/format';
import { C } from '../lib/theme';

function Sidebar({ as, current, ext }: { as: Assets; current: number; ext: ReturnType<typeof useExtMarkets> }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'oi' | 'chg' | 'vol'>('oi');
  const nav = useNavigate();
  const rows = Object.values(as)
    .filter(a => a.type === 'Synthetic' && a.active && (a.holders > 0 || a.ordinal === current))
    .filter(a => a.name.toLowerCase().includes(q.toLowerCase()))
    .map(a => ({ a, m: ext.resolve(a.name) }))
    .sort((x, y) =>
      sort === 'oi' ? y.a.long_usd - x.a.long_usd
        : sort === 'vol' ? +(y.m?.marketStats.dailyVolume ?? 0) - +(x.m?.marketStats.dailyVolume ?? 0)
          : Math.abs(+(y.m?.marketStats.dailyPriceChangePercentage ?? y.a.change_24h ?? 0)) - Math.abs(+(x.m?.marketStats.dailyPriceChangePercentage ?? x.a.change_24h ?? 0)));
  return (
    <aside className="side-list">
      <input className="filter" placeholder="Search market" value={q} onChange={e => setQ(e.target.value)} />
      <Tabs small value={sort} options={[['oi', 'OI'], ['vol', 'Volume'], ['chg', 'Move']]} onChange={setSort} />
      <ul>
        {rows.map(({ a, m }) => {
          const chg = m ? +m.marketStats.dailyPriceChangePercentage : a.change_24h;
          return (
            <li key={a.ordinal} aria-current={a.ordinal === current} onClick={() => nav('/market/' + a.ordinal)}>
              <span className="t"><b>{ticker(a.name)}</b><small>{sort === 'vol' && m ? '$' + compact(+m.marketStats.dailyVolume) : usd(a.long_usd)}</small></span>
              <span className="p mono">{price(m ? +m.marketStats.lastPrice : a.price)}<small className={(chg ?? 0) >= 0 ? 'up' : 'down'}>{pctText(chg)}</small></span>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

function useCountdown(target: number | undefined) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!target) return '–';
  const s = Math.max(0, Math.round((target - now) / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function TickerBar({ a, m }: { a: Asset; m?: ExtMarket }) {
  const st = m?.marketStats;
  const countdown = useCountdown(st?.nextFundingRate);
  const last = st ? +st.lastPrice : a.price;
  const chg = st ? +st.dailyPriceChangePercentage : a.change_24h;
  return (
    <div className="tickerbar">
      <div className="tb-name">
        <h1>{ticker(a.name)}<span className="muted">{m ? m.name : a.name}</span></h1>
        <span className="muted">{m?.description || a.type}{m ? ` · up to ${parseFloat(m.tradingConfig.maxLeverage)}×` : ''}</span>
      </div>
      <div className="tb-price">
        <b className={(chg ?? 0) >= 0 ? 'up' : 'down'}>{price(last)}</b>
        <Pct v={chg} />
      </div>
      <div className="tb-stats">
        {st && <>
          <Stat label="Mark" value={price(+st.markPrice)} />
          <Stat label="Index" value={price(+st.indexPrice)} />
          <Stat label="24h high / low" value={<>{price(+st.dailyHigh)} <span className="muted">/</span> {price(+st.dailyLow)}</>} />
          <Stat label="24h volume" value={usd(+st.dailyVolume)} />
          <Stat label="Funding (1h) / next" value={<><Pct v={+st.fundingRate} digits={4} /> <span className="muted">{countdown}</span></>} />
          <Stat label="Open interest (live)" value={usd(+st.openInterest)} />
        </>}
        <Stat label="Oracle (proven)" value={price(a.price)} note={a.oracle ? ago(a.last_price_ts) : 'fixed'} />
        {a.type === 'Synthetic' && <Stat label="OI (proven)" value={usd(a.long_usd)} note={`${a.holders.toLocaleString()} holders`} />}
      </div>
    </div>
  );
}

function ExplorerCharts({ d, a, since, setSince, ext }: {
  d: MarketDetail; a: Asset; since: number; setSince: (s: number) => void; ext?: ExtMarket;
}) {
  const synthetic = a.type === 'Synthetic';
  const res = d.resolution || 1;
  const fi0 = d.prices.length ? d.prices[0].funding_index : 0;
  const funding = useFundingHistory(ext?.name, since >= 2592000 ? 30 : since >= 604800 ? 7 : 1);
  const series = useMemo(() => ({
    price: thin(d.prices.map(p => [p.t, p.price * d.price_scale] as [number, number])),
    interest: thin(d.prices.map(p => [p.t, p.funding_index * p.price / 2 ** 28 / 1e6] as [number, number])),
    funding: thin(d.prices.map(p => [p.t, (p.funding_index - fi0) / 2 ** 32 / 1e6 * res] as [number, number])),
    oi: thin(d.open_interest.map(m => [m.t, +m.long / res] as [number, number])),
    holders: thin(d.open_interest.map(m => [m.t, m.holders] as [number, number])),
  }), [d, fi0, res]);
  return (
    <>
      <div className="row-between">
        <h2>Proven history</h2>
        <RangeTabs value={since} onChange={setSince} />
      </div>
      <div className="grid2">
        <Panel title="Price" sub="Oracle price accepted by the engine, USD">
          <TimeChart series={[{ name: 'Price', color: C.s1, points: series.price }]} fmt={price} />
        </Panel>
        {a.interest_divergence_usd != null && (
          <Panel title="Net interest paid" sub="Running sum of interest credited (+) and debited (-) on this collateral, USD">
            <TimeChart zero series={[{ name: 'Net interest', color: C.s2, points: series.interest }]} fmt={usd} />
          </Panel>
        )}
        {synthetic && (
          <Panel title="Cumulative funding" sub="USD paid per unit held long since the start of the range (negative: shorts paid)">
            <TimeChart zero series={[{ name: 'Funding', color: C.s3, points: series.funding }]} fmt={v => '$' + num(v, 6)} />
          </Panel>
        )}
        {synthetic && (
          <Panel title="Open interest" sub="Total long size in whole units; shorts always equal longs">
            <TimeChart zero series={[{ name: 'Open interest', color: C.s2, points: series.oi }]} fmt={v => num(v)} />
          </Panel>
        )}
        {synthetic && (
          <Panel title="Holders" sub="Positions holding this market, per settlement">
            <TimeChart zero series={[{ name: 'Holders', color: C.s4, points: series.holders, kind: 'step' }]} fmt={v => num(v, 0)} />
          </Panel>
        )}
        {ext && (
          <Panel title="Funding rate" sub={`Hourly funding rate on Extended (${ext.name}); positive: longs pay`}>
            {funding.data
              ? <TimeChart zero series={[{ name: 'Funding rate', color: C.s3, points: funding.data.map(f => [f.t, f.rate] as [number, number]), kind: 'histogram' }]} fmt={v => pctText(v, 4)} />
              : <div className="empty">{funding.isError ? 'Funding history unavailable.' : 'Loading…'}</div>}
          </Panel>
        )}
      </div>
    </>
  );
}

function MarketBody({ ordinal, as }: { ordinal: number; as: Assets }) {
  const [params, setParams] = useSearchParams();
  const since = +(params.get('since') || 604800);
  const [tab, setTab] = useState<'data' | 'holders' | 'config' | 'history'>('data');
  const md = useMarket(ordinal, since);
  const liq = useLiquidations(ordinal);
  useOwners(md.data?.top_holders.map(h => h.position));
  const ext = useExtMarkets();
  const a = md.data?.asset || as[ordinal];
  const m = a ? ext.resolve(a.name) : undefined;
  if (md.isError) return <div className="term-main"><ErrorBox error={md.error} /></div>;
  if (!a) return <div className="term-main"><Loading /></div>;
  const d = md.data;
  const synthetic = a.type === 'Synthetic';
  const range = d ? dayRange(d.prices, d.price_scale, a.price) : null;
  const setSince = (s: number) => setParams(s === 604800 ? {} : { since: String(s) }, { replace: true });
  const c = d?.config;

  return (
    <div className="term-main">
      <TickerBar a={a} m={m} />
      <div className="term-chart">
        <div className="term-candle">
          {m ? (
            <CandleChart market={m.name} liq={liq.data} priceLines={[{ price: a.price, title: 'oracle', color: C.s3 }]} />
          ) : d ? (
            <div className="pad">
              <p className="muted">No Extended order book for this asset; showing the proven oracle price.</p>
              <TimeChart height={380} series={[{ name: 'Price', color: C.s1, points: thin(d.prices.map(p => [p.t, p.price * d.price_scale] as [number, number])) }]} fmt={price} />
            </div>
          ) : <Loading />}
        </div>
        {m && <BookPanel market={m.name} />}
      </div>

      <div className="term-tabs">
        <Tabs value={tab} onChange={setTab} options={[
          ['data', 'Explorer data'],
          ...(synthetic ? [['holders', `Largest positions${d ? ` (${d.top_holders.length})` : ''}`] as ['holders', string]] : []),
          ['config', 'Configuration'],
          ['history', `Config history${d ? ` (${d.changes.length})` : ''}`],
        ]} />
      </div>

      {!d ? <Loading /> : tab === 'data' ? (
        <div className="term-section">
          <div className="statstrip">
            <Stat label="Price" value={price(a.price)} note={a.oracle ? 'proven ' + ago(a.last_price_ts) : 'fixed price, no oracle'} />
            {synthetic && <Stat label="Open interest" value={usd(a.long_usd)} note={num(a.long) + ' ' + a.name + ' each side'} />}
            {synthetic && <Stat label="Holders" value={a.holders.toLocaleString()} />}
            {synthetic && a.settlement_asset != null && <Stat label="Settles in" value={<AssetLink as={as} o={a.settlement_asset} />} />}
            {a.funding_24h != null && synthetic && <Stat label="Funding 24h (longs pay)" value={<Pct v={a.funding_24h} digits={4} />} />}
            {a.interest_divergence_usd != null && (
              <Stat label="Net interest paid" value={usd(a.interest_divergence_usd)} note={`paid to holders minus collected; engine cap ±${usd(a.interest_cap_usd)}`} />
            )}
          </div>
          {liq.data && (
            <Panel title="Liquidation map" sub={`${ticker(a.name)} notional that becomes liquidatable if this market alone moves. Other prices held fixed, so correlated moves would liquidate more.`}>
              <LiqMap d={liq.data} assetName={ticker(a.name)} range={range} />
            </Panel>
          )}
          <ExplorerCharts d={d} a={a} since={since} setSince={setSince} ext={m} />
        </div>
      ) : tab === 'holders' ? (
        <div className="term-section">
          <HoldersSplit d={d} />
          <HoldersTable d={d} a={a} />
        </div>
      ) : tab === 'config' ? (
        <div className="term-section">
          <Panel title="Configuration">
            <KV rows={[
              ['Asset id', <code>{hexOf(c.asset_id)}</code>],
              ['Token', a.token ? <code>{a.token}</code> : 'none'],
              ['Quantum', c.quantum],
              ['Resolution', d.resolution ?? '–'],
              ['Config version', c.version],
              ['Risk tiers', `${c.risk_factor_tiers.length} tiers, first ${(c.risk_factor_tiers[0] / 10).toFixed(1)}%, last ${(c.risk_factor_tiers[c.risk_factor_tiers.length - 1] / 10).toFixed(1)}%`],
              ['First tier boundary', usd(+c.risk_factor_first_tier_boundary / 1e6)],
              ['Tier size', usd(+c.risk_factor_tier_size / 1e6)],
              [synthetic ? 'Max funding rate' : 'Max interest rate', c.max_funding_rate + ' (Q0.32 per second)'],
              ['Oracle', a.oracle ? `${a.oracle.quorum} of ${a.oracle.sources} sources, max age ${a.oracle.max_age_secs}s` : 'fixed price'],
              ['Last price update', time(a.last_price_ts)],
            ]} />
            {c.risk_factor_tiers?.length > 1 && (
              <div style={{ marginTop: 16 }}>
                <h4 className="muted">Risk factor by position notional</h4>
                <TierChart tiers={c.risk_factor_tiers} first={+c.risk_factor_first_tier_boundary / 1e6} size={+c.risk_factor_tier_size / 1e6} />
                <p className="muted small">Tier n starts at {usd(+c.risk_factor_first_tier_boundary / 1e6)} + (n−1) × {usd(+c.risk_factor_tier_size / 1e6)} of notional.</p>
              </div>
            )}
            <details className="data"><summary>Full configuration</summary><pre className="block">{JSON.stringify(c, null, 2)}</pre></details>
          </Panel>
        </div>
      ) : (
        <div className="term-section"><ChangeTable rows={d.changes} /></div>
      )}
    </div>
  );
}

function BookPanel({ market }: { market: string }) {
  const [view, setView] = useState<'book' | 'trades'>('book');
  return (
    <div className="term-book panel">
      <div className="term-book-tabs">
        <Tabs small value={view} onChange={setView} options={[['book', 'Order book'], ['trades', 'Trades']]} />
      </div>
      <div className="term-book-body">
        {view === 'book' ? <OrderBook market={market} /> : <TradesTape market={market} />}
      </div>
    </div>
  );
}

function HoldersSplit({ d }: { d: MarketDetail }) {
  const long = d.top_holders.filter(r => r.size > 0).reduce((s, r) => s + r.value_usd, 0);
  const short = -d.top_holders.filter(r => r.size < 0).reduce((s, r) => s + r.value_usd, 0);
  const tot = long + short || 1;
  return (
    <div className="panel pad">
      <div className="row-between small"><span className="up">Top-25 longs {usd(long)}</span><span className="down">Top-25 shorts {usd(short)}</span></div>
      <div className="split big"><span className="l" style={{ flex: long / tot }} /><span className="s" style={{ flex: short / tot }} /></div>
    </div>
  );
}

export default function Market() {
  const { ordinal } = useParams();
  const { data: as, isError, error } = useAssets();
  const ext = useExtMarkets();
  if (isError) return <ErrorBox error={error} />;
  if (!as) return <Loading label="Loading markets" />;
  if (ordinal == null) {
    const top = Object.values(as).filter(a => a.type === 'Synthetic').sort((a, b) => b.long_usd - a.long_usd)[0];
    return <Navigate to={'/market/' + (top ? top.ordinal : 0)} replace />;
  }
  const o = +ordinal;
  if (!as[o]) return <p className="sub">Unknown market. <Link to="/markets">All markets</Link></p>;
  return (
    <div className="terminal">
      <Sidebar as={as} current={o} ext={ext} />
      <MarketBody key={o} ordinal={o} as={as} />
    </div>
  );
}

function HoldersTable({ d, a }: { d: MarketDetail; a: Asset }) {
  const { owners, loading } = useOwners(d.top_holders.map(h => h.position));
  return (
    <DataTable
      rows={d.top_holders}
      rowKey={r => r.position}
      cols={[
        {
          label: 'Trader', get: r => owners.get(r.position) || '', render: r => {
            const addr = owners.get(r.position);
            if (addr) return <span title={`${addr}\nposition #${r.position}`}><WalletLink addr={addr} /></span>;
            return loading && !owners.has(r.position) ? <span className="muted">…</span> : <PosLink id={r.position} />;
          },
        },
        { label: 'Side', get: r => r.size > 0, render: r => <Side side={r.size > 0 ? 'long' : 'short'} /> },
        { label: 'Size', num: true, get: r => Math.abs(r.size), render: r => num(Math.abs(r.size)) },
        { label: 'Notional', num: true, get: r => Math.abs(r.value_usd), render: r => usd(Math.abs(r.value_usd)) },
        { label: 'Share of OI', num: true, get: r => Math.abs(r.value_usd), render: r => pctText(Math.abs(r.value_usd) / (a.long_usd || 1), 1, false) },
      ]}
    />
  );
}
