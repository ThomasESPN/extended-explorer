export const C = {
  bg: '#070b0c',
  panel: '#0b1113',
  border: '#172225',
  grid: 'rgba(120, 150, 155, 0.07)',
  text: '#e4ecec',
  muted: '#7d8f92',
  faint: '#4b5b5e',
  accent: '#3ce0b0',
  up: '#3ce0b0',
  down: '#f6465d',
  s1: '#3ce0b0',
  s2: '#5fa8ff',
  s3: '#ffc542',
  s4: '#c78bff',
  long: '#3ce0b0',
  short: '#f6465d',
};

export const SERIES = [C.s1, C.s2, C.s3, C.s4, '#ff8f5a', '#5fd4f4', '#f3e37c', '#9fe870'];

export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
