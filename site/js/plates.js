// Lays parts out on printer beds, one filament to a toolhead, and shares them between
// two printers so that both are done at about the same time.

const EDGE = 6, CELL = 2, APART = 3, TOWER = 52;      // mm, mm, cells, mm

export const PRINTERS = {
  u1: { name: 'Snapmaker U1', short: 'U1', bed: [270, 270], tall: 270, tools: 4 },
  mk4: { name: 'Prusa MK4', short: 'MK4', bed: [250, 210], tall: 220, tools: 1 },
  both: { name: 'Snapmaker U1 and Prusa MK4 together', uses: ['u1', 'mk4'] },
  other: { name: 'Another printer', bed: [220, 220], tall: 240, tools: 1 },
};

// The 2 mm squares that a part covers, seen from above. `points` are all its corners in a row.
export function footprint({ min, max }, points, step, faces) {
  const w = Math.max(1, Math.ceil((max[0] - min[0]) / CELL)), d = Math.max(1, Math.ceil((max[1] - min[1]) / CELL)), cells = new Uint8Array(w * d);
  for (let f = 0; f < faces.length; f += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [points[faces[f + k] * step], points[faces[f + k] * step + 1]]);
    const n = Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - a[0], c[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])) / (0.7 * CELL)) || 1;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const at = (k) => a[k] + ((b[k] - a[k]) * i + (c[k] - a[k]) * j) / n;
      cells[Math.min(d - 1, Math.floor((at(1) - min[1]) / CELL)) * w + Math.min(w - 1, Math.floor((at(0) - min[0]) / CELL))] = 1;
    }
  }
  return { w, d, cells };
}

const block = ({ min, max }) => { const [w, d] = [0, 1].map((k) => Math.max(1, Math.ceil((max[k] - min[k]) / CELL))); return { w, d, cells: new Uint8Array(w * d).fill(1) }; };
const quarter = ({ w, d, cells }) => ({ w: d, d: w, cells: Uint8Array.from(cells, (_, k) => cells[(d - 1 - (k % d)) * w + Math.floor(k / d)]) });

// An empty bed. put() finds the place closest to the front for a part, turned if that helps.
function emptyBed([wide, deep], tower) {
  const W = Math.floor((wide - 2 * EDGE) / CELL), D = Math.floor((deep - 2 * EDGE) / CELL), taken = new Uint8Array(W * D);
  const fill = (x0, y0, x1, y1) => { for (let y = Math.max(0, y0); y < Math.min(D, y1); y++) taken.fill(1, y * W + Math.max(0, x0), y * W + Math.max(Math.max(0, x0), Math.min(W, x1))); };
  if (tower) fill(W - TOWER / CELL, D - TOWER / CELL, W, D);
  return (foot) => {
    let best = null, way = foot;
    for (let turn = 0; turn < 4; turn++, way = quarter(way)) {
      // A few spots spread over the part come first, because those hit something soonest.
      const all = [], { w, d, cells } = way;
      cells.forEach((v, k) => { if (v) all.push(Math.floor(k / w) * W + (k % w)); });
      const few = all.filter((_, i) => i % 37 === 0), free = (at) => { for (const s of few) if (taken[at + s]) return false; for (const s of all) if (taken[at + s]) return false; return true; };
      search: for (let y = 0; y + d <= D && (!best || y + d < best.top); y++) for (let x = 0; x + w <= W; x++) if (free(y * W + x)) { best = { x, y, turn, top: y + d, w, all }; break search; }
    }
    if (!best) return null;
    for (const s of best.all) {
      const x = best.x + (s % W), y = best.y + Math.floor(s / W);
      for (let dy = -APART; dy <= APART; dy++) { const wide = Math.floor(Math.sqrt(APART * APART - dy * dy)); fill(x - wide, y + dy, x + wide + 1, y + dy + 1); }
    }
    return { x: EDGE + best.x * CELL, y: EDGE + best.y * CELL, turn: best.turn };
  };
}

const TURNS = [([x, y]) => [x, y], ([x, y]) => [-y, x], ([x, y]) => [-x, -y], ([x, y]) => [y, -x]];

