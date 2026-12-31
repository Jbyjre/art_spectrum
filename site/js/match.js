// Finds the closest filament for a reading, and guesses a reading from a photo.

import { hexToLab, toHex, toLinear, toOklab } from './color.js';
import { unlike } from './regions.js';

// Red, green and blue (rows) from the eight bands against white (columns), by
// way of the standard eye curves. White paper comes out as white.
const TO_RGB = [
  [0.0136, 0.0039, -0.1197, -0.2633, 0.0293, 0.6378, 0.5991, 0.0993],
  [-0.0215, -0.0430, 0.0786, 0.3807, 0.4618, 0.1687, -0.0203, -0.0049],
  [0.1951, 0.5592, 0.3269, 0.0171, -0.0531, -0.0340, -0.0096, -0.0014],
];
const rgbOf = (light) => TO_RGB.map((row) => Math.max(0, row.reduce((sum, w, i) => sum + w * light[i], 0)));

export const hexOf = (light) => toHex(rgbOf(light));

// Lightness, and color with its strength evened out, so a pale green still
// counts as green and not as beige. From linear red, green and blue.
function look(rgb) {
  const [l, a, b] = toOklab(rgb), strength = Math.sqrt(Math.hypot(a, b)) || 1e-9;
  return [0.45 * l, a / strength, b / strength];
}

const nearest = (want, spools, see) => spools
  .map((spool) => ({ spool, away: Math.hypot(...see(spool).map((v, i) => v - want[i])) }))
  .sort((a, b) => a.away - b.away);

export const closestByReading = (light, spools) => nearest(look(rgbOf(light)), spools, (s) => look(rgbOf(s.light)));
export const closestByColor = (hex, spools) => nearest(look(toLinear(hex)), spools, (s) => look(toLinear(s.hex)));

// One roll for each shape. `lists` holds each one's rolls, closest first, and
// `hexes` its color. Shapes of the same color share a roll. Two greens that differ
// get two rolls when a second one is about as close.
const SHARING = 0.05, ALIKE = 9;
export function pickRolls(lists, hexes = []) {
  const picks = lists.map(() => null), used = new Map(), labs = hexes.map(hexToLab);
  const order = lists.map((_, i) => i).sort((a, b) => lists[a][0].away - lists[b][0].away);
  for (const i of order) {
    const taken = ({ id }) => (used.get(id) || []).some((j) => !labs.length || unlike(labs[i], labs[j]) > ALIKE);
    const cost = ({ spool, away }) => away + (taken(spool) ? SHARING : 0);
    picks[i] = lists[i].reduce((best, one) => (cost(one) < cost(best) ? one : best)).spool;
    used.set(picks[i].id, [...(used.get(picks[i].id) || []), i]);
  }
  return picks;
}

// A stand-in reading: the two measured filaments closest to the photo's color,
// blended. The page calls it a guess wherever it shows up.
export function guess(hex, measured) {
  const [first, second] = closestByColor(hex, measured).map(({ spool, away }) => ({ spool, weight: 1 / (away * away + 1e-3) }));
  return first.spool.light.map((v, i) => (v * first.weight + second.spool.light[i] * second.weight) / (first.weight + second.weight));
}

// Each band's share of the light. The small extra keeps black from dividing by zero.
export function shares(light) {
  const up = light.map((v) => Math.max(0, v) + 0.004), sum = up.reduce((a, b) => a + b, 0);
  return up.map((v) => v / sum);
}

// How far apart two readings are: 0 is the same color, 100 has nothing in common.
export const apart = (a, b) => 50 * a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0);
