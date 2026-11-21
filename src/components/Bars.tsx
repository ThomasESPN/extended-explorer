import type { ReactNode } from 'react';
import { C } from '../lib/theme';

export function HBars({ rows, fmt }: {
  rows: { key: string | number; label: ReactNode; value: number; note?: ReactNode }[];
  fmt: (v: number) => string;
}) {
  const max = Math.max(...rows.map(r => Math.abs(r.value)), 1);
  const hasNeg = rows.some(r => r.value < 0);
  return (
    <ul className="hbars">
      {rows.map(r => {
        const w = (Math.abs(r.value) / max) * (hasNeg ? 50 : 100);
        return (
          <li key={r.key}>
            <span className="hb-label">{r.label}</span>
            <span className="hb-track">
              {hasNeg && <span className="hb-axis" />}
              <span className="hb-bar" style={{
                width: w + '%',
                left: hasNeg ? (r.value < 0 ? 50 - w + '%' : '50%') : 0,
                background: r.value < 0 ? C.short : C.long,
              }} />
            </span>
            <span className={'hb-val mono ' + (r.value < 0 ? 'down' : 'up')}>{fmt(r.value)}</span>
            {r.note && <span className="hb-note">{r.note}</span>}
          </li>
        );
      })}
    </ul>
  );
}

export function TierChart({ tiers, first, size }: { tiers: number[]; first: number; size: number }) {
  const W = 600, H = 150, L = 44, B = 22, T = 8, R = 8;
  const max = Math.max(...tiers) / 1000;
  const x = (i: number) => L + (i / tiers.length) * (W - L - R);
  const y = (v: number) => T + (1 - v / (max || 1)) * (H - T - B);
  const d = tiers.map((r, i) => `${i ? 'L' : 'M'}${x(i)},${y(r / 1000)}H${x(i + 1)}`).join('');
  const notional = (i: number) => first + i * size;
  const label = (v: number) => (v >= 1e9 ? (v / 1e9).toFixed(1) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(0) + 'M' : (v / 1e3).toFixed(0) + 'k');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} className="tierchart" role="img" aria-label="Risk factor by position notional">
      {[0, 0.5, 1].map(f => (
        <g key={f}>
          <line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} className="gridline" />
          <text x={L - 6} y={y(max * f) + 4} textAnchor="end" className="tick">{(max * f * 100).toFixed(0)}%</text>
        </g>
      ))}
      <path d={d + `V${y(0)}H${x(0)}Z`} fill={C.s2} fillOpacity={0.12} />
      <path d={d} fill="none" stroke={C.s2} strokeWidth={2} />
      {[0, Math.floor(tiers.length / 2), tiers.length - 1].map(i => (
        <text key={i} x={x(i) + 2} y={H - 6} className="tick">${label(notional(i))}</text>
      ))}
    </svg>
  );
}
