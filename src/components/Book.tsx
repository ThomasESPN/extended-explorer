import { useTrades } from '../api/extended';
import { useLiveBook, type Level } from '../api/book';
import { num, px, shortTime } from '../lib/format';

export function OrderBook({ market, rows = 12 }: { market: string; rows?: number }) {
  const { top, live } = useLiveBook(market, rows);
  if (!top || (!top.bids.length && !top.asks.length)) {
    return <div className="empty">{live ? 'Empty book.' : 'Connecting to the order book stream…'}</div>;
  }
  const asks = top.asks;
  const bids = top.bids;
  const cum = (lv: Level[]) => { let s = 0; return lv.map(l => (s += l.qty)); };
  const ca = cum(asks), cb = cum(bids);
  const max = Math.max(ca[ca.length - 1] || 0, cb[cb.length - 1] || 0) || 1;
  const spread = asks[0] && bids[0] ? asks[0].price - bids[0].price : NaN;
  const mid = asks[0] && bids[0] ? (asks[0].price + bids[0].price) / 2 : NaN;
  return (
    <div className="book mono">
      <div className="book-head"><span>Price</span><span>Size</span><span>Total</span></div>
      <div className="book-side asks">
        {asks.map((l, i) => ({ l, c: ca[i] })).reverse().map(({ l, c }) => (
          <div key={'a' + l.price} className="book-row">
            <i style={{ width: (c / max) * 100 + '%' }} />
            <span className="down">{px(l.price)}</span><span>{num(l.qty)}</span><span>{num(c)}</span>
          </div>
        ))}
      </div>
      <div className="book-mid">
        <b>{px(mid)}</b>
        <span className="muted">
          spread {px(spread)} ({isFinite(spread / mid) ? ((spread / mid) * 1e4).toFixed(1) : '–'} bps)
          <i className={'live-dot' + (live ? ' on' : '')} title={live ? 'Streaming' : 'Reconnecting'} />
        </span>
      </div>
      <div className="book-side bids">
        {bids.map((l, i) => (
          <div key={'b' + l.price} className="book-row">
            <i style={{ width: (cb[i] / max) * 100 + '%' }} />
            <span className="up">{px(l.price)}</span><span>{num(l.qty)}</span><span>{num(cb[i])}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TradesTape({ market, rows = 40 }: { market: string; rows?: number }) {
  const { trades, live } = useTrades(market, rows);
  return (
    <div className="trades mono">
      <div className="book-head"><span>Price</span><span>Size</span><span>Time <i className={'live-dot' + (live ? ' on' : '')} /></span></div>
      {!trades.length && <div className="empty">Waiting for trades…</div>}
      {trades.map(t => (
        <div key={t.id} className="book-row">
          <span className={t.side === 'BUY' ? 'up' : 'down'}>{px(t.price)}</span>
          <span>{num(t.qty)}</span>
          <span className="muted">{shortTime(t.t / 1000)}</span>
        </div>
      ))}
    </div>
  );
}
