// What someone has found out about the surface: slides with the sensor, photos
// of a crayon rubbing, and lace painted by hand. Every mark keeps its place in
// the photo, so blobs can change around it and nothing has to be done twice.

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

// Marks are saved from 0 to 1 across the whole photo. Shaping needs them inside the crop.
export function inCrop(marks, { left, top, right, bottom }) {
  const u = (x) => (x - left) / (right - left), v = (y) => (y - top) / (bottom - top), point = ([x, y]) => [u(x), v(y)];
  return marks.map((m) => {
    if (m.kind === 'paint') return { ...m, r: m.r / (right - left), points: m.points.map(point) };
    return { ...m, from: point(m.from), to: point(m.to), ...(m.at ? { at: point(m.at) } : {}) };
  });
}

// From the picture (0 to 1, down) to millimeters on the frame (up), and back.
const place = ({ width, tall }, [u, v]) => [u * width, (1 - v) * tall];
const unplace = ({ width, tall }, x, y) => [x / width, 1 - y / tall];

// Which blob a slide or rubbing lies on, or -1 when it's on none of them.
export function owner(frame, areas, mark) {
  const { nx, ny, spacing: s, x0, y0 } = frame, count = areas.map(() => 0), [a, b] = [place(frame, mark.from), place(frame, mark.to)], steps = 24;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, [px, py] = mark.at ? place(frame, mark.at) : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], x = Math.round((px - x0) / s), y = Math.round((py - y0) / s);
    if (x < 0 || y < 0 || x >= nx || y >= ny) continue;
    const hit = areas.findIndex((area) => area.mask[y * nx + x]);
    if (hit >= 0) count[hit]++;
  }
  const best = count.indexOf(Math.max(...count));
  return count[best] > steps / 4 ? best : -1;
}

// How low the art is at every point of one blob, from 0 on a bump to 1 in a dip,
// or null when nobody has looked yet and the whole blob gets lace.
export function dipsFor(frame, area, mine, strokes) {
  const { nx, ny, spacing: s, x0, y0, width } = frame, { mask } = area, slides = mine.filter((m) => m.kind === 'slide'), rub = mine.findLast((m) => m.kind === 'rubbing');
  const paint = strokes.filter((p) => touches(frame, mask, p));
  if (!slides.length && !rub && !paint.length) return null;
  // Painting lace on an untouched blob starts from a smooth one.
  const out = new Float32Array(mask.length).fill(paint[0]?.deep ? 0 : 1), e2 = (0.03 * width) ** 2;
  const lines = slides.map(({ from, to, dips }) => { const a = place(frame, from), b = place(frame, to), d = [b[0] - a[0], b[1] - a[1]]; return { a, d, long: d[0] ** 2 + d[1] ** 2 || 1, dips }; });
  if (lines.length || rub) {
    for (let k = 0; k < mask.length; k++) {
      if (!mask[k]) continue;
      const x = x0 + (k % nx) * s, y = y0 + Math.floor(k / nx) * s;
      if (!lines.length) { out[k] = rubbed(rub, unplace(frame, x, y)); continue; }
      let sum = 0, all = 0;
      for (const { a, d, long, dips } of lines) {
        // Halfway between two slides both count. Right on one, only that one does.
        const t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / long, 0, 1), off = (x - a[0] - t * d[0]) ** 2 + (y - a[1] - t * d[1]) ** 2, w = 1 / (off + e2) ** 2;
        const at = t * (dips.length - 1), i = Math.floor(at), v = dips[i] + ((dips[i + 1] ?? dips[i]) - dips[i]) * (at - i);
        sum += w * v;
        all += w;
      }
      out[k] = sum / all / 100;
    }
  }
  for (const p of paint) stamp(frame, p, (k, much) => { out[k] += ((p.deep ? 1 : 0) - out[k]) * much; });
  return out;
}

