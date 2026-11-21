import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createChart, ColorType, CrosshairMode, LineType,
  type IChartApi, type ISeriesApi, type UTCTimestamp, type DeepPartial, type ChartOptions,
} from 'lightweight-charts';
import { C, alpha } from '../lib/theme';
import { time as fmtTime } from '../lib/format';

export interface Series {
  name: string;
  color: string;
  points: [number, number][];
  kind?: 'line' | 'area' | 'step' | 'histogram';
}

export const baseOptions = (fmt: (v: number) => string): DeepPartial<ChartOptions> => ({
  autoSize: true,
  layout: {
    background: { type: ColorType.Solid, color: 'transparent' },
    textColor: C.muted,
    fontFamily: "'JetBrains Mono', ui-monospace, monospace",
    fontSize: 11,
    attributionLogo: false,
  },
  grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
  rightPriceScale: { borderColor: C.border },
  timeScale: { borderColor: C.border, timeVisible: true, secondsVisible: false },
  crosshair: {
    mode: CrosshairMode.Normal,
    vertLine: { color: alpha(C.text, 0.25), labelBackgroundColor: '#1b2a2e' },
    horzLine: { color: alpha(C.text, 0.25), labelBackgroundColor: '#1b2a2e' },
  },
  localization: { priceFormatter: fmt },
  handleScroll: { vertTouchDrag: false },
});

export function clean(points: [number, number][]) {
  const m = new Map<number, number>();
  for (const [t, v] of points) if (isFinite(v) && isFinite(t)) m.set(Math.floor(t), v);
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ time: t as UTCTimestamp, value: v }));
}

export function TimeChart({
  series, fmt, height = 220, zero = false,
}: { series: Series[]; fmt: (v: number) => string; height?: number; zero?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const [hover, setHover] = useState<{ t: number; vals: (number | undefined)[] } | null>(null);
  const sig = series.map(s => `${s.name}:${s.color}:${s.kind}:${s.points.length}:${s.points[0]?.join()}:${s.points[s.points.length - 1]?.join()}`).join('|');
  const live = useMemo(() => series.filter(s => s.points.length), [sig]);
  const fmtRef = useRef(fmt);
  fmtRef.current = fmt;

  useEffect(() => {
    if (!box.current || !live.length) return;
    const c = createChart(box.current, baseOptions(v => fmtRef.current(v)));
    chart.current = c;
    const apis: ISeriesApi<any>[] = live.map(s => {
      const pf = { type: 'custom' as const, formatter: (v: number) => fmtRef.current(v), minMove: 1e-9 };
      const kind = s.kind || (live.length === 1 ? 'area' : 'line');
      const api =
        kind === 'histogram'
          ? c.addHistogramSeries({ color: s.color, priceFormat: pf })
          : kind === 'area'
            ? c.addAreaSeries({
                lineColor: s.color, lineWidth: 2, topColor: alpha(s.color, 0.28), bottomColor: alpha(s.color, 0.01),
                priceFormat: pf, priceLineVisible: false,
              })
            : c.addLineSeries({
                color: s.color, lineWidth: 2, priceFormat: pf, priceLineVisible: false,
                lineType: kind === 'step' ? LineType.WithSteps : LineType.Simple,
              });
      api.setData(clean(s.points));
      if (zero) api.applyOptions({ autoscaleInfoProvider: (orig: () => any) => {
        const r = orig();
        if (!r) return r;
        return { ...r, priceRange: { minValue: Math.min(0, r.priceRange.minValue), maxValue: Math.max(0, r.priceRange.maxValue) } };
      } });
      return api;
    });
    c.timeScale().fitContent();
    c.subscribeCrosshairMove(p => {
      if (!p.time || !p.point) { setHover(null); return; }
      setHover({ t: p.time as number, vals: apis.map(a => (p.seriesData.get(a) as any)?.value) });
    });
    return () => { c.remove(); chart.current = null; };
  }, [live, zero]);

  if (!live.length) return <div className="empty" style={{ height }}>No history in this range.</div>;
  const last = live.map(s => s.points[s.points.length - 1]?.[1]);
  return (
    <div className="tchart" style={{ height }}>
      <div className="tchart-legend">
        {hover && <span className="t">{fmtTime(hover.t)}</span>}
        {live.map((s, i) => (
          <span key={s.name}>
            <i style={{ background: s.color }} />
            {live.length > 1 && <span className="muted">{s.name} </span>}
            <b>{fmt((hover ? hover.vals[i] : last[i]) ?? NaN)}</b>
          </span>
        ))}
      </div>
      <div ref={box} className="tchart-canvas" />
    </div>
  );
}
