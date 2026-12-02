import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Liquidations, MiniMapData } from '../api/explorer';
import { price, usd, usd0, ticker } from '../lib/format';
import { C } from '../lib/theme';

function niceTicks(lo: number, hi: number, n = 4) {
  if (lo === hi) { lo -= Math.abs(lo) * 0.1 || 1; hi += Math.abs(hi) * 0.1 || 1; }
  const step0 = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0)!;
  const start = Math.floor(lo / step) * step, ticks: number[] = [];
  for (let v = start; v <= hi + step * 1e-9; v += step) ticks.push(+v.toPrecision(12));
  if (ticks[ticks.length - 1] < hi) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const points = (down: number[], up: number[], step: number): [number, number][] => [
  ...down.map((y, i) => [-(i + 1) * step, y] as [number, number]).reverse(), [0, 0],
  ...up.map((y, i) => [(i + 1) * step, y] as [number, number]),
];

// Half-width of the visible price window (fraction of the price). The API returns ±5%.
const X_SPANS = [0.005, 0.01, 0.02, 0.03, 0.05];
const X_KEY = 'xx:liqmapSpan';

export function LiqMap({ d, assetName, range }: {
  d: Liquidations; assetName: string; range: { lo: number; hi: number } | null;
}) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const steps = d.down_usd.length, step = d.step, span = steps * step;
  const [want, setWant] = useState(() => { try { return Number(localStorage.getItem(X_KEY)) || span; } catch { return span; } });
  const pick = (v: number) => { setWant(v); try { localStorage.setItem(X_KEY, String(v)); } catch {} };
  const options = [...X_SPANS.filter(v => v < span - 1e-9), span];
  const vs = Math.min(span, Math.max(step * 2, want));
  const vSteps = Math.min(steps, Math.round(vs / step));
  const allPts = points(d.down_usd, d.up_usd, step);
  const pts = allPts.slice(steps - vSteps, steps + vSteps + 1);
  const max = Math.max(...allPts.map(p => p[1]));
  if (max === 0) return <div className="empty">No account in this market is within {(span * 100).toFixed(0)}% of liquidation.</div>;
  const vMax = Math.max(...pts.map(p => p[1]));

  const H = 260, L = 64, R = 40, T = 10, B = 40;
  const ticks = niceTicks(0, vMax || max);
  const y1 = ticks[ticks.length - 1];
  const x = (s: number) => L + (s + vs) / (2 * vs) * (W - L - R);
  const y = (v: number) => T + (1 - v / y1) * (H - T - B);
  const seg = (from: number, to: number) => pts.slice(from, to + 1);
  const line = (s: [number, number][]) => s.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ',' + y(p[1]).toFixed(1)).join('');
  const k = hover == null ? null : Math.max(-vSteps, Math.min(vSteps, hover));
  const hp = k == null ? null : pts[k + vSteps];

  return (
    <div ref={ref} className="liqmap">
      <div className="liqmap-bar">
        <div className="seg small" role="group" aria-label="Price range shown">
          {options.map(v => (
            <button key={v} aria-pressed={Math.abs(v - vs) < 1e-9} onClick={() => pick(v)} title={`Show prices within ±${+(v * 100).toFixed(2)}% of ${price(d.price)}`}>
              ±{+(v * 100).toFixed(2)}%
            </button>
          ))}
        </div>
      </div>
      <div className="legend">
        <span><i style={{ background: C.long }} />Longs liquidated (price falls)</span>
        <span><i style={{ background: C.short }} />Shorts liquidated (price rises)</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`Liquidation map for ${assetName}`}
        onPointerMove={e => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const s = ((e.clientX - r.left - L) / (W - L - R)) * 2 * vs - vs;
          setHover(Math.round(s / step));
        }}
        onPointerLeave={() => setHover(null)}>
        {ticks.map(v => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 0 ? 'baseline' : 'gridline'} />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="tick">{usd(v)}</text>
          </g>
        ))}
        {[-1, -0.5, 0, 0.5, 1].map(f => {
          const s = f * vs;
          return (
            <g key={f}>
              <text x={x(s)} y={H - 22} textAnchor="middle" className="tick">{(s > 0 ? '+' : '') + (s * 100).toFixed(1)}%</text>
              <text x={x(s)} y={H - 6} textAnchor="middle" className="tick">{price(d.price * (1 + s))}</text>
            </g>
          );
        })}
        {range && (() => {
          const lo = Math.max(-vs, range.lo), hi = Math.min(vs, range.hi);
          if (hi <= lo) return null;
          return <>
            <rect x={x(lo)} y={T} width={Math.max(1, x(hi) - x(lo))} height={H - B - T} className="range" />
            <text x={(x(lo) + x(hi)) / 2} y={T + 12} textAnchor="middle" className="range-label">
              24h range {(range.lo * 100).toFixed(1)}% to +{(range.hi * 100).toFixed(1)}%
            </text>
          </>;
        })()}
        <line x1={x(0)} x2={x(0)} y1={T} y2={H - B} className="baseline" />
        {vMax === 0 && (
          <text x={(L + W - R) / 2} y={(T + H - B) / 2} textAnchor="middle" className="range-label">
            Nothing becomes liquidatable within ±{+(vs * 100).toFixed(2)}%. Widen the range to see more.
          </text>
        )}
        {([[C.long, 0, vSteps], [C.short, vSteps, 2 * vSteps]] as const).map(([color, from, to]) => {
          const s = seg(from, to);
          const l = line(s);
          return (
            <g key={color}>
              <path d={`${l}L${x(s[s.length - 1][0]).toFixed(1)},${y(0)}L${x(s[0][0]).toFixed(1)},${y(0)}Z`} fill={color} fillOpacity={0.14} />
              <path d={l} fill="none" stroke={color} strokeWidth={2} />
            </g>
          );
        })}
        {hp && <line x1={x(hp[0])} x2={x(hp[0])} y1={T} y2={H - B} className="crosshair" />}
      </svg>
      {hp && k != null && (
        <div className="tooltip" style={{ left: x(hp[0]) > W / 2 ? x(hp[0]) - 250 : x(hp[0]) + 12, top: 84 }}>
          <div><b>{usd(hp[1])}</b>{k < 0 ? ' of longs liquidated' : k > 0 ? ' of shorts liquidated' : ' at the current price'}</div>
          <div className="t">{hp[0] > 0 ? '+' : ''}{(hp[0] * 100).toFixed(2)}%, {assetName} at {price(d.price * (1 + hp[0]))}</div>
        </div>
      )}
    </div>
  );
}