const fits = (item, { bed, tall }) => item.box.max[2] - item.box.min[2] <= tall && !!emptyBed(bed, false)(item.foot);
const high = (item) => item.box.max[2] - item.box.min[2];
const rollsOf = (items) => [...new Set(items.map((i) => i.roll))];
const big = (a, b) => b.size - a.size;

// Fills one plate after another in the order given.
function fill(order, { bed, tools }) {
  const plates = [];
  for (let left = order; left.length;) {
    const tower = tools > 1 && rollsOf(left).length > 1, put = emptyBed(bed, tower), on = new Set(), placed = [], waiting = [];
    for (const item of left) {
      const at = (on.has(item.roll) || on.size < tools) && put(item.foot);
      if (at) { on.add(item.roll); placed.push({ ...item, ...at }); } else waiting.push(item);
    }
    plates.push({ placed, tower });
    left = waiting;
  }
  return plates;
}

// Every way to sort the rolls into `n` plates of at most `tools` rolls.
function* groupings(rolls, n, tools, groups = []) {
  if (!rolls.length) { if (groups.length === n) yield groups; return; }
  const [roll, ...rest] = rolls;
  for (let k = 0; k < groups.length; k++) if (groups[k].length < tools) yield* groupings(rest, n, tools, groups.map((g, i) => (i === k ? [...g, roll] : g)));
  if (groups.length < n) yield* groupings(rest, n, tools, [...groups, [roll]]);
}

// How high the printer has to switch colors, in mm of height added up. The tallest color is free.
export function switching(items) {
  const tops = new Map();
  for (const i of items) tops.set(i.roll, Math.max(tops.get(i.roll) || 0, high(i)));
  return [...tops.values()].reduce((n, h) => n + h, 0) - Math.max(0, ...tops.values());
}

function oneToolhead(items, printer) {
  return rollsOf(items).flatMap((roll) => {
    const mine = items.filter((i) => i.roll === roll), ways = [[...mine].sort((a, b) => !!a.late - !!b.late || big(a, b)), [...mine].sort(big)].map((order) => fill(order, printer));
    return ways[1].length < ways[0].length ? ways[1] : ways[0];
  });
}

// As few plates as possible. If it takes two and no other printer helps, the first one gets the
// whole front with the stand. That takes longer than sharing by color, but the sculpture can be
// shown after one plate, and the back can wait.
function severalToolheads(items, printer) {
  const plates = byColor(items, printer), sides = [false, true].map((late) => items.filter((i) => !!i.late === late).sort(big));
  if (!printer.alone || plates.length < 2 || sides.some((side) => !side.length || rollsOf(side).length > printer.tools)) return plates;
  const two = sides.flatMap((side) => fill(side, printer));
  return two.length === 2 ? two : plates;
}

// A color stays on one plate where that works, because every switch between two colors on a
// layer takes the printer about nine seconds.
function byColor(items, printer) {
  const rolls = rollsOf(items), size = (list) => list.reduce((n, i) => n + i.size, 0), [W, D] = printer.bed.map((v) => (v - 2 * EDGE) / CELL), of = new Map(rolls.map((r) => [r, items.filter((i) => i.roll === r).sort(big)]));
  const greedy = fill([...items].sort((a, b) => !!a.late - !!b.late || rolls.indexOf(a.roll) - rolls.indexOf(b.roll) || big(a, b)), printer);
  for (let n = 1; n <= greedy.length && rolls.length < 9; n++) {
    const ways = [...groupings(rolls, n, printer.tools)].map((groups) => groups.map((g) => g.flatMap((r) => of.get(r)).sort(big)))
      .filter((groups) => groups.every((g) => size(g) < 0.8 * W * D)).sort((a, b) => a.reduce((t, g) => t + switching(g), 0) - b.reduce((t, g) => t + switching(g), 0) || Math.max(...a.map(size)) - Math.max(...b.map(size)));
    for (const groups of ways.slice(0, 24)) {
      const plates = groups.map((g) => fill(g, printer));
      if (plates.every((p) => p.length === 1)) return plates.flat();
    }
  }
  return greedy;
}

