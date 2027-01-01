// Works out everything that follows from the saved work: the color map, the
// colors, what the sensor said about them and the roll for each one.

import { lit } from './color.js';
import { colorMap } from './colormap.js';
import { paintOf } from './find.js';
import { inCrop } from './marks.js';
import { closestByColor, closestByReading, guess, pickRolls, shares } from './match.js';
import { nameAll } from './names.js';
import { cut } from './photo.js';
import { laceFrom, median } from './rub.js';
import { moved, NONE, pack, tidy, unpack } from './shapemap.js';
import { BLACK, SPOOLS } from './spools.js';

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const inside = ({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1;
const middle = (rows) => rows[0].map((_, i) => median(rows.map((r) => r[i])));

// The color most of a slide lies on, or -1.
export function colorUnder(map, { from, to }) {
  const count = {};
  for (let i = 0; i <= 20; i++) {
    const x = from[0] + ((to[0] - from[0]) * i) / 20, y = from[1] + ((to[1] - from[1]) * i) / 20;
    if (x < 0 || y < 0 || x > 1 || y > 1) continue;
    const v = map.labels[Math.min(map.height - 1, Math.floor(y * map.height)) * map.width + Math.min(map.width - 1, Math.floor(x * map.width))];
    if (v !== NONE) count[v] = (count[v] || 0) + 1;
  }
  const best = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  return best === undefined || count[best] < 5 ? -1 : +best;
}

// What white paper sends back in each band. Without paper it is worked out from
// the slides, by comparing each one with what its color in the photo should send.
export function whiteFrom(paper, slides, guesses) {
  if (paper.white) return paper.white;
  if (!slides.length) return null;
  return Array.from({ length: 8 }, (_, b) => median(slides.map((s) => s.light[b] / Math.max(0.05, guesses[s.color][b]))));
}
export const levelOf = (light, white, black) => light.map((v, b) => Math.max(0, (v - (black?.[b] ?? 0)) / Math.max(1e-6, white[b] - (black?.[b] ?? 0))));

// Projects from before kept taps on colors instead of a map of the shapes. This
// makes the map they stood for.
export function fromTaps(work, picture) {
  const { left, top, right, bottom } = work.crop, near = (t) => ({ x: (t.x - left) / (right - left), y: (t.y - top) / (bottom - top) });
  const taps = [...work.colors.flatMap((c, color) => (c.taps || []).map((t) => ({ ...near(t), color }))), ...(work.outs || []).map((t) => ({ ...near(t), color: null }))].filter(inside);
  const { map, order } = tidy(colorMap(picture, taps, work.smooth ?? 2));
  return { map: pack(map), colors: order.map((i) => { const { taps: _, ...c } = work.colors[i]; return c; }), outs: undefined, smooth: undefined, found: 'by hand' };
}

export class Derived {
  constructor() { this.seen = {}; }

  // Redo a step only when something it uses has changed.
  step(name, uses, work) {
    const before = this.seen[name];
    if (before && same(before.uses, uses)) return before.value;
    const value = work();
    this.seen[name] = { uses, value };
    return value;
  }

  from(work, rolls, image) {
    const all = [...SPOOLS, ...rolls.mine], has = all.filter((r) => !rolls.off.includes(r.id)), usable = has.length ? has : all;
    const every = [...all, BLACK], findRoll = (id) => every.find((r) => r.id === id);
    const out = { all, usable, every, baseRoll: findRoll(work.baseRoll) || BLACK, picture: null, map: null, colors: [], marks: [] };
    if (!image) return out;
    out.picture = this.step('cut', [image, JSON.stringify(work.crop)], () => cut(image, work.crop));
    if (!work.colors.length) return out;
    const { width, height } = out.picture;
    [out.map, out.hexes] = this.step('map', [out.picture, work.map?.runs, work.colors.length], () => {
      let map = unpack(work.map);
      if (!map) return [null, []];
      if (map.width !== width || map.height !== height) map = moved({ ...map, width: map.width }, work.crop, work.crop, height);
      const spots = work.colors.map(() => []);
      map.labels.forEach((v, k) => { if (v !== NONE) spots[v]?.push(k); });
      return [map, spots.map((list) => (list.length ? paintOf(out.picture, list) : null))];
    });
    if (!out.map) return out;
    const hexes = out.hexes.map((h) => h || '#808080'), names = nameAll(out.hexes), guesses = hexes.map((h) => guess(h, SPOOLS));

    // The slides are saved as they were felt. What counts as rough can change later.
    out.marks = this.step('marks', [work.marks, JSON.stringify(work.crop), work.set.sense, work.hand], () => inCrop(work.marks.map((m) => (m.kind === 'slide' ? { ...m, dips: laceFrom(m, work.set.sense, work.hand) } : m)), work.crop));
    const slides = out.marks.filter((m) => m.kind === 'slide').map((m) => ({ light: m.light, color: colorUnder(out.map, m) })).filter((s) => s.color >= 0);
    out.white = whiteFrom(work.paper, slides, guesses);
    const reads = work.colors.map((c, i) => {
      const mine = slides.filter((s) => s.color === i).map((s) => levelOf(s.light, out.white, work.paper.black));
      return mine.length ? middle(mine) : c.reads ? middle(c.reads) : null;
    });
    // Only paper says how bright a paint really is, so without it the photo picks the roll.
    const lists = work.colors.map((c, i) => (reads[i] && (work.paper.white || c.reads) ? closestByReading(reads[i], usable) : closestByColor(hexes[i], usable)));
    const picks = pickRolls(lists, hexes);
    out.colors = work.colors.map((c, i) => ({
      hex: hexes[i], shown: lit(hexes[i]), name: c.name || names[i], plain: names[i], guessed: !reads[i], shares: [shares(reads[i] || guesses[i])], photo: shares(guesses[i]), closest: lists[i],
      roll: work.oneColor ? out.baseRoll : findRoll(c.roll) || picks[i], chosen: !!findRoll(c.roll),
    }));
    return out;
  }
}
