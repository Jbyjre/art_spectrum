import init from '../docs/vendor/manifold.js';
import { steps } from '../docs/js/readings.js';
import { phoneShares } from '../docs/js/estimate.js';
import { SPOOLS } from '../docs/js/spools.js';

let kernel;
export async function kernelReady() {
  if (!kernel) { kernel = await init(); kernel.setup(); }
  return kernel;
}

// Small repeatable wobble, so tests never depend on luck.
export function wobble(seed) {
  let s = seed;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648 - 0.5; };
}

export const PAPER = [900, 2100, 1900, 2300, 2900, 2700, 2300, 1500];
export const DARK = PAPER.map((v) => v * 0.03);
const IDS = ['R1', 'R7', 'M8', 'M7', 'R4', 'M1', 'L6', 'R6'];

// A made-up scan of real filaments. `noise` is how much a touch wobbles and
// `like` how much the photo is like the art, from 0 to 1.
export function madeUpScan({ spots = 8, noise = 0.01, like = 0, gain = 16 } = {}) {
  const roll = wobble(7), art = {}, photo = {};
  for (let s = 1; s <= spots; s++) {
    const spool = SPOOLS.find((p) => p.id === IDS[s - 1]), level = spool.light.map((v) => v + 0.02);
    const sum = level.reduce((a, b) => a + b, 0), glow = phoneShares(spool.hex);
    art[s] = level;
    photo[s] = glow.map((v, i) => like * level[i] + (1 - like) * v * sum);
  }
  return steps(spots).map((t) => {
    const share = { white: () => PAPER.map(() => 1), black: () => PAPER.map(() => 0), 'phone black': () => PAPER.map(() => 0), art: () => art[t.spot], photo: () => photo[t.spot] }[t.what]();
    const lift = 1 + roll() * noise * 4;
    const dark = t.what === 'photo' || t.what === 'phone black' ? DARK.map((v) => v / 9) : DARK;
    return { ...t, gain, counts: PAPER.map((w, i) => Math.max(0, (dark[i] + share[i] * (w - DARK[i]) * lift * (1 + roll() * noise)) * gain / 16)) };
  });
}