export function MiniMap({ m, step }: { m: MiniMapData; step: number }) {
  const steps = m.down_usd.length, span = steps * step, W = 300, H = 84;
  const pts = points(m.down_usd, m.up_usd, step);
  const max = Math.max(...pts.map(p => p[1])) || 1;
  const x = (s: number) => (s + span) / (2 * span) * W, y = (v: number) => H - 2 - v / max * (H - 6);
  const lo = Math.max(-span, m.lo), hi = Math.min(span, m.hi);
  const rangeText = `${(m.lo * 100).toFixed(1)}% to +${(m.hi * 100).toFixed(1)}%`;
  const atLeast = m.lo < -span || m.hi > span ? 'at least ' : '';
  return (
    <Link className="mini" to={'/market/' + m.asset}>
      <span className="mini-head"><b>{ticker(m.name)}</b><span>{usd0(m.total_usd)} within 5%</span></span>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
        aria-label={`${ticker(m.name)}: ${usd(m.total_usd)} liquidatable within 5% either way`}>
        <rect x={x(lo)} y={0} width={Math.max(1.5, x(hi) - x(lo))} height={H} className="range" />
        {([[C.long, 0, steps], [C.short, steps, 2 * steps]] as const).map(([color, from, to]) => {
          const s = pts.slice(from, to + 1);
          const l = s.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ',' + y(p[1]).toFixed(1)).join('');
          return (
            <g key={color}>
              <path d={`${l}L${x(s[s.length - 1][0])},${H}L${x(s[0][0])},${H}Z`} fill={color} fillOpacity={0.16} />
              <path d={l} fill="none" stroke={color} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
        <line x1={x(0)} x2={x(0)} y1={0} y2={H} className="baseline" />
      </svg>
      <span className="mini-foot">
        {m.in_range_usd > 0
          ? `Repeat the last 24h (${rangeText}): ${atLeast}${usd0(m.in_range_usd)} liquidated`
          : `Repeat the last 24h (${rangeText}): nothing liquidated`}
      </span>
    </Link>
  );
}