// items: [{ roll, box: { min, max }, foot, late, ... }], where roll is the filament and `late`
// parts can wait for a later plate. Returns [{ rolls, heads, items: [{ ...item, at, turn }] }],
// with the roll that is in each toolhead in `heads`, and `tooBig` for parts that don't fit the bed at all.
export function layPlates(items, printer) {
  const { bed, tools = 1 } = printer, work = new Map(), good = [], tooBig = [];
  for (const item of items) {
    const ready = { ...item, foot: item.foot || block(item.box) };
    ready.size = ready.foot.cells.reduce((n, v) => n + v, 0);
    (fits(ready, printer) ? good : tooBig).push(ready);
    work.set(item.roll, (work.get(item.roll) || 0) + ready.size);
  }
  const rolls = [...work.keys()].sort((a, b) => work.get(b) - work.get(a)), sorted = rolls.flatMap((r) => good.filter((i) => i.roll === r));
  const plates = (tools > 1 ? severalToolheads : oneToolhead)(sorted, { ...printer, tools }).map(({ placed, tower }) => {
    // In the middle of the bed when there is no tower to keep clear of.
    const sides = placed.map((p) => { const ends = [p.box.min, p.box.max].map(TURNS[p.turn]); return { from: [0, 1].map((k) => Math.min(ends[0][k], ends[1][k])), long: [0, 1].map((k) => Math.abs(ends[0][k] - ends[1][k])) }; });
    const off = [0, 1].map((k) => (tower ? 0 : (bed[k] - Math.min(...placed.map((p) => (k ? p.y : p.x))) - Math.max(...placed.map((p, i) => (k ? p.y : p.x) + sides[i].long[k]))) / 2));
    return { items: placed.map(({ x, y, ...p }, i) => ({ ...p, at: [x + off[0] - sides[i].from[0], y + off[1] - sides[i].from[1]] })) };
  });
  // The longest plate comes first, so that one can print overnight.
  if (tools > 1) plates.sort((a, b) => estimate(b.items).minutes - estimate(a.items).minutes);
  // The first rolls go in at the start, also the ones for a later plate. A roll stays in its
  // toolhead for as long as it is needed.
  const turns = [...new Set(plates.flatMap((p) => rollsOf(p.items)))];
  let heads = Array.from({ length: tools }, (_, k) => turns[k] || null);
  plates.forEach((plate, n) => {
    const need = rollsOf(plate.items).sort((a, b) => rolls.indexOf(a) - rolls.indexOf(b)), later = new Set(plates.slice(n).flatMap((p) => rollsOf(p.items)));
    for (const roll of need.filter((r) => !heads.includes(r))) {
      const free = [heads.findIndex((r) => !later.has(r)), heads.findIndex((r) => !need.includes(r))].find((k) => k >= 0);
      heads = heads.map((r, k) => (k === free ? roll : r));
    }
    Object.assign(plate, { rolls: need, roll: need[0], heads });
  });
  return { plates, tooBig };
}

// Rough minutes, from what print-set.js measures: for every 1000 mm2 of upright surface, 1000 mm2
// seen from above, 1000 mm3 inside, 1 mm of height, and 100 mm of walls that close around
// something. The last one is what makes a fine pattern slow. Fitted to 151 plates sliced in
// PrusaSlicer with the settings that go into the files: most are within 5 percent, a few 18 off.
const MINUTES = { u1: [2.31, 1.17, 0.102, 0.04, 5.66], mk4: [2.35, 1.45, 0.086, 0.17, 6.51] };
const PLAIN = 1.25;                               // without those settings in the file it takes longer
const BRIMS = 1.05;                               // the brims came later, and ten plates took 5 percent longer with them
const LAYER = 0.2, SWITCH = 0.15, SWAP = 10, VISIT = 20;      // mm, minutes for another color, minutes for another plate, minutes that are worth one plate less
export function estimate(items, printer) {
  const sum = (key, per) => items.reduce((n, i) => n + i[key], 0) / per, walls = sum('walls', 1000), flats = sum('flats', 1000), inside = sum('volume', 1000);
  const own = [walls, flats, inside, Math.max(...items.map(high)), sum('loops', 100)].reduce((n, v, k) => n + v * (MINUTES[printer] || MINUTES.mk4)[k], 0) * (MINUTES[printer] ? 1 : PLAIN);
  return { minutes: BRIMS * (own + (switching(items) / LAYER) * SWITCH), grams: 0.73 * walls + 0.83 * flats + 0.123 * inside };
}