function rubbed({ from, to, size, dips }, [u, v]) {
  const x = clamp(((u - from[0]) / (to[0] - from[0])) * size - 0.5, 0, size - 1.001), y = clamp(((v - from[1]) / (to[1] - from[1])) * size - 0.5, 0, size - 1.001);
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, k = j * size + i;
  return ((dips[k] * (1 - a) + dips[k + 1] * a) * (1 - b) + (dips[k + size] * (1 - a) + dips[k + size + 1] * a) * b) / 100;
}

// Runs over every grid point a brush stroke covers, softer near its edge.
function stamp(frame, { points, r }, each) {
  const { nx, ny, spacing: s, x0, y0, width } = frame, wide = r * width, path = points.map((p) => place(frame, p)), much = new Map();
  path.forEach((b, i) => {
    const a = path[i ? i - 1 : 0], d = [b[0] - a[0], b[1] - a[1]], long = d[0] ** 2 + d[1] ** 2 || 1;
    const span = (n, o, k) => [Math.max(0, Math.floor((Math.min(a[k], b[k]) - wide - o) / s)), Math.min(n - 1, Math.ceil((Math.max(a[k], b[k]) + wide - o) / s))];
    const [i0, i1] = span(nx, x0, 0), [j0, j1] = span(ny, y0, 1);
    for (let j = j0; j <= j1; j++) {
      for (let q = i0; q <= i1; q++) {
        const x = x0 + q * s, y = y0 + j * s, t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / long, 0, 1), off = Math.hypot(x - a[0] - t * d[0], y - a[1] - t * d[1]);
        if (off < wide) { const k = j * nx + q; much.set(k, Math.max(much.get(k) || 0, Math.min(1, (3 * (wide - off)) / wide))); }
      }
    }
  });
  much.forEach((v, k) => each(k, v));
}
function touches({ nx, ny, spacing: s, x0, y0, ...frame }, mask, { points }) {
  return points.some((p) => { const [x, y] = place(frame, p), i = Math.round((x - x0) / s), j = Math.round((y - y0) / s); return i >= 0 && j >= 0 && i < nx && j < ny && mask[j * nx + i]; });
}

// Where to slide on a blob: the longest way through its middle first, then rows
// on both sides of it. Points are from 0 to 1 inside the crop.
export function rowsFor(frame, area, middle) {
  const { nx, ny, spacing: s, x0, y0 } = frame, inset = 1.5;
  const inside = (x, y) => { const i = Math.round((x - x0) / s), j = Math.round((y - y0) / s); return i >= 0 && j >= 0 && i < nx && j < ny && area.edge[j * nx + i] > inset; };
  // The longest stretch inside the blob along a line, starting from its left or top end.
  const chord = (cx, cy, dx, dy) => {
    let best = null, from = null;
    for (let t = -frame.width * 1.2; t <= frame.width * 1.2; t += s) {
      const on = inside(cx + t * dx, cy + t * dy);
      if (on && from === null) from = t;
      if (!on && from !== null) { if (!best || t - from > best[1] - best[0]) best = [from, t - s]; from = null; }
    }
    return best && { long: best[1] - best[0], from: [cx + best[0] * dx, cy + best[0] * dy], to: [cx + best[1] * dx, cy + best[1] * dy] };
  };
  const h = Math.SQRT1_2, ways = [[1, 0, 1.35], [0, -1, 1], [h, -h, 1], [h, h, 1]].map(([dx, dy, like]) => ({ dx, dy, like, line: chord(middle.x, middle.y, dx, dy) })).filter((w) => w.line);
  if (!ways.length) return [];
  const { dx, dy, line } = ways.reduce((a, b) => (b.like * b.line.long > a.like * a.line.long ? b : a));
  const rows = [line], step = Math.max(0.05 * frame.width, 0.55 * middle.room);
  for (const n of [1, -1, 2, -2]) {
    const next = chord(middle.x - n * step * dy, middle.y + n * step * dx, dx, dy);
    if (next && next.long > 0.35 * line.long) rows.push(next);
  }
  return rows.map((r) => ({ from: unplace(frame, ...r.from), to: unplace(frame, ...r.to) }));
}
