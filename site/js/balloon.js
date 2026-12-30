// The height of a balloon blown up through a hole shaped like the mask.
//
// A soap film over the hole obeys "the curvature is the same everywhere". That
// is one equation per cell, solved here with conjugate gradients. The square
// root of the film's height gives the round shoulders of a balloon.

import { blur } from './grid.js';

export function balloon(mask, edge, nx, ny, spacing) {
  const index = new Int32Array(mask.length).fill(-1), cells = [];
  mask.forEach((v, k) => { if (v) { index[k] = cells.length; cells.push(k); } });
  const n = cells.length, near = new Int32Array(4 * n);
  cells.forEach((k, c) => {
    const i = k % nx;
    near[4 * c] = i > 0 ? index[k - 1] : -1;
    near[4 * c + 1] = i < nx - 1 ? index[k + 1] : -1;
    near[4 * c + 2] = k >= nx ? index[k - nx] : -1;
    near[4 * c + 3] = k + nx < mask.length ? index[k + nx] : -1;
  });
  const film = new Float64Array(n), r = new Float64Array(n).fill(spacing * spacing), p = Float64Array.from(r), q = new Float64Array(n);
  let rr = n * spacing ** 4;
  const enough = rr * 1e-8;
  for (let turn = 0; turn < 3000 && rr > enough; turn++) {
    let pq = 0;
    for (let c = 0; c < n; c++) {
      let v = 4 * p[c];
      for (let s = 4 * c; s < 4 * c + 4; s++) if (near[s] >= 0) v -= p[near[s]];
      q[c] = v;
      pq += v * p[c];
    }
    const a = rr / pq;
    let next = 0;
    for (let c = 0; c < n; c++) {
      film[c] += a * p[c];
      r[c] -= a * q[c];
      next += r[c] * r[c];
    }
    const b = next / rr;
    for (let c = 0; c < n; c++) p[c] = r[c] + b * p[c];
    rr = next;
  }
  // Cells make a jagged rim. Dividing by the smooth distance to the edge gives
  // something flat enough to blur, and multiplying it back leaves a clean rim.
  const ratio = new Float32Array(mask.length), weight = new Float32Array(mask.length);
  cells.forEach((k, c) => {
    const w = Math.min(1, Math.max(0, edge[k] / spacing));
    ratio[k] = (w * film[c]) / Math.max(edge[k], 0.5 * spacing);
    weight[k] = w;
  });
  const smooth = blur(ratio, nx, ny, 1.5), sum = blur(weight, nx, ny, 1.5);
  return Float32Array.from(mask, (_, k) => (edge[k] > 0 && sum[k] > 1e-4 ? Math.sqrt(Math.max(0, (smooth[k] / sum[k]) * edge[k])) : 0));
}