// The whole print: every plate with its printer, how long it takes and when it can start.
// With two printers the colors are shared so that the last plate is done as soon as possible.
export function planFor(items, id) {
  const uses = PRINTERS[id].uses || [id], rolls = rollsOf(items), none = { plates: [], tooBig: [] };
  const timed = ({ plates, tooBig }, printer) => {
    let clock = 0;
    for (const plate of plates) {
      Object.assign(plate, { printer, start: clock, ...estimate(plate.items, printer) });
      clock += plate.minutes + SWAP;
    }
    return { plates, tooBig, done: plates.length ? clock - SWAP : 0 };
  };
  const made = (parts, alone = false) => {
    const each = parts.map((mine, k) => (mine.length ? timed(layPlates(mine, { ...PRINTERS[uses[k]], alone }), uses[k]) : { ...none, done: 0 })), plates = each.flatMap((e) => e.plates);
    return { plates, tooBig: each.flatMap((e) => e.tooBig), done: Math.max(...each.map((e) => e.done)) };
  };
  if (uses.length < 2) return made([items], true);

  // Every way to share the colors. A quick sum says how soon each could be done at best, and the
  // promising ones are laid out for real.
  const own = new Map(rolls.map((r) => [r, items.filter((i) => i.roll === r)])), many = [...rolls].sort((a, b) => own.get(b).length - own.get(a).length).slice(0, 8), ways = [];
  for (let bits = 0; bits < 2 ** many.length; bits++) {
    const second = new Set(many.filter((_, k) => bits & (1 << k))), parts = [false, true].map((k) => rolls.filter((r) => second.has(r) === k).flatMap((r) => own.get(r)));
    const quick = Math.max(...parts.map((mine, k) => (mine.length ? estimate(mine, uses[k]).minutes - (switching(mine) / LAYER) * SWITCH + (Math.ceil(rollsOf(mine).length / PRINTERS[uses[k]].tools) - 1) * SWAP : 0)));
    ways.push({ parts, quick });
  }
  const score = (plan) => plan.done + VISIT * plan.plates.length + 1e6 * plan.tooBig.length;
  let best = null;
  for (const { parts, quick } of ways.sort((a, b) => a.quick - b.quick).slice(0, 14)) {
    if (best && quick + VISIT * parts.filter((p) => p.length).length >= score(best)) break;
    const plan = made(parts);
    if (!best || score(plan) < score(best)) best = plan;
  }
  return best;
}

// The plate, base and pins (`stand`) can have any color. In one that is loaded anyway, a printer
// with several toolheads may need one plate less, or nobody has to change a roll halfway.
export const frontFirst = (plates) => plates.length === 2 && plates[0].items.every((i) => !i.late) && plates[1].items.every((i) => i.late);
const swaps = ({ plates }) => plates.reduce((n, p, k) => n + (k ? p.heads.filter((roll, h) => roll && roll !== plates[k - 1].heads[h]).length : 0), 0);
export function betterStand(items, id, now) {
  const rolls = rollsOf(items.filter((i) => !i.stand)), stand = rollsOf(items.filter((i) => i.stand)), { tools = 1 } = PRINTERS[id];
  if (tools < 2 || stand.some((roll) => rolls.includes(roll)) || rollsOf(items).length <= tools || now.tooBig.length) return null;
  const ways = rolls.map((roll) => ({ roll, plan: planFor(items.map((i) => (i.stand ? { ...i, roll } : i)), id) })), better = (a, b) => a.plates.length - b.plates.length || swaps(a) - swaps(b) || a.done - b.done;
  const { roll, plan } = ways.sort((a, b) => better(a.plan, b.plan))[0];
  return plan.plates.length < now.plates.length || swaps(plan) < swaps(now) ? { roll, plates: plan.plates.length, fewer: plan.plates.length < now.plates.length, swaps: swaps(plan), front: frontFirst(plan.plates) } : null;
}

export function clock(minutes) {
  const near = Math.max(5, Math.round(minutes / 5) * 5), h = Math.floor(near / 60), m = near % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}
