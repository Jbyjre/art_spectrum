// One call for every sculpture: a color map and its readings in, parts out.

import { hills } from './hills.js';
import { pin } from './solids.js';
import { puffy } from './puffy.js';

export const SHAPES = { puffy, hills };

export const START = {
  shape: 'puffy', size: 170, soft: 0.5, puff: 1, laceSize: 1, laceDepth: 3.4, fit: 0.2, pin: { diameter: 4, most: 2 },
  backs: true, step: 0, rise: 1, title: '',
};

// Grid spacing in mm for the finished files, and a coarser one for looking.
export const fine = (size) => Math.min(0.5, Math.max(0.35, size / 300));
export const quick = (size) => size / 230;

export function sculpt(K, map, readings, set, spacing = fine(set.size)) {
  const made = SHAPES[set.shape](K, map, readings, set, spacing);
  if (!made) return null;
  if (made.pins.count) made.pins.solid = pin(K, { diameter: set.pin.diameter, long: made.pins.long });
  return made;
}
