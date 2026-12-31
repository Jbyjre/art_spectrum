// Small image tools for flat arrays of nx by ny numbers.

// Three passes of a running average, which is close to a Gaussian blur.
export function blur(a, nx, ny, sigma) {
  if (sigma < 0.3) return new Float32Array(a);
  let from = new Float32Array(a), to = new Float32Array(a.length);
  const ideal = Math.sqrt(4 * sigma * sigma + 1), r = Math.max(1, Math.round((ideal - 1) / 2));
  const line = (start, step, n) => {
    const last = start + (n - 1) * step;
    let sum = from[start] * (r + 1);
    for (let k = 1; k <= r; k++) sum += from[Math.min(start + k * step, last)];
    for (let k = 0; k < n; k++) {
      to[start + k * step] = sum / (2 * r + 1);
      sum += from[Math.min(start + (k + r + 1) * step, last)] - from[Math.max(start + (k - r) * step, start)];
    }
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < ny; j++) line(j * nx, 1, nx);
    [from, to] = [to, from];
    for (let i = 0; i < nx; i++) line(i, nx, ny);
    [from, to] = [to, from];
  }
  return from;
}

// One light pass over each cell and its neighbors, enough to take the stairs out.
export function soften(a, nx, ny) {
  const mid = new Float32Array(a.length), out = new Float32Array(a.length);
  for (let k = 0; k < a.length; k++) { const i = k % nx; mid[k] = (a[i ? k - 1 : k] + 2 * a[k] + a[i < nx - 1 ? k + 1 : k]) / 4; }
  for (let k = 0; k < a.length; k++) out[k] = (mid[k >= nx ? k - nx : k] + 2 * mid[k] + mid[k + nx < a.length ? k + nx : k]) / 4;
  return out;
}

// For every cell, the nearest one where `mask` is set (Felzenszwalb and
// Huttenlocher's method, one direction at a time): its place, or -1, and how
// many cells away it is, squared.
export function nearestTo(mask, nx, ny) {
  const n = nx * ny, far = new Float64Array(n), from = new Int32Array(n).fill(-1), long = Math.max(nx, ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0, last = -1; i < nx; i++) { const k = j * nx + i; if (mask[k]) last = k; from[k] = last; far[k] = last < 0 ? Infinity : (k - last) ** 2; }
    for (let i = nx - 1, last = -1; i >= 0; i--) { const k = j * nx + i; if (mask[k]) last = k; if (last >= 0 && (last - k) ** 2 < far[k]) { far[k] = (last - k) ** 2; from[k] = last; } }
  }
  const at = new Int32Array(long), edge = new Float64Array(long + 1), f = new Float64Array(long), src = new Int32Array(long);
  for (let i = 0; i < nx; i++) {
    let top = -1;
    for (let q = 0; q < ny; q++) {
      const k = q * nx + i;
      f[q] = far[k];
      src[q] = from[k];
      if (src[q] < 0) continue;
      let s = -Infinity;
      while (top >= 0) {
        const p = at[top];
        s = (f[q] + q * q - f[p] - p * p) / (2 * (q - p));
        if (s > edge[top]) break;
        top--;
        s = -Infinity;
      }
      at[++top] = q;
      edge[top] = s;
    }
    if (top < 0) continue;
    edge[top + 1] = Infinity;
    for (let q = 0, t = 0; q < ny; q++) {
      while (edge[t + 1] < q) t++;
      const p = at[t], k = q * nx + i;
      far[k] = (q - p) * (q - p) + f[p];
      from[k] = src[p];
    }
  }
  return { far, from };
}

// Distance in cells from every cell to the nearest one where `mask` is set.
export function distanceTo(mask, nx, ny) {
  const { far } = nearestTo(mask, nx, ny), out = new Float32Array(far.length);
  for (let k = 0; k < out.length; k++) out[k] = Math.min(1e6, Math.sqrt(far[k]));
  return out;
}

// How deep inside the mask a cell is (positive) or how far outside (negative), in cells.
export function depth(mask, nx, ny) {
  const inside = distanceTo(mask.map((v) => (v ? 0 : 1)), nx, ny), outside = distanceTo(mask, nx, ny);
  return inside.map((v, k) => (mask[k] ? v - 0.5 : 0.5 - outside[k]));
}

// Keep only what a disk of radius r (in cells) can reach.
export function opened(mask, nx, ny, r) {
  const outside = new Uint8Array(mask.length), core = new Uint8Array(mask.length), out = new Uint8Array(mask.length), most = r * r;
  for (let k = 0; k < mask.length; k++) outside[k] = mask[k] ? 0 : 1;
  const edge = nearestTo(outside, nx, ny).far;
  for (let k = 0; k < mask.length; k++) core[k] = mask[k] && edge[k] > most ? 1 : 0;
  const near = nearestTo(core, nx, ny).far;
  for (let k = 0; k < mask.length; k++) out[k] = near[k] <= most ? 1 : 0;
  return out;
}

// Separate islands, biggest first: [{ size, mask }].
export function islands(mask, nx, ny) {
  const seen = new Uint8Array(mask.length), stack = new Int32Array(mask.length), found = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const island = new Uint8Array(mask.length);
    let top = 0, size = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top) {
      const k = stack[--top], i = k % nx;
      island[k] = 1;
      size++;
      for (const [ok, q] of [[i > 0, k - 1], [i < nx - 1, k + 1], [k >= nx, k - nx], [k + nx < mask.length, k + nx]]) {
        if (ok && mask[q] && !seen[q]) { seen[q] = 1; stack[top++] = q; }
      }
    }
    found.push({ size, mask: island });
  }
  return found.sort((a, b) => b.size - a.size);
}

export function filled(mask, nx, ny) {
  const outside = islands(mask.map((v) => (v ? 0 : 1)), nx, ny), out = new Uint8Array(mask.length).fill(1);
  for (const { mask: hole } of outside) {
    let open = false;
    for (let i = 0; i < nx && !open; i++) open = hole[i] || hole[(ny - 1) * nx + i];
    for (let j = 0; j < ny && !open; j++) open = hole[j * nx] || hole[j * nx + nx - 1];
    if (open) for (let k = 0; k < out.length; k++) if (hole[k]) out[k] = 0;
  }
  return out;
}

export function sample(a, nx, ny, x, y) {
  x = Math.min(nx - 1.001, Math.max(0, x));
  y = Math.min(ny - 1.001, Math.max(0, y));
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = j * nx + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + nx] * (1 - u) + a[k + nx + 1] * u) * v;
}
