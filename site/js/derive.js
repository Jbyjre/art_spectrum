// Works out everything that follows from the saved work: the color map, the
// colors, their readings and the roll for each one.

import { colorMap, paintColors } from './colormap.js';
import { closestByColor, closestByReading, guess, pickRolls, shares } from './match.js';
import { nameAll } from './names.js';
import { cut } from './photo.js';
import { middle } from './scan.js';
import { BLACK, SPOOLS } from './spools.js';

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const inCrop = ({ left, top, right, bottom }, { x, y }) => ({ x: (x - left) / (right - left), y: (y - top) / (bottom - top) });
const inside = ({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1;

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
    const out = { all, usable, every, baseRoll: findRoll(work.baseRoll) || BLACK, picture: null, map: null, colors: [] };
    if (!image) return out;
    out.picture = this.step('cut', [image, JSON.stringify(work.crop)], () => cut(image, work.crop));
    const taps = [...work.colors.flatMap((c, color) => c.taps.map((t) => ({ ...inCrop(work.crop, t), color }))), ...work.outs.map((t) => ({ ...inCrop(work.crop, t), color: null }))].filter(inside);
    out.taps = taps;
    if (!work.colors.length) return out;
    [out.map, out.hexes] = this.step('map', [out.picture, JSON.stringify(taps), work.smooth], () => {
      const map = colorMap(out.picture, taps, work.smooth);
      return [map, paintColors(out.picture, map, work.colors.length)];
    });
    const names = nameAll(out.hexes);
    const lists = work.colors.map((c, i) => {
      if (c.touches.length) return closestByReading(middle(c.touches.map((t) => t.level)), usable);
      return closestByColor(out.hexes[i] || '#808080', usable);
    });
    const picks = pickRolls(lists);
    out.colors = work.colors.map((c, i) => {
      const hex = out.hexes[i] || '#808080', levels = c.touches.length ? c.touches.map((t) => t.level) : [guess(hex, SPOOLS)];
      return { hex, name: names[i], guessed: !c.touches.length, shares: levels.map(shares), closest: lists[i], roll: work.oneColor ? out.baseRoll : findRoll(c.roll) || picks[i], chosen: !!findRoll(c.roll) };
    });
    return out;
  }
}
