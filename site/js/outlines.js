// The blobs as flat shapes in millimeters, for Fusion or any drawing program. Each
// blob has a layer for its outline and one for every depth its lace steps down to.

// Closed lines through a grid where it crosses `level`, higher values on their left.
const STEPS = { 1: ['ba'], 2: ['cb'], 3: ['ca'], 4: ['dc'], 5: ['ba', 'dc'], 6: ['db'], 7: ['da'], 8: ['ad'], 9: ['bd'], 10: ['cb', 'ad'], 11: ['cd'], 12: ['ac'], 13: ['bc'], 14: ['ab'] };  // a left, b bottom, c right, d top
export function rings({ nx, ny, spacing: s, x0, y0 }, field, level) {
  const to = new Map(), on = (k) => (field[k] > level ? 1 : 0), found = [];
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const k = j * nx + i, kind = on(k) | (on(k + 1) << 1) | (on(k + nx + 1) << 2) | (on(k + nx) << 3);
    const side = { a: 2 * k + 1, b: 2 * k, c: 2 * (k + 1) + 1, d: 2 * (k + nx) };
    for (const [from, end] of STEPS[kind] || []) to.set(side[from], side[end]);
  }
  const point = (id) => {
    const k = id >> 1, q = id & 1 ? k + nx : k + 1, t = (level - field[k]) / (field[q] - field[k]), i = k % nx, j = (k - i) / nx;
    return [x0 + (i + (id & 1 ? 0 : t)) * s, y0 + (j + (id & 1 ? t : 0)) * s];
  };
  for (const start of to.keys()) {
    const ring = [];
    for (let id = start; to.has(id);) { ring.push(point(id)); const next = to.get(id); to.delete(id); id = next; }
    if (ring.length > 3) found.push(ring);
  }
  return found.map((ring) => fewer(ring)).filter((ring) => ring.length > 2 && Math.abs(areaOf(ring)) > 1);
}
const areaOf = (ring) => ring.reduce((sum, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return sum + x * v - u * y; }, 0) / 2;

// The same ring with only the points it needs, never more than `off` mm away.
// Long lists of points make drawing programs slow.
function fewer(ring, off = 0.05) {
  const far = ring.reduce((best, p, i) => (Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]) > Math.hypot(ring[best][0] - ring[0][0], ring[best][1] - ring[0][1]) ? i : best), 0), keep = new Set([0, far]), closed = [...ring, ring[0]], jobs = [[0, far], [far, ring.length]];
  while (jobs.length) {
    const [a, b] = jobs.pop(), [ax, ay] = closed[a], dx = closed[b][0] - ax, dy = closed[b][1] - ay, long = Math.hypot(dx, dy) || 1;
    let worst = off, at = -1;
    for (let i = a + 1; i < b; i++) { const away = Math.abs((closed[i][0] - ax) * dy - (closed[i][1] - ay) * dx) / long; if (away > worst) { worst = away; at = i; } }
    if (at > 0) { keep.add(at); jobs.push([a, at], [at, b]); }
  }
  return ring.filter((_, i) => keep.has(i));
}

const deep = (mm) => `${mm.toFixed(1).replace('.', '-')}MM`;      // old DXF files allow no dots in a layer's name

// [{ name, color, rings }] for every blob: its outline first, then its lace from the top down.
export function flatLayers({ parts, areas, frame }) {
  return parts.filter((p) => p.color >= 0 && p.side !== 'back').flatMap((p) => {
    const id = `P${p.id}`, one = areas[p.blob], out = [{ name: `${id}_OUTLINE`, color: p.color, rings: rings(frame, one.edge, 0) }];
    one.carved?.rooms.forEach(({ into, cuts, space }, i) => {
      for (const { reach, depth } of cuts) out.push({ name: `${id}_LACE${i + 1}_${deep(depth)}`, color: p.color, rings: rings(frame, into, -reach) });
      out.push({ name: `${id}_ROOM${i + 1}`, color: p.color, rings: rings(frame, space, 0) });
    });
    // A pattern that repeats has a layer halfway down to each of its steps.
    if (one.carved?.pattern) { const { open, depth: most, steps } = one.carved.pattern; steps.slice(1).forEach((h, i) => out.push({ name: `${id}_PATTERN_${deep((1 - h) * most)}`, color: p.color, rings: rings(frame, open, 1 - (h + steps[i]) / 2) })); }
    return out.filter((layer) => layer.rings.length);
  });
}

export function toSVG(layers, hexOf) {
  const all = layers.flatMap((l) => l.rings.flat()), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const left = Math.min(...xs), top = Math.max(...ys), wide = Math.max(...xs) - left, tall = top - Math.min(...ys), n = (v) => v.toFixed(3);
  const path = (l) => l.rings.map((ring) => `M${ring.map(([x, y]) => `${n(x - left)} ${n(top - y)}`).join('L')}Z`).join('');
  const groups = layers.map((l) => `<g id="${l.name}"><path ${l.name.endsWith('OUTLINE') ? `fill="${hexOf(l)}"` : 'fill="none" stroke="#000000" stroke-width="0.15"'} fill-rule="evenodd" d="${path(l)}"/></g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(wide)}mm" height="${n(tall)}mm" viewBox="0 0 ${n(wide)} ${n(tall)}">\n${groups.join('\n')}\n</svg>\n`;
}

// The oldest DXF there is (R12), which every program still opens. All lines are closed.
export function toDXF(layers) {
  const names = layers.map((l) => l.name), out = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES'];
  out.push('0', 'TABLE', '2', 'LTYPE', '70', '1', '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0', '0', 'ENDTAB');
  out.push('0', 'TABLE', '2', 'LAYER', '70', String(names.length + 1), '0', 'LAYER', '2', '0', '70', '0', '62', '7', '6', 'CONTINUOUS');
  names.forEach((name) => out.push('0', 'LAYER', '2', name, '70', '0', '62', String(name.endsWith('OUTLINE') ? 7 : /ROOM/.test(name) ? 8 : 1 + (+(/LACE(\d)/.exec(name)?.[1] ?? 2) % 6)), '6', 'CONTINUOUS'));
  out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
  for (const { name, rings: all } of layers) for (const ring of all) {
    out.push('0', 'POLYLINE', '8', name, '66', '1', '70', '1', '10', '0', '20', '0', '30', '0');
    for (const [x, y] of ring) out.push('0', 'VERTEX', '8', name, '10', x.toFixed(4), '20', y.toFixed(4), '30', '0');
    out.push('0', 'SEQEND', '8', name);
  }
  return `${[...out, '0', 'ENDSEC', '0', 'EOF'].join('\r\n')}\r\n`;
}
