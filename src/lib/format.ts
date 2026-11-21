const compactFmt = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 });

export const ok = (v: unknown): v is number => typeof v === 'number' && isFinite(v);

export function compact(v: number | null | undefined): string {
  return ok(v) ? compactFmt.format(v) : '–';
}

export function usd(v: number | null | undefined): string {
  if (!ok(v)) return '–';
  const a = Math.abs(v);
  const s = a >= 1e4 ? compactFmt.format(a) : a.toLocaleString('en', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  return (v < 0 ? '-$' : '$') + s;
}

export function usd0(v: number | null | undefined): string {
  if (!ok(v)) return '–';
  return Math.abs(v) >= 1e4 ? usd(v) : (v < 0 ? '-$' : '$') + Math.round(Math.abs(v)).toLocaleString('en');
}

export function usdFull(v: number | null | undefined): string {
  if (!ok(v)) return '–';
  return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
}

export function num(v: number | null | undefined, digits = 4): string {
  if (!ok(v)) return '–';
  return Math.abs(v) >= 1e6 ? compactFmt.format(v) : v.toLocaleString('en', { maximumFractionDigits: digits });
}

export function int(v: number | null | undefined): string {
  return ok(v) ? Math.round(v).toLocaleString('en') : '–';
}

export function price(v: number | null | undefined): string {
  if (!ok(v)) return '–';
  const digits = v >= 1000 ? 2 : v >= 1 ? 4 : 8;
  return '$' + v.toLocaleString('en', { maximumSignificantDigits: 6, maximumFractionDigits: digits });
}

export function px(v: number | null | undefined): string {
  return price(v).replace('$', '');
}

export function pctText(v: number | null | undefined, digits = 2, sign = true): string {
  if (!ok(v)) return '–';
  const s = (v * 100).toFixed(digits) + '%';
  return sign && v > 0 ? '+' + s : s;
}

export function time(t: number | null | undefined): string {
  return t ? new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '–';
}

export function shortTime(t: number): string {
  return new Date(t * 1000).toISOString().slice(11, 19);
}

export function ago(t: number | null | undefined): string {
  if (!t) return '–';
  const s = Math.max(0, Date.now() / 1000 - t);
  if (s < 90) return Math.round(s) + 's ago';
  if (s < 5400) return Math.round(s / 60) + 'm ago';
  if (s < 172800) return Math.round(s / 3600) + 'h ago';
  return Math.round(s / 86400) + 'd ago';
}

export function short(hex: string | null | undefined, head = 10, tail = 6): string {
  return hex && hex.length > head + tail + 2 ? hex.slice(0, head) + '…' + hex.slice(-tail) : hex || '–';
}

export function hexOf(bytes: unknown): string {
  return Array.isArray(bytes)
    ? '0x' + (bytes as number[]).map(b => b.toString(16).padStart(2, '0')).join('')
    : String(bytes);
}

export const ticker = (name: string | null | undefined) => (name || '').replace(/-\d+$/, '');

export const isEvmAddress = (s: string) => /^0x[0-9a-fA-F]{40}$/.test(s);
export const isStarkKey = (s: string) => /^0x[0-9a-fA-F]{50,64}$/.test(s);
export const isTxHash = (s: string) => /^0x[0-9a-fA-F]{64}$/.test(s);

export function thin<T>(points: T[], max = 600): T[] {
  if (points.length <= max) return points;
  const k = Math.ceil(points.length / max);
  const out = points.filter((_, i) => i % k === 0);
  if (out[out.length - 1] !== points[points.length - 1]) out.push(points[points.length - 1]);
  return out;
}

export const VERB: Record<string, (side: string) => string> = {
  opened: s => `opened a ${s}`,
  closed: s => `closed a ${s}`,
  flipped: s => `flipped ${s}`,
  'added to': s => `added to a ${s}`,
  trimmed: s => `trimmed a ${s}`,
};
export const verb = (action: string, side: string) => (VERB[action] ? VERB[action](side) : action);

const HEAT: [number, string][] = [[0, '#ff2ec4'], [0.05, '#ff5470'], [0.15, '#ffc542'], [0.3, '#5fd4f4']];
export function heat(c: number): string {
  if (!(c > 0)) return HEAT[0][1];
  for (let i = 1; i < HEAT.length; i++) {
    const [c1, h1] = HEAT[i];
    if (c <= c1) {
      const [c0, h0] = HEAT[i - 1];
      const f = (c - c0) / (c1 - c0);
      const mix = (k: number) => Math.round(parseInt(h0.substr(k, 2), 16) * (1 - f) + parseInt(h1.substr(k, 2), 16) * f);
      return `rgb(${mix(1)}, ${mix(3)}, ${mix(5)})`;
    }
  }
  return HEAT[HEAT.length - 1][1];
}

export function copy(text: string) {
  navigator.clipboard?.writeText(text).catch(() => {});
}
