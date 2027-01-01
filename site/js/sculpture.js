// One call for every sculpture: a color map and its readings in, parts out.

import { hills } from './hills.js';
import { pin } from './solids.js';
import { puffy } from './puffy.js';
import { tilesFor } from './tiles.js';

export const SHAPES = { puffy, hills };
export const PATTERNS = { lace: 'Deep lace', layers: 'Color layers', stars: 'Star screens', whirlpool: 'Whirlpool', ripples: 'Ripples', mine: 'My own' };

export const START = {
  shape: 'puffy', size: 170, soft: 0.5, puff: 1, pattern: 'lace', laceSize: 1, laceDepth: 24, tileDepth: 16, fit: 0.2, pin: { diameter: 4, most: 2 },
  backs: true, step: 0, rise: 1, blobs: 12, sense: 1, title: '',
};

// How far each setting can go, on the page and in a saved project.
export const LIMITS = { size: [80, 240], puff: [0.5, 1.4], soft: [0.2, 1.3], laceSize: [0.6, 1.6], laceDepth: [0, 30], tileDepth: [2, 24], step: [0, 26], rise: [0.4, 1.3], fit: [0.1, 0.5], blobs: [3, 20], sense: [0.3, 3] };

// Grid spacing in mm for the finished files, and a coarser one for looking.
export const fine = (size) => Math.min(0.45, Math.max(0.35, size / 300));
export const quick = (size) => size / 230;

// `readings` draw the lace. The outlines come from the photo alone, so a blob keeps
// its shape while the sensor reads it. A `hint` shows the lace from above and skips
// cutting the rooms under it, which is most of the work. `mine` is a pattern
// somebody made, as it is kept in their project.
export function sculpt(K, map, readings, set, spacing = fine(set.size), { marks = [], must = [], hint = false, mine = null } = {}) {
  const tiles = tilesFor(set.pattern, readings.map((r) => r[0]), mine);
  const made = SHAPES[set.shape](K, map, readings, set, spacing, { marks, must, hint, tiles, grid: fine(set.size) });
  if (!made) return null;
  if (made.pins.count) made.pins.solid = pin(K, { diameter: set.pin.diameter, long: made.pins.long });
  return made;
}
