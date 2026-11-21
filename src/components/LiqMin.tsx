import { useEffect, useState } from 'react';
import { compact } from '../lib/format';

const KEY = 'xx:liqMin';
const STEPS = [0, 1e3, 2.5e3, 5e3, 1e4, 2.5e4, 5e4, 1e5, 2.5e5, 5e5, 1e6, 2.5e6, 5e6, 1e7];

export function loadLiqMin(): number {
  try { const v = Number(localStorage.getItem(KEY)); return v > 0 ? v : 0; } catch { return 0; }
}
export function saveLiqMin(v: number) {
  try { localStorage.setItem(KEY, String(v)); } catch {}
}

function parse(text: string): number | null {
  const t = text.trim().replace(/[\s,$]/g, '');
  if (t === '') return 0;
  const m = t.match(/^(\d*\.?\d+)([kmb])?$/i);
  if (!m) return null;
  const mult = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase()] ?? 1;
  return Number(m[1]) * mult;
}

const show = (v: number) => (v ? compact(v) : '0');

export function LiqMin({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(show(value));
  useEffect(() => setText(show(value)), [value]);
  const commit = () => {
    const v = parse(text);
    if (v == null) setText(show(value)); else onChange(Math.round(v));
  };
  const step = (dir: 1 | -1) => onChange(dir > 0
    ? STEPS.find(s => s > value) ?? value
    : [...STEPS].reverse().find(s => s < value) ?? 0);
  return (
    <div className="liq-min" title="Hide liquidation bars below this notional. Accepts 5000, 25k, 1.5m; arrow keys step through presets.">
      <span>Liq ≥ $</span>
      <button type="button" onClick={() => step(-1)} disabled={value <= 0} aria-label="Lower minimum">−</button>
      <input
        value={text} inputMode="decimal" spellCheck={false} aria-label="Minimum liquidation bar, USD"
        onChange={e => setText(e.target.value)} onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') commit();
          else if (e.key === 'ArrowUp') { e.preventDefault(); step(1); }
          else if (e.key === 'ArrowDown') { e.preventDefault(); step(-1); }
          else if (e.key === 'Escape') setText(show(value));
        }}
      />
      <button type="button" onClick={() => step(1)} aria-label="Raise minimum">+</button>
    </div>
  );
}
