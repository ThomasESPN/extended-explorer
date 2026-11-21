import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useArena, useAssets, useSummary, micro, type Bet } from '../api/explorer';
import { ErrorBox, Fuse, Loading, OwnerLink, Panel, Pct, SettleLink, Side, Stat } from '../components/ui';
import { MiniMap } from '../components/LiqMap';
import { ago, int, num, price, short, ticker, usd, usd0, verb } from '../lib/format';

const pctPlain = (c: number, d = 1) => (c * 100).toFixed(d) + '%';

function BetText({ top }: { top: Bet['top'] }) {
  if (!top) return <span className="muted">no open bets</span>;
  return <><Side side={top.side} /> {num(top.size)} <Link to={'/market/' + top.asset}>{ticker(top.name)}</Link></>;
}

function Board({ title, note, rows, big, small }: {
  title: string; note: string; rows: Bet[]; big: (b: Bet) => string; small: (b: Bet) => ReactNode;
}) {
  return (
    <Panel title={title} sub={note} pad={false}>
      <ol className="board">
        {rows.slice(0, 10).map((b, i) => (
          <li key={b.position + ':' + i}>
            <span className="rank">{i + 1}</span>
            <span><OwnerLink id={b.position} />{b.role && <span className="pill role">{b.role}</span>}</span>
            <span className="small">{small(b)}</span>
            <span className="big mono">{big(b)}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export default function Arena() {
  const arena = useArena();
  const sum = useSummary();
  const assets = useAssets();
  if (arena.isError) return <ErrorBox error={arena.error} />;
  if (sum.isError) return <ErrorBox error={sum.error} />;
  if (!arena.data || !sum.data) return <Loading label="Loading arena" />;
  const d = arena.data, s = sum.data, t = s.totals, latest = s.latest;
  const markets = Object.values(assets.data || {}).filter(a => a.type === 'Synthetic' && a.holders > 0);

  const near = d.danger[0] || d.edge[0];
  const lever = d.degens[0];
  const move = [...d.moves].sort((a, b) => b.value_usd - a.value_usd)[0];
  const rekt = d.rekt[0];

  const up = markets.filter(a => a.change_24h != null).sort((a, b) => b.change_24h! - a.change_24h!);
  const movers = [...up.slice(0, 5), ...up.slice(-5).reverse()];
  const funding = markets.filter(a => a.funding_24h != null)
    .sort((a, b) => Math.abs(b.funding_24h!) - Math.abs(a.funding_24h!)).slice(0, 10);
  const status = s.status.halted ? ['bad', 'Indexer halted'] : s.status.caught_up ? ['good', 'Indexer synced'] : ['warn', 'Indexer catching up'];

  return (
    <div className="arena">
      <section className="hero">
        <div className="hero-title">
          <span className={'sync ' + status[0]}><i />{status[1]}</span>
          <h1>Market Arena</h1>
          <p className="sub">Positions, market moves and liquidations from Arc settlements. Refreshes every 30 seconds.</p>
        </div>
        <div className="statstrip">
          <Stat big label="Open interest" value={usd(micro(t.open_interest))} note="long-side notional" />
          <Stat label="Account equity" value={usd(micro(t.total_value))} />
          <Stat label="Accounts with open positions" value={int(t.open)} note={`${int(t.funded)} funded`} />
          <Stat label="Latest settlement" value={latest ? <SettleLink idx={latest.idx} /> : '–'} note={latest ? ago(latest.block_time) : ''} />
        </div>
      </section>

      <section className="band">
        {near && (
          <div className="hl danger">
            <span className="hl-label">Biggest money near the edge</span>
            <span className="hl-big">{usd0(near.exposure_usd)}</span>
            <span className="hl-line"><OwnerLink id={near.position} /> <BetText top={near.top} />, {near.leverage.toFixed(1)}×</span>
            <span className="heat"><Fuse c={near.cushion} /><span>{pctPlain(near.cushion)}</span></span>
          </div>
        )}
        {lever && (
          <div className="hl">
            <span className="hl-label">Highest leverage</span>
            <span className="hl-big">{lever.leverage.toFixed(1)}×</span>
            <span className="hl-line"><OwnerLink id={lever.position} /> <BetText top={lever.top} /> on {usd(lever.total_value_usd)}</span>
          </div>
        )}
        {move && (
          <div className="hl">
            <span className="hl-label">Biggest recent move</span>
            <span className="hl-big">{usd0(move.value_usd)}</span>
            <span className="hl-line"><OwnerLink id={move.position} /> {verb(move.action, move.side)}, {num(move.size)} {ticker(move.name)}, {ago(move.t)}</span>
          </div>
        )}
        {rekt && (
          <div className="hl rekt">
            <span className="hl-label">Last liquidation</span>
            <span className="hl-big">{usd0(rekt.value_usd)}</span>
            <span className="hl-line"><OwnerLink id={rekt.position} />, {num(rekt.size)} {ticker(rekt.name)}, {ago(rekt.t)}</span>
          </div>
        )}
      </section>

      <div className="grid-arena">
        <Panel title="Closest to the edge" sub="Accounts worth over $1,000, ranked by the adverse move that would liquidate them." pad={false}>
          {d.trouble.length > 0 && (
            <>
              <div className="subhead down">In liquidation now</div>
              <ul className="edge">
                {d.trouble.slice(0, 8).map(r => (
                  <li key={'t' + r.position}>
                    <OwnerLink id={r.position} />
                    <span className="what"><span className={'pill ' + r.state}>{r.state}</span></span>
                    <span className="lev mono">{usd(r.total_value_usd)}</span>
                    <span className="heat"><Fuse c={0} /><span>margin gone</span></span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <ul className="edge">
            {d.edge.slice(0, 22).map(b => (
              <li key={b.position}>
                <OwnerLink id={b.position} />
                <span className="what"><BetText top={b.top} /></span>
                <span className="lev mono">{b.leverage.toFixed(1)}×</span>
                <span className="heat"><Fuse c={b.cushion} /><span className="mono">{pctPlain(b.cushion)}</span></span>
              </li>
            ))}
          </ul>
        </Panel>

        <div className="stack">
          <Panel title="Just happened" sub="The biggest position changes in the last 30 settlements." pad={false}>
            <ul className="feed">
              {d.moves.slice(0, 10).map((m, i) => (
                <li key={i}>
                  <span><OwnerLink id={m.position} /> <span className={m.side === 'long' ? 'up' : 'down'}>{verb(m.action, m.side)}</span></span>
                  <span className="when">{ago(m.t)}</span>
                  <span className="amt">{num(m.size)} <Link to={'/market/' + m.asset}>{ticker(m.name)}</Link> worth <b>{usd(m.value_usd)}</b></span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Liquidations" pad={false}>
            {d.rekt.length ? (
              <ul className="feed">
                {d.rekt.slice(0, 6).map((r, i) => (
                  <li key={i}>
                    <span><OwnerLink id={r.position} /> <span className="pill liq">liquidated</span></span>
                    <span className="when">{ago(r.t)}</span>
                    <span className="amt">
                      {num(r.size)} <Link to={'/market/' + r.asset}>{ticker(r.name)}</Link> worth <b>{usd(r.value_usd)}</b>, taken over by{' '}
                      {r.liquidator_role ? 'the ' + r.liquidator_role : <OwnerLink id={r.liquidator} />}
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="muted pad">No liquidations recorded yet.</p>}
          </Panel>
        </div>
      </div>

      {d.maps.length > 0 && (
        <Panel title="Liquidation walls" sub="Notional that becomes liquidatable as each market alone moves up to 5%: longs to the left, shorts to the right. Shaded: the last 24h range. Each chart has its own scale.">
          <div className="minis">{d.maps.map(m => <MiniMap key={m.asset} m={m} step={d.step} />)}</div>
        </Panel>
      )}

      <div className="grid3">
        <Board title="Whales" note="Largest accounts by equity." rows={d.whales}
          big={b => usd(b.total_value_usd)} small={b => <><BetText top={b.top} />, {b.leverage.toFixed(1)}×</>} />
        <Board title="Max leverage" note="Accounts worth over $1,000, by exposure over equity." rows={d.degens}
          big={b => b.leverage.toFixed(1) + '×'} small={b => <><BetText top={b.top} /> on {usd(b.total_value_usd)}</>} />
        <Board title="Biggest bets" note="Largest single-market positions." rows={d.bets.slice(1)}
          big={b => usd(b.top?.value_usd)} small={b => <><BetText top={b.top} />, {b.leverage.toFixed(1)}×</>} />
      </div>

      <div className="grid3">
        <Panel title="Movers, 24h" sub="Oracle price change in markets with open positions." pad={false}>
          <ul className="board">
            {movers.map(a => (
              <li key={a.ordinal}>
                <Link to={'/market/' + a.ordinal}><b>{ticker(a.name)}</b></Link>
                <span className="small mono">{price(a.price)}</span>
                <span className="big mono"><Pct v={a.change_24h} /></span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Funding extremes, 24h" sub="Positive: longs paid shorts." pad={false}>
          <ul className="board">
            {funding.map(a => (
              <li key={a.ordinal}>
                <Link to={'/market/' + a.ordinal}><b>{ticker(a.name)}</b></Link>
                <span className="small">{a.funding_24h! > 0 ? 'longs paid' : 'shorts paid'}</span>
                <span className="big mono"><Pct v={a.funding_24h} digits={3} /></span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Crowd" sub="Holders long and short in the largest markets." pad={false}>
          <ul className="board crowd">
            {d.crowd.slice(0, 10).map(c => {
              const n = c.long_holders + c.short_holders, l = n ? c.long_holders / n : 0.5;
              return (
                <li key={c.asset}>
                  <Link to={'/market/' + c.asset}><b>{ticker(c.name)}</b></Link>
                  <div className="crowd-cell">
                    <div className="split" role="img" aria-label={`${Math.round(l * 100)}% of holders long`}>
                      <span className="l" style={{ flex: l }} /><span className="s" style={{ flex: 1 - l }} />
                    </div>
                    <span className="small">{Math.round(l * 100)}% long · {n} holders · {usd0(c.open_interest_usd)} OI</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <p className="proof">
        <span className="icon">{s.status.halted ? '✕' : '✓'}</span>
        {s.status.halted
          ? `Indexer halted: ${s.status.halted}`
          : <>Rebuilt from Arc calldata alone. State root <code>{short(s.state_root)}</code> matches the settlement contract at settlement #{latest ? latest.idx : 0}. <Link to="/verify">Check it yourself</Link></>}
      </p>
    </div>
  );
}
