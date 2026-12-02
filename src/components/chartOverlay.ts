import type { BookState } from '../api/book';
import { C, alpha } from '../lib/theme';
import { compact } from '../lib/format';

export const BAND_PX = 3;
const LIQ_PX = 3;
const LIQ_LABELS = 5;

export interface LiqLevel { lo: number; hi: number; usd: number; side: 'long' | 'short' }
export interface LiqBar extends LiqLevel { y0: number; y1: number }

export const LIQ_LONG = '#ffc542';
export const LIQ_SHORT = '#ff2ec4';

export function liqLevels(d: { price: number; step: number; down_usd: number[]; up_usd: number[] } | null | undefined): LiqLevel[] {
  if (!d || !(d.price > 0)) return [];
  const out: LiqLevel[] = [];
  const add = (cum: number[], sign: -1 | 1, side: LiqLevel['side']) => {
    cum.forEach((v, i) => {
      const usd = v - (i ? cum[i - 1] : 0);
      if (!(usd > 0)) return;
      const a = d.price * (1 + sign * i * d.step), b = d.price * (1 + sign * (i + 1) * d.step);
      out.push({ lo: Math.min(a, b), hi: Math.max(a, b), usd, side });
    });
  };
  add(d.down_usd, -1, 'long');
  add(d.up_usd, 1, 'short');
  return out;
}

/** Price window the explorer API covers (it only returns ±steps·step around the oracle price). */
export function liqWindow(d: { price: number; step: number; down_usd: number[]; up_usd: number[] } | null | undefined) {
  if (!d || !(d.price > 0)) return null;
  return { lo: d.price * (1 - d.down_usd.length * d.step), hi: d.price * (1 + d.up_usd.length * d.step) };
}

export interface Frame {
  w: number;
  h: number;
  priceTop: number;
  priceBottom: number;
}

export interface Bands {
  bid: Float64Array; ask: Float64Array;
  bidTotal: number; askTotal: number;
  liqBars: LiqBar[];
  liqLongTotal: number; liqShortTotal: number;
  liqHidden: number;
  frame: Frame;
}

