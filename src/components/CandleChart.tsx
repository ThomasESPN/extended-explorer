import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import {
  createChart, PriceScaleMode,
  type AutoscaleInfo, type IChartApi, type ISeriesApi, type UTCTimestamp,
} from 'lightweight-charts';
import { useQuery } from '@tanstack/react-query';
import {
  fetchCandles, useStream, candleStreamPath, parseStreamCandle, INTERVALS,
  type Candle, type CandleType, type Interval,
} from '../api/extended';
import { watchBook, type BookState } from '../api/book';
import type { Liquidations } from '../api/explorer';
import { baseOptions } from './TimeChart';
import { BAND_PX, draw, liqLevels, liqWindow, LIQ_LONG, LIQ_SHORT, type Bands } from './chartOverlay';
import { LiqMin, loadLiqMin, saveLiqMin } from './LiqMin';
import { C, alpha } from '../lib/theme';
import { px, compact, pctText } from '../lib/format';

const TYPES: [CandleType, string][] = [['trades', 'Last'], ['mark-prices', 'Mark'], ['index-prices', 'Index']];

interface Indicators { vol: boolean; depth: boolean; liq: boolean }
const IND_KEY = 'xx:indicators';
function loadIndicators(): Indicators {
  try { return { vol: true, depth: true, liq: true, ...JSON.parse(localStorage.getItem(IND_KEY) || '{}') }; } catch { return { vol: true, depth: true, liq: true }; }
}

// Y-axis: zoom multiplies the auto-fitted price span (>1 = zoomed out), shift moves the
// window by a fraction of that span (+ = up). Both are applied through the series'
// autoscaleInfoProvider so the axis keeps following new candles.
const LOG_KEY = 'xx:ylog';
const Y_ZOOM_STEP = 1.25;
const Y_SHIFT_STEP = 0.15;
const clampZoom = (z: number) => Math.min(20, Math.max(0.05, z));

// Zoom is anchored on the latest price so it stays put on screen while zooming.
function yProvider(zoom: number, shift: number, log: boolean, anchorRef: { current: Candle | null }) {
  return (original: () => AutoscaleInfo | null): AutoscaleInfo | null => {
    const r = original();
    if (!r || !r.priceRange || (zoom === 1 && shift === 0)) return r;
    let { minValue: lo, maxValue: hi } = r.priceRange;
    const useLog = log && lo > 0 && hi > 0;
    const f = (v: number) => (useLog ? Math.log(v) : v);
    lo = f(lo); hi = f(hi);
    let span = hi - lo;
    if (!(span > 0)) span = Math.abs(hi) * 0.01 || 1;
    const last = anchorRef.current?.close;
    let anchor = last != null && isFinite(f(last)) ? f(last) : (lo + hi) / 2;
    anchor = Math.min(hi, Math.max(lo, anchor));
    const off = shift * span * zoom;
    let a = anchor + (lo - anchor) * zoom + off, b = anchor + (hi - anchor) * zoom + off;
    if (useLog) { a = Math.exp(a); b = Math.exp(b); }
    return { ...r, priceRange: { minValue: a, maxValue: b } };
  };
}

