// One call for every sculpture: a color map and its readings in, parts out.

import { hills } from './hills.js';
import { pin } from './solids.js';
import { puffy } from './puffy.js';

export const SHAPES = { puffy, hills };

export const START = {
  shape: 'puffy', size: 170, soft: 0.5, puff: 1, laceSize: 1, laceDepth: 6, fit: 0.2, pin: { diameter: 4, most: 2 },
  backs: true, step: 0, rise: 1, blobs: 8, title: '',
};

// Grid spacing in mm for the finished files, and a coarser one for looking.
export const fine = (size) => Math.min(0.45, Math.max(0.35, size / 300));
export const quick = (size) => size / 230;

// `readings` draw the lace. `outlines` push the blobs' edges in and out, and come
// from the photo alone, so a blob keeps its shape while the sensor reads it.
export function sculpt(K, map, readings, set, spacing = fine(set.size), { outlines = readings.map((r) => r[r.length >> 1]), marks = [] } = {}) {
  const made = SHAPES[set.shape](K, map, readings, set, spacing, { outlines, marks });
  if (!made) return null;
  if (made.pins.count) made.pins.solid = pin(K, { diameter: set.pin.diameter, long: made.pins.long });
  return made;
}
