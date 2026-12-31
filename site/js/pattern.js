// The lace: eight shares of light in, one pattern of raised lines out.
//
// Every band of light has a ringing pattern, the kind sand makes on a metal
// plate when it hums. They are added up, each as strong as its band, and the
// lines go where the sum is zero.

import { MODES, TILT } from './bands.js';

const PI = Math.PI;

// Squaring the shares lets the strongest bands stand out.
function strengths(shares) {
  const squared = shares.map((r) => Math.max(0, r) ** 2), sum = squared.reduce((a, b) => a + b, 0) || 1;
  return squared.map((r) => r / sum);
}

// The sum at u, v, where the pattern repeats every 2, and its two slopes.
function ringing(strong, u, v) {
  let f = 0, fu = 0, fv = 0;
  for (let b = 0; b < 8; b++) {
    const [p, q] = MODES[b], r = strong[b];
    const cpu = Math.cos(p * PI * u), cqu = Math.cos(q * PI * u), cpv = Math.cos(p * PI * v), cqv = Math.cos(q * PI * v);
    f += r * (cqv * cpu - TILT * cpv * cqu);
    fu -= r * PI * (p * cqv * Math.sin(p * PI * u) - TILT * q * cpv * Math.sin(q * PI * u));
    fv -= r * PI * (q * Math.sin(q * PI * v) * cpu - TILT * p * Math.sin(p * PI * v) * cqu);
  }
  return [f, fu, fv];
}

function loudest(strong) {
  let top = 0;
  for (let j = 0; j <= 48; j++) for (let i = 0; i <= 48; i++) top = Math.max(top, Math.abs(ringing(strong, i / 48, j / 48)[0]));
  return top || 1;
}

// Readings of one blob, in order from left to right. The returned function gives
// two numbers at u, v: how strong the line is there, from 0 in the open spots to
// 1 on a line, and how far away the middle of the nearest line is. Its `across`,
// 0 to 1, says how far to shift from the first reading to the last.
export function lace(readings) {
  const all = readings.map(strengths), top = all.reduce((sum, s) => sum + loudest(s), 0) / all.length;
  const blended = Array.from({ length: 33 }, (_, k) => {
    const t = (k / 32) * (all.length - 1), i = Math.min(all.length - 1, Math.floor(t)), j = Math.min(all.length - 1, i + 1);
    return all[i].map((r, b) => r + (all[j][b] - r) * (t - i));
  });
  return (u, v, across = 0.5) => {
    const [f, fu, fv] = ringing(blended[Math.round(32 * Math.min(1, Math.max(0, across)))], u, v);
    const s = f / top, steep = Math.hypot(fu, fv) / top, slope = steep / (4 * PI), d = Math.abs(s) / Math.sqrt(slope * slope + 0.0256);
    return [Math.exp(-(0.5 * (s / 0.16) ** 2 + 0.5 * (d / 0.42) ** 2)), Math.abs(s) / (steep + 1e-6)];
  };
}

// How close together a reading's lines run: about how many fit in the pattern's width.
export function busy(readings) {
  const each = readings.map((r) => { const strong = strengths(r); return Math.sqrt(MODES.reduce((sum, [p, q], b) => sum + strong[b] * (p * p + q * q), 0) / 2); });
  return each.reduce((a, b) => a + b, 0) / each.length;
}

// The plain sum, squeezed to -1..1, for wobbling an outline.
export function wobble(shares) {
  if (!shares) return () => 0;
  const strong = strengths(shares);
  return (u, v) => Math.tanh(1.2 * ringing(strong, u, v)[0]);
}
