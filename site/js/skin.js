// Wraps a closed skin around a shape with a flat bottom, upright walls and a
// top that follows a height at every grid point.

// edge: mm inside the outline (positive) or outside, for each grid point
// height: the top at each point.  rim: the top right at the outline.
// carve(along, z, x): mm to sink the wall, `along` running from 0 to 1 around it
// base: the bottom at each point, when it isn't flat
export function skin({ nx, ny, spacing: s, x0, y0 }, edge, height, rim, carve, base = null) {
  const position = [], triangle = [], top = new Int32Array(nx * ny).fill(-1), low = new Int32Array(nx * ny).fill(-1);
  const add = (x, y, z) => position.push(x, y, z) / 3 - 1;
  // The outer ring of the grid is never inside, or the skin would have a hole there.
  const deep = edge.map((e, k) => { const i = k % nx, d = i && i < nx - 1 && k >= nx && k < edge.length - nx ? e : Math.min(e, -0.03 * s); return Math.abs(d) < 0.03 * s ? (d < 0 ? -0.03 * s : 0.03 * s) : d; });
  const node = (k) => {
    if (top[k] < 0) {
      const x = x0 + (k % nx) * s, y = y0 + Math.floor(k / nx) * s;
      top[k] = add(x, y, height[k]);
      low[k] = add(x, y, base ? base[k] : 0);
    }
    return { top: top[k], low: low[k], k };
  };
  // Where the outline crosses from one grid point to its neighbor.
  const crossings = new Map();
  const cross = (a, b) => {
    const [p, q] = a < b ? [a, b] : [b, a], key = 2 * p + (q - p === 1 ? 0 : 1);
    if (!crossings.has(key)) {
      const t = deep[p] / (deep[p] - deep[q]), z = rim[p] + (rim[q] - rim[p]) * t;
      const x = x0 + ((p % nx) + (q - p === 1 ? t : 0)) * s, y = y0 + (Math.floor(p / nx) + (q - p === 1 ? 0 : t)) * s;
      crossings.set(key, { top: add(x, y, z), low: add(x, y, base ? Math.min(z - 0.02, base[p] + (base[q] - base[p]) * t) : 0), x, y, z, next: null });
    }
    return crossings.get(key);
  };
  const face = (points) => {
    // Four grid points in a square: split along the flatter diagonal.
    if (points.length === 4 && points.every((p) => p.k !== undefined) && Math.abs(height[points[0].k] - height[points[2].k]) > Math.abs(height[points[1].k] - height[points[3].k])) points = [...points.slice(1), points[0]];
    for (let i = 1; i + 1 < points.length; i++) {
      triangle.push(points[0].top, points[i].top, points[i + 1].top, points[0].low, points[i + 1].low, points[i].low);
    }
  };
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i, corner = [k, k + 1, k + nx + 1, k + nx], inside = corner.map((c) => deep[c] > 0), count = inside.filter(Boolean).length;
      if (!count) continue;
      if (count === 2 && inside[0] === inside[2]) {
        for (let c = 0; c < 4; c++) {
          if (!inside[c]) continue;
          const enter = cross(corner[(c + 3) % 4], corner[c]), leave = cross(corner[c], corner[(c + 1) % 4]);
          face([enter, node(corner[c]), leave]);
          leave.next = enter;
        }
        continue;
      }
      const points = [];
      let leave = null, enter = null;
      for (let c = 0; c < 4; c++) {
        const to = (c + 1) % 4;
        if (inside[c]) points.push(node(corner[c]));
        if (inside[c] !== inside[to]) {
          const p = cross(corner[c], corner[to]);
          points.push(p);
          if (inside[c]) leave = p; else enter = p;
        }
      }
      face(points);
      if (leave) leave.next = enter;
    }
  }
  walls(crossings, add, triangle, s, carve);
  return { position: Float32Array.from(position), triangle: Uint32Array.from(triangle) };
}

function walls(crossings, add, triangle, s, carve) {
  const done = new Set();
  for (const first of crossings.values()) {
    if (done.has(first)) continue;
    const ring = [];
    for (let p = first; p && !done.has(p); p = p.next) { done.add(p); ring.push(p); }
    const n = ring.length, along = [0];
    for (let i = 0; i < n; i++) along.push(along[i] + Math.hypot(ring[(i + 1) % n].x - ring[i].x, ring[(i + 1) % n].y - ring[i].y));
    const rows = carve ? Math.max(1, Math.round(Math.max(...ring.map((p) => p.z)) / (1.2 * s))) : 1, sunk = [];
    const columns = ring.map((p, i) => {
      const column = [p.low], depths = [0];
      if (rows > 1) {
        // The outline runs counterclockwise, so its left is the inside.
        const a = ring[(i + n - 3) % n], b = ring[(i + 3) % n], long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const inX = -(b.y - a.y) / long, inY = (b.x - a.x) / long;
        for (let r = 1; r < rows; r++) {
          const z = (p.z * r) / rows, d = carve(along[i] / along[n], z, p, along[n]);
          column.push(add(p.x + inX * d, p.y + inY * d, z));
          depths.push(d);
        }
      }
      column.push(p.top);
      sunk.push([...depths, 0]);
      return column;
    });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = columns[i], b = columns[j], p = sunk[i], q = sunk[j];
      for (let r = 0; r < rows; r++) {
        // Split along the flatter diagonal here too.
        if (Math.abs(p[r] - q[r + 1]) <= Math.abs(q[r] - p[r + 1])) triangle.push(a[r], b[r], b[r + 1], a[r], b[r + 1], a[r + 1]);
        else triangle.push(a[r], b[r], a[r + 1], b[r], b[r + 1], a[r + 1]);
      }
    }
  }
}
