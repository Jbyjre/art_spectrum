// Stand-in numbers for trying the site without a sensor. Nothing here is a
// measurement of anyone's art, and the page says so wherever it is used.
//
// Art side: a blend of the two measured filaments closest to the color.
// Photo side: what the eight bands would get from a phone showing that color,
// worked out from a typical OLED screen (red 632, green 535, blue 459 nm) and
// the sensor's datasheet.

import { SPOOLS, look } from './spools.js';
import { shares } from './readings.js';

// Eight bands (rows) from linear red, green and blue (columns). A clipped
// color can go a hair below zero, hence the max() below.
const PHONE = [
  [0.00027794, 0.0014164, 0.015316],
  [0.00047829, 0.0024375, 0.026356],
  [0.00098926, 0.0065618, 0.046055],
  [0.003832, 0.056775, 0.0039713],
  [0.0015414, 0.022386, 0.0012779],
  [0.0048426, 0.0033036, 0.00014916],
  [0.049804, 0.020631, 0.00076442],
  [0.027422, 0.01134, 0.00041976],
];

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const linear = (hex) => channels(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));

export function closestColors(hex, spools = SPOOLS) {
  const want = look(linear(hex));
  return spools.map((spool) => ({ spool, away: Math.hypot(...look(linear(spool.hex)).map((v, i) => v - want[i])) })).sort((a, b) => a.away - b.away);
}

export const phoneShares = (hex) => {
  const rgb = linear(hex).map((v) => Math.max(v, 0.002));
  return shares(PHONE.map((row) => row.reduce((sum, v, i) => sum + v * rgb[i], 0)));
};

export function estimate(colors) {
  const scan = { spots: [], art: {}, photo: {}, level: {}, trips: {}, lost: 0, estimated: true };
  colors.forEach((hex, i) => {
    const spot = i + 1, [a, b] = closestColors(hex);
    const wa = 1 / (a.away ** 2 + 1e-6), wb = 1 / (b.away ** 2 + 1e-6);
    scan.spots.push(spot);
    scan.level[spot] = a.spool.light.map((v, k) => (v * wa + b.spool.light[k] * wb) / (wa + wb));
    scan.art[spot] = shares(scan.level[spot]);
    scan.photo[spot] = phoneShares(hex);
    scan.trips[spot] = [scan.art[spot]];
  });
  return scan;
}
