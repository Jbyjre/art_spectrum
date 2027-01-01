// Sorts parts by filament and lays them out on printer beds.

const GAP = 6, EDGE = 6;

export const PRINTERS = {
  u1: { name: 'Snapmaker U1', bed: [270, 270], tall: 270 },
  mk4: { name: 'Prusa MK4', bed: [250, 210], tall: 220 },
  other: { name: 'Another printer', bed: [220, 220], tall: 240 },
};

function beside(row, item) {
  const column = { x: row.x, y: row.y, w: item.w, end: row.y + row.d };
  row.columns.push(column);
  row.x += item.w + GAP;
  return column;
}

// items: [{ roll, box: { min, max }, ... }], where roll names the filament.
// Returns [{ roll, items: [{ ...item, at, turned }] }], and `tooBig` for parts
// that don't fit the bed at all.
export function layPlates(items, { bed, tall }) {
  const [wide, deep] = bed.map((v) => v - 2 * EDGE), plates = [], tooBig = [], rolls = [...new Set(items.map((i) => i.roll))];
  for (const roll of rolls) {
    const mine = items.filter((i) => i.roll === roll).map((item) => {
      const [w, d, h] = item.box.max.map((v, k) => v - item.box.min[k]);
      const turned = d > w ? w <= deep && d <= wide : !(w <= wide && d <= deep) && d <= wide && w <= deep;
      return { ...item, turned, w: turned ? d : w, d: turned ? w : d, h };
    }).sort((a, b) => b.d - a.d);
    let left = [];
    for (const item of mine) (item.w <= wide && item.d <= deep && item.h <= tall ? left : tooBig).push(item);
    while (left.length) {
      // Rows from the front to the back, deepest parts first. Small parts stack up
      // in columns beside the big ones.
      const rows = [], placed = [], waiting = [];
      let used = 0;
      for (const upright of left) {
        // Beside the others if there's room, turned a quarter if that helps.
        const ways = [upright, { ...upright, w: upright.d, d: upright.w, turned: !upright.turned }].filter((i) => i.w <= wide && i.d <= deep);
        let item = upright, column = null;
        for (const way of ways) {
          column = rows.flatMap((r) => r.columns).find((c) => way.w <= c.w && c.y + way.d <= c.end);
          const row = !column && rows.find((r) => r.x + way.w <= wide && way.d <= r.d);
          if (row) column = beside(row, way);
          if (column) { item = way; break; }
        }
        if (!column) {
          if (used + item.d > deep) { waiting.push(upright); continue; }
          const row = { x: 0, y: used, d: item.d, columns: [] };
          rows.push(row);
          used += item.d + GAP;
          column = beside(row, item);
        }
        placed.push({ ...item, x: column.x, y: column.y });
        column.y += item.d + GAP;
      }
      const offX = EDGE + (wide - Math.max(...placed.map((p) => p.x + p.w))) / 2, offY = EDGE + (deep - Math.max(...placed.map((p) => p.y + p.d))) / 2;
      plates.push({ roll, items: placed.map((p) => {
        const { min, max } = p.box, x = p.x + offX, y = p.y + offY;
        return { ...p, at: p.turned ? [x + max[1], y - min[0]] : [x - min[0], y - min[1]] };
      }) });
      left = waiting;
    }
  }
  return { plates, tooBig };
}

// Rough minutes and grams, fitted to 23 plates sliced in PrusaSlicer for the MK4 at its
// standard 0.2 mm speed setting. Lace takes longer than plain parts. The U1 needs 0.78 of
// that, going by plates sliced for both. A single plate can be 15 percent off.
const MINUTES = { u1: [2.93, 1.2, 0.32, 0.195], mk4: [3.76, 1.54, 0.41, 0.25] };
// Next to the deep lace, going by the same piece sliced with every pattern. Many short
// walls side by side are slow on a flat blob, and hardly matter on a tall hill.
const PACE = { puffy: { layers: 1.4, ripples: 1.1, stars: 1.6, whirlpool: 1.1 }, hills: { ripples: 0.85, stars: 1.05, whirlpool: 0.8, mine: 0.85 } };
export function estimate(items, printer, { shape, pattern } = {}) {
  const [lace, plain, inside, layers] = MINUTES[printer] || MINUTES.mk4, sum = (key, some = () => true) => items.reduce((n, i) => n + (some(i) ? i[key] : 0), 0) / 1000, blob = (i) => i.name.startsWith('part');
  const tall = Math.max(...items.map((i) => i.box.max[2] - i.box.min[2]));
  return { minutes: lace * (PACE[shape]?.[pattern] ?? 1) * sum('area', blob) + plain * sum('area', (i) => !blob(i)) + inside * sum('volume') + layers * tall, grams: 0.857 * sum('area') + 0.235 * sum('volume') };
}

export function clock(minutes) {
  const near = Math.max(5, Math.round(minutes / 5) * 5), h = Math.floor(near / 60), m = near % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}
