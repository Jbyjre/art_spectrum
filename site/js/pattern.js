// Eight shares of light in, one lacy pattern out.
//
// Every band has a ringing pattern, the kind sand makes on a metal plate when
// it hums. They are added up, each as strong as its band, and the raised lines
// go where the sum is zero.

import { MODES, STEPS, TILT } from './bands.js';

// Squaring the shares lets the strongest bands stand out more.
export function bolder(shares) {
  const squared = shares.map((r) => r * r);
  const sum = squared.reduce((a, b) => a + b, 0);
  return squared.map((r) => r / sum);
}

function waves(n, reach) {
  const cos = [], sin = [];
  for (let k = 0; k <= 8; k++) {
    cos.push(new Float64Array(n));
    sin.push(new Float64Array(n));
    for (let i = 0; i < n; i++) {
      const x = -reach + (2 * reach * i) / (n - 1);
      cos[k][i] = Math.cos(k * Math.PI * x);
      sin[k][i] = -k * Math.PI * Math.sin(k * Math.PI * x);
    }
  }
  return { cos, sin };
}

function field(shares, n, reach) {
  const { cos, sin } = waves(n, reach);
  const f = new Float64Array(n * n), slope = new Float64Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let v = 0, dx = 0, dy = 0;
      for (let b = 0; b < 8; b++) {
        const [p, q] = MODES[b], r = shares[b];
        v += r * (cos[q][j] * cos[p][i] - TILT * cos[p][j] * cos[q][i]);
        dx += r * (cos[q][j] * sin[p][i] - TILT * cos[p][j] * sin[q][i]);
        dy += r * (sin[q][j] * cos[p][i] - TILT * sin[p][j] * cos[q][i]);
      }
      f[j * n + i] = v;
      slope[j * n + i] = Math.hypot(dx, dy);
    }
  }
  return { f, slope };
}

// Line strength from 0 to 1 on an n by n grid. Row 0 is the bottom edge.
// `reach` above 1 draws a little past the tile, so lines arrive at its edge cleanly.
export function lineStrength(shares, n = 321, reach = 1) {
  const { f, slope } = field(shares, n, reach);
  const inside = reach === 1 ? f : field(shares, 241, 1).f;
  let top = 0;
  for (const v of inside) top = Math.max(top, Math.abs(v));
  top = top || 1;
  const out = new Float64Array(n * n);
  for (let k = 0; k < out.length; k++) {
    const v = f[k] / top, s = slope[k] / top / (4 * Math.PI);
    const d = Math.abs(v) / Math.sqrt(s * s + 0.0256);
    out[k] = Math.exp(-(0.5 * (v / 0.16) ** 2 + 0.5 * (d / 0.42) ** 2));
  }
  return out;
}

// One band's pattern alone, as the distance in mm to its nearest line.
export function bandDistance(band, n, reach, size) {
  const one = MODES.map((_, b) => (b === band ? 1 : 0));
  const { f, slope } = field(one, n, reach);
  return f.map((v, k) => ((Math.abs(v) / Math.sqrt(slope[k] ** 2 + 0.8)) * size) / 2);
}

// Closed outlines around everything above `level`. The high side is always on
// the left, so outsides run counterclockwise and holes run clockwise.
export function outlines(grid, n, level, half) {
  const m = n + 2, cells = m * m;
  const at = (i, j) => (i < 1 || j < 1 || i > n || j > n ? -1e9 : grid[(j - 1) * n + i - 1]);
  const next = new Int32Array(2 * cells).fill(-1);
  const step = (2 * half) / (n - 1);
  for (let j = 0; j < m - 1; j++) {
    for (let i = 0; i < m - 1; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
      const kind = (a > level) | ((b > level) << 1) | ((c > level) << 2) | ((d > level) << 3);
      if (kind === 0 || kind === 15) continue;
      const B = j * m + i, T = (j + 1) * m + i, L = cells + j * m + i, R = L + 1;
      const joined = (a + b + c + d) / 4 > level;
      switch (kind) {
        case 1: next[B] = L; break;
        case 2: next[R] = B; break;
        case 3: next[R] = L; break;
        case 4: next[T] = R; break;
        case 5: if (joined) { next[B] = R; next[T] = L; } else { next[B] = L; next[T] = R; } break;
        case 6: next[T] = B; break;
        case 7: next[T] = L; break;
        case 8: next[L] = T; break;
        case 9: next[B] = T; break;
        case 10: if (joined) { next[L] = B; next[R] = T; } else { next[R] = B; next[L] = T; } break;
        case 11: next[R] = T; break;
        case 12: next[L] = R; break;
        case 13: next[B] = R; break;
        case 14: next[L] = B; break;
      }
    }
  }
  const point = (edge) => {
    const upright = edge >= cells, k = upright ? edge - cells : edge;
    const i = k % m, j = (k - i) / m;
    const a = at(i, j), b = upright ? at(i, j + 1) : at(i + 1, j);
    // Past the border there is nothing to blend with, so stop at the border.
    const t = a < -1e8 ? 1 : b < -1e8 ? 0 : (level - a) / (b - a);
    return [(i - 1 + (upright ? 0 : t)) * step - half, (j - 1 + (upright ? t : 0)) * step - half];
  };
  const rings = [];
  for (let start = 0; start < next.length; start++) {
    if (next[start] < 0) continue;
    const ring = [];
    for (let e = start; next[e] >= 0;) {
      const p = point(e), last = ring[ring.length - 1];
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-6) ring.push(p);
      const to = next[e];
      next[e] = -1;
      e = to;
    }
    if (ring.length > 2) rings.push(ring);
  }
  return rings;
}

export function ringArea(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return sum / 2;
}

// The three outlines of a pattern for drawing on a page, on a square from -1 to 1.
export function drawing(shares, n = 181) {
  const g = lineStrength(shares, n);
  return STEPS.map((level) => outlines(g, n, level, 1));
}