export function draw(
  ctx: CanvasRenderingContext2D, f: Frame,
  opts: { book: BookState | null; depth: boolean; liq: LiqLevel[] | null; liqWindow?: { lo: number; hi: number } | null; liqMin: number; hoverY: number | null },
): Bands {
  const { w, h, priceTop, priceBottom } = f;
  const n = Math.max(1, Math.ceil(h / BAND_PX));
  const bands: Bands = {
    bid: new Float64Array(n), ask: new Float64Array(n), bidTotal: 0, askTotal: 0,
    liqBars: [], liqLongTotal: 0, liqShortTotal: 0, liqHidden: 0, frame: f,
  };
  ctx.clearRect(0, 0, w + 200, h + 200);
  const span = priceTop - priceBottom;
  if (!(span > 0) || !(w > 0)) return bands;
  const yOf = (p: number) => ((priceTop - p) / span) * h;
  const band = (p: number) => { const y = yOf(p); return y < 0 || y >= h ? -1 : Math.floor(y / BAND_PX); };
  ctx.font = "10px 'JetBrains Mono', ui-monospace, monospace";
  ctx.textBaseline = 'middle';

  if (opts.depth && opts.book && (opts.book.bids.size || opts.book.asks.size)) {
    const b = opts.book;
    for (const [p, q] of b.bids) { const i = band(p); if (i >= 0) { bands.bid[i] += p * q; bands.bidTotal += p * q; } }
    for (const [p, q] of b.asks) { const i = band(p); if (i >= 0) { bands.ask[i] += p * q; bands.askTotal += p * q; } }
    let max = 0;
    for (let i = 0; i < n; i++) max = Math.max(max, bands.bid[i], bands.ask[i]);
    const barW = w * 0.14;
    if (max > 0) {
      for (let i = 0; i < n; i++) {
        if (bands.bid[i]) { ctx.fillStyle = alpha(C.up, 0.55); ctx.fillRect(0, i * BAND_PX, Math.max(1, Math.sqrt(bands.bid[i] / max) * barW), BAND_PX - 1); }
        if (bands.ask[i]) { ctx.fillStyle = alpha(C.down, 0.55); ctx.fillRect(0, i * BAND_PX, Math.max(1, Math.sqrt(bands.ask[i] / max) * barW), BAND_PX - 1); }
      }
    }
    const curve = (prices: number[], side: Map<number, number>) => {
      const pts: [number, number][] = [];
      let cum = 0;
      for (const p of prices) {
        cum += p * side.get(p)!;
        const y = yOf(p);
        if (y >= -BAND_PX && y <= h + BAND_PX) pts.push([cum, y]);
        else if (pts.length) break;
      }
      return pts;
    };
    const bidCurve = curve([...b.bids.keys()].sort((x, y) => y - x), b.bids);
    const askCurve = curve([...b.asks.keys()].sort((x, y) => x - y), b.asks);
    const maxCum = Math.max(bidCurve.at(-1)?.[0] ?? 0, askCurve.at(-1)?.[0] ?? 0);
    const cumW = w * 0.22;
    if (maxCum > 0) {
      for (const [pts, color] of [[bidCurve, C.up], [askCurve, C.down]] as const) {
        if (pts.length < 2) continue;
        ctx.beginPath();
        ctx.moveTo(0, pts[0][1]);
        let lastX = 0;
        for (const [cum, y] of pts) { const x = (cum / maxCum) * cumW; ctx.lineTo(lastX, y); ctx.lineTo(x, y); lastX = x; }
        ctx.lineTo(0, pts[pts.length - 1][1]);
        ctx.closePath();
        ctx.fillStyle = alpha(color, 0.035);
        ctx.fill();
        ctx.beginPath();
        lastX = 0;
        ctx.moveTo(0, pts[0][1]);
        for (const [cum, y] of pts) { const x = (cum / maxCum) * cumW; ctx.lineTo(lastX, y); ctx.lineTo(x, y); lastX = x; }
        ctx.strokeStyle = alpha(color, 0.55);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = alpha(C.text, 0.55);
      ctx.textAlign = 'left';
      ctx.fillText('$' + compact(maxCum), cumW + 4, Math.max(8, Math.min(h - 8, (bidCurve.at(-1) ?? askCurve.at(-1))![1])));
    }
  }

  if (opts.liqWindow) drawLiqWindow(ctx, f, yOf, opts.liqWindow);
  if (opts.liq && opts.liq.length) drawLiq(ctx, f, yOf, opts.liq, opts.liqMin, opts.hoverY, bands);
  return bands;
}

// Dashed edges of the liquidation data window, so empty space beyond it reads as "no data", not "no liquidations".
function drawLiqWindow(ctx: CanvasRenderingContext2D, { w, h }: Frame, yOf: (p: number) => number, win: { lo: number; hi: number }) {
  ctx.save();
  ctx.setLineDash([2, 4]);
  ctx.strokeStyle = alpha(C.text, 0.22);
  ctx.lineWidth = 1;
  ctx.font = "10px 'JetBrains Mono', ui-monospace, monospace";
  ctx.textAlign = 'right';
  ctx.fillStyle = alpha(C.text, 0.4);
  for (const [p, label, dy] of [[win.hi, 'liq data limit', -7], [win.lo, 'liq data limit', 7]] as const) {
    const y = Math.round(yOf(p)) + 0.5;
    if (y < 0 || y > h) continue;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    ctx.fillText(label, w * 0.5, y + dy);
  }
  ctx.restore();
}

function drawLiq(
  ctx: CanvasRenderingContext2D, { w, h }: Frame, yOf: (p: number) => number,
  levels: LiqLevel[], min: number, hoverY: number | null, out: Bands,
) {
  const stepPx = Math.abs(yOf(levels[0].lo) - yOf(levels[0].hi));
  let bars: LiqBar[] = [];
  if (stepPx >= LIQ_PX) {
    for (const l of levels) {
      const y0 = yOf(l.hi), y1 = yOf(l.lo);
      if (y1 > 0 && y0 < h) bars.push({ ...l, y0, y1 });
    }
  } else {
    const byKey = new Map<string, LiqBar>();
    for (const l of levels) {
      const y = yOf((l.lo + l.hi) / 2);
      if (y < 0 || y >= h) continue;
      const i = Math.floor(y / LIQ_PX), k = l.side + i, b = byKey.get(k);
      if (b) { b.usd += l.usd; b.lo = Math.min(b.lo, l.lo); b.hi = Math.max(b.hi, l.hi); }
      else byKey.set(k, { ...l, y0: i * LIQ_PX, y1: (i + 1) * LIQ_PX });
    }
    bars = [...byKey.values()];
  }
  let max = 0;
  for (const b of bars) {
    max = Math.max(max, b.usd);
    if (b.side === 'long') out.liqLongTotal += b.usd; else out.liqShortTotal += b.usd;
  }
  const shown = bars.filter(b => b.usd >= min);
  out.liqHidden = bars.length - shown.length;
  out.liqBars = shown;
  if (!(max > 0) || !shown.length) return;

  const barW = w * 0.16;
  const color = (b: LiqBar) => (b.side === 'long' ? LIQ_LONG : LIQ_SHORT);
  const width = (b: LiqBar) => Math.max(2, Math.sqrt(b.usd / max) * barW);
  const hover = hoverY == null ? null : shown.find(b => hoverY >= b.y0 && hoverY < b.y1) || null;

  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  for (const b of shown) {
    const r = b.usd / max;
    ctx.fillStyle = alpha(color(b), (b === hover ? 0.16 : 0.03) + 0.09 * r);
    ctx.fillRect(0, b.y0, w, Math.max(1, b.y1 - b.y0));
  }
  ctx.restore();

  for (const b of shown) {
    const r = b.usd / max, bw = width(b);
    ctx.fillStyle = alpha(color(b), 0.4 + 0.55 * r);
    ctx.fillRect(w - bw, b.y0, bw, Math.max(1, b.y1 - b.y0 - 1));
  }
  if (hover) {
    ctx.strokeStyle = alpha(C.text, 0.9);
    ctx.lineWidth = 1;
    const bw = width(hover);
    ctx.strokeRect(w - bw - 0.5, hover.y0 - 0.5, bw + 1, Math.max(2, hover.y1 - hover.y0));
  }

  ctx.font = "10px 'JetBrains Mono', ui-monospace, monospace";
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const placed: number[] = [];
  for (const side of ['long', 'short'] as const) {
    const top = shown.filter(b => b.side === side).sort((a, b) => b.usd - a.usd).slice(0, LIQ_LABELS);
    top.forEach((b, k) => {
      const y = Math.max(8, Math.min(h - 8, (b.y0 + b.y1) / 2));
      if (placed.some(p => Math.abs(p - y) < 13)) return;
      placed.push(y);
      const text = (k === 0 ? (side === 'long' ? 'longs ' : 'shorts ') : '') + '$' + compact(b.usd);
      const tw = ctx.measureText(text).width;
      const x = w - width(b) - tw - 12;
      ctx.fillStyle = 'rgba(7, 11, 12, 0.85)';
      ctx.fillRect(x - 4, y - 7, tw + 8, 14);
      ctx.fillStyle = color(b);
      ctx.globalAlpha = k === 0 ? 1 : 0.8;
      ctx.fillText(text, x, y);
      ctx.globalAlpha = 1;
    });
  }
}