export function CandleChart({ market, height = 460, priceLines = [], liq }: {
  market: string;
  height?: number;
  priceLines?: { price: number; title: string; color: string }[];
  liq?: Liquidations | null;
}) {
  const [interval, setIv] = useState<Interval>(() => (localStorage.getItem('xx:interval') as Interval) || 'PT15M');
  const [type, setType] = useState<CandleType>('trades');
  const [ind, setInd] = useState<Indicators>(loadIndicators);
  const [liqMin, setLiqMin] = useState(loadLiqMin);
  const [yZoom, setYZoom] = useState(1);
  const axisStrip = useRef<HTMLDivElement>(null);
  const axisDrag = useRef<{ id: number; y: number; zoom: number } | null>(null);
  const [yShift, setYShift] = useState(0);
  const [yLog, setYLog] = useState(() => { try { return localStorage.getItem(LOG_KEY) === '1'; } catch { return false; } });
  const box = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const candles = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volume = useRef<ISeriesApi<'Histogram'> | null>(null);
  const lastBar = useRef<Candle | null>(null);
  const bands = useRef<Bands | null>(null);
  const hoverY = useRef<number | null>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const dirty = useRef(true);
  const cfg = useRef({ ind, liqMin });
  cfg.current = { ind, liqMin };
  const [legend, setLegend] = useState<Candle | null>(null);
  const [bookLive, setBookLive] = useState(false);
  const levels = useMemo(() => liqLevels(liq), [liq]);
  const liqWin = useMemo(() => liqWindow(liq), [liq]);

  const q = useQuery({
    queryKey: ['candles', market, type, interval],
    queryFn: () => fetchCandles(market, type, interval),
    staleTime: 30_000,
  });

  useEffect(() => {
    try { localStorage.setItem('xx:interval', interval); } catch {}
  }, [interval]);
  useEffect(() => {
    try { localStorage.setItem(IND_KEY, JSON.stringify(ind)); } catch {}
  }, [ind]);
  useEffect(() => { saveLiqMin(liqMin); dirty.current = true; }, [liqMin]);
  useEffect(() => {
    try { localStorage.setItem(LOG_KEY, yLog ? '1' : '0'); } catch {}
  }, [yLog]);
  useEffect(() => { setYZoom(1); setYShift(0); }, [market]);

  useEffect(() => {
    if (!box.current) return;
    const c = createChart(box.current, {
      ...baseOptions(px),
      rightPriceScale: { borderColor: C.border, scaleMargins: { top: 0.08, bottom: 0.24 } },
    });
    candles.current = c.addCandlestickSeries({
      upColor: C.up, downColor: C.down, borderUpColor: C.up, borderDownColor: C.down,
      wickUpColor: C.up, wickDownColor: C.down,
      priceFormat: { type: 'custom', formatter: px, minMove: 1e-9 },
    });
    volume.current = c.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    c.priceScale('vol').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    c.subscribeCrosshairMove(p => {
      const d = p.time && candles.current ? (p.seriesData.get(candles.current) as any) : null;
      const v = p.time && volume.current ? (p.seriesData.get(volume.current) as any) : null;
      setLegend(d ? { time: p.time as number, open: d.open, high: d.high, low: d.low, close: d.close, volume: v?.value ?? 0 } : null);
      hoverY.current = p.point ? p.point.y : null;
      dirty.current = true;
    });
    chart.current = c;
    return () => { c.remove(); chart.current = null; candles.current = null; volume.current = null; };
  }, []);

  useEffect(() => {
    volume.current?.applyOptions({ visible: ind.vol });
    candles.current?.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: ind.vol ? 0.24 : 0.06 } });
    chart.current?.timeScale().applyOptions({ rightOffset: ind.liq ? 22 : 6 });
  }, [ind.vol, ind.liq]);

  useEffect(() => {
    const s = candles.current;
    if (!s) return;
    s.applyOptions({ autoscaleInfoProvider: yProvider(yZoom, yShift, yLog, lastBar) });
    s.priceScale().applyOptions({ autoScale: true, mode: yLog ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal });
    dirty.current = true;
  }, [yZoom, yShift, yLog]);

  const zoomY = (dir: 1 | -1) => setYZoom(z => clampZoom(dir > 0 ? z / Y_ZOOM_STEP : z * Y_ZOOM_STEP));
  // Touch/mouse drag on the price axis: drag down to zoom out, up to zoom in (like TradingView).
  // Handled here rather than by lightweight-charts so it works the same on phones.
  const onAxisDown = (e: RPointerEvent<HTMLDivElement>) => {
    axisDrag.current = { id: e.pointerId, y: e.clientY, zoom: yZoom };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const onAxisMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = axisDrag.current;
    if (!d || d.id !== e.pointerId) return;
    setYZoom(clampZoom(d.zoom * Math.exp((e.clientY - d.y) * 0.006)));
  };
  const onAxisUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (axisDrag.current?.id === e.pointerId) axisDrag.current = null;
  };
  const panY = (dir: 1 | -1) => setYShift(v => Math.round((v + dir * Y_SHIFT_STEP) * 100) / 100);
  const resetY = () => {
    setYZoom(1); setYShift(0);
    // Also undo a manual drag on the price axis, which turns autoScale off.
    candles.current?.priceScale().applyOptions({ autoScale: true });
  };

  useEffect(() => {
    const data = q.data;
    if (!data || !candles.current || !volume.current) return;
    candles.current.setData(data.map(c => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })));
    volume.current.setData(data.map(c => ({
      time: c.time as UTCTimestamp, value: c.volume, color: alpha(c.close >= c.open ? C.up : C.down, 0.45),
    })));
    lastBar.current = data[data.length - 1] || null;
    const ts = chart.current?.timeScale();
    const pad = ind.liq ? 22 : 6;
    if (data.length > 160) ts?.setVisibleLogicalRange({ from: data.length - 160, to: data.length + pad });
    else ts?.fitContent();
  }, [q.data]);

  useEffect(() => {
    const s = candles.current;
    if (!s) return;
    const made = priceLines.filter(l => isFinite(l.price) && l.price > 0).map(l => s.createPriceLine({
      price: l.price, color: l.color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: l.title,
    }));
    return () => { made.forEach(l => s.removePriceLine(l)); };
  }, [JSON.stringify(priceLines), q.data]);

  function paintReadout() {
    const el = readout.current, b = bands.current, y = hoverY.current;
    if (!el) return;
    const { ind, liqMin } = cfg.current;
    const parts: string[] = [];
    if (!b || y == null || y < 0 || y >= b.frame.h) {
      if (b && ind.depth && (b.bidTotal || b.askTotal)) parts.push(`depth in view: bids $${compact(b.bidTotal)} · asks $${compact(b.askTotal)}`);
      if (b && ind.liq && (b.liqLongTotal || b.liqShortTotal)) {
        parts.push(`liquidations in view: longs $${compact(b.liqLongTotal)} · shorts $${compact(b.liqShortTotal)}`
          + (b.liqHidden ? ` · ${b.liqHidden} bar${b.liqHidden > 1 ? 's' : ''} under $${compact(liqMin)} hidden` : ''));
      }
      el.textContent = parts.join('   ');
      return;
    }
    if (ind.depth) {
      const i = Math.floor(y / BAND_PX);
      const v = b.bid[i] || b.ask[i];
      parts.push(`book at cursor: ${v ? '$' + compact(v) + (b.bid[i] ? ' bid' : ' ask') : '–'}`);
    }
    if (ind.liq) {
      const l = b.liqBars.find(l => y >= l.y0 && y < l.y1);
      parts.push(`liquidations at cursor: ${l ? `$${compact(l.usd)} ${l.side}s between ${px(l.lo)} and ${px(l.hi)}` : '–'}`);
    }
    el.textContent = parts.join('   ');
  }

  useEffect(() => {
    const cv = overlay.current;
    if (!cv) return;
    let book: BookState | null = null;
    dirty.current = true;
    let lastKey = '';
    let raf = 0;
    let lastLive = false;
    const un = ind.depth
      ? watchBook(market, b => {
          book = b;
          dirty.current = true;
          if (b.live !== lastLive) { lastLive = b.live; setBookLive(b.live); }
        })
      : () => {};
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const c = chart.current, s = candles.current, el = box.current;
      if (!c || !s || !el) return;
      const w = c.timeScale().width();
      const h = el.clientHeight - c.timeScale().height();
      const strip = axisStrip.current;
      if (strip) {
        const aw = c.priceScale('right').width() + 'px', ah = Math.max(0, h) + 'px';
        if (strip.style.width !== aw) strip.style.width = aw;
        if (strip.style.height !== ah) strip.style.height = ah;
      }
      const top = s.coordinateToPrice(0), bottom = s.coordinateToPrice(h);
      if (top == null || bottom == null || w <= 0 || h <= 0) return;
      const key = `${w}|${h}|${top}|${bottom}`;
      if (!dirty.current && key === lastKey) return;
      dirty.current = false;
      lastKey = key;
      const dpr = window.devicePixelRatio || 1;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
        cv.style.width = w + 'px';
        cv.style.height = h + 'px';
      }
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bands.current = draw(ctx, { w, h, priceTop: top as number, priceBottom: bottom as number }, {
        book: ind.depth ? book : null,
        depth: ind.depth,
        liq: ind.liq ? levels : null,
        liqWindow: ind.liq ? liqWin : null,
        liqMin: cfg.current.liqMin,
        hoverY: hoverY.current,
      });
      paintReadout();
    };
    loop();
    return () => { cancelAnimationFrame(raf); un(); setBookLive(false); };
  }, [market, ind.depth, ind.liq, levels, liqWin]);

  const live = useStream(candleStreamPath(market, type, interval), msg => {
    const c = parseStreamCandle(msg);
    if (!c || !candles.current || !volume.current || !q.data) return;
    if (lastBar.current && c.time < lastBar.current.time) return;
    lastBar.current = c;
    candles.current.update({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close });
    volume.current.update({ time: c.time as UTCTimestamp, value: c.volume, color: alpha(c.close >= c.open ? C.up : C.down, 0.45) });
  });

  const toggle = (k: keyof Indicators) => setInd(s => ({ ...s, [k]: !s[k] }));
  const shown = legend || lastBar.current;
  const chg = shown ? shown.close / shown.open - 1 : NaN;
  return (
    <div className="candle">
      <div className="candle-bar">
        <div className="seg">
          {INTERVALS.map(([k, label]) => (
            <button key={k} aria-pressed={k === interval} onClick={() => setIv(k)}>{label}</button>
          ))}
        </div>
        <div className="seg">
          {TYPES.map(([k, label]) => (
            <button key={k} aria-pressed={k === type} onClick={() => setType(k)}>{label}</button>
          ))}
        </div>
        <div className="seg indicators" aria-label="Indicators">
          <button aria-pressed={ind.vol} onClick={() => toggle('vol')} title="Traded volume per candle">
            <i style={{ background: `linear-gradient(90deg, ${C.up} 50%, ${C.down} 50%)` }} />Volume
          </button>
          <button aria-pressed={ind.depth} onClick={() => toggle('depth')} title="Live order book depth along the price axis (left)">
            <i style={{ background: `linear-gradient(180deg, ${C.down} 50%, ${C.up} 50%)` }} />Depth
          </button>
          <button aria-pressed={ind.liq} onClick={() => toggle('liq')} title="Proven liquidation levels within ±5% of the oracle price (right)">
            <i style={{ background: `linear-gradient(180deg, ${LIQ_SHORT} 50%, ${LIQ_LONG} 50%)` }} />Liquidations
          </button>
        </div>
        <div className="seg yscale" role="group" aria-label="Price axis scale">
          <button onClick={() => zoomY(-1)} disabled={yZoom >= 20} title="Zoom out the price axis" aria-label="Zoom out price axis">Y−</button>
          <button onClick={() => zoomY(1)} disabled={yZoom <= 0.05} title="Zoom in the price axis" aria-label="Zoom in price axis">Y+</button>
          <button onClick={() => panY(1)} title="Move the price window up" aria-label="Pan price axis up">▲</button>
          <button onClick={() => panY(-1)} title="Move the price window down" aria-label="Pan price axis down">▼</button>
          <button aria-pressed={yLog} onClick={() => setYLog(v => !v)} title="Logarithmic price axis">Log</button>
          <button onClick={resetY} title="Fit the price axis to visible candles (also undoes dragging the axis)">Auto</button>
        </div>
        {ind.liq && <LiqMin value={liqMin} onChange={setLiqMin} />}
        <span className="stream-flags">
          {ind.depth && <span className={'live-dot' + (bookLive ? ' on' : '')} title="Order book WebSocket">book</span>}
          <span className={'live-dot' + (live ? ' on' : '')} title="Candle WebSocket">{live ? 'live' : '…'}</span>
        </span>
      </div>
      <div className="candle-legend mono">
        {shown && <>
          <span>O <b>{px(shown.open)}</b></span>
          <span>H <b>{px(shown.high)}</b></span>
          <span>L <b>{px(shown.low)}</b></span>
          <span>C <b className={chg >= 0 ? 'up' : 'down'}>{px(shown.close)}</b></span>
          <span className={chg >= 0 ? 'up' : 'down'}>{pctText(chg)}</span>
          {type === 'trades' && ind.vol && <span>Vol <b>{compact(shown.volume)}</b></span>}
        </>}
        {q.isError && <span className="down">Candles unavailable: {(q.error as Error).message}</span>}
      </div>
      <div className="candle-wrap">
        <div ref={box} style={{ height }} className="candle-canvas" />
        <canvas ref={overlay} className="candle-overlay" aria-hidden />
        <div
          ref={axisStrip} className="candle-axis-drag" title="Drag up/down to zoom the price axis, double-click to reset"
          onPointerDown={onAxisDown} onPointerMove={onAxisMove} onPointerUp={onAxisUp} onPointerCancel={onAxisUp}
          onDoubleClick={resetY}
        />
      </div>
      <div className="candle-readout mono"><span ref={readout} /></div>
    </div>
  );
}
