// What the sensor's numbers mean: levels against white and black paper.

import { FULL_SCALE, Problem } from './bands.js';

export const PLACES = 3;        // touches of each color, and of each paper

const median = (values) => { const v = [...values].sort((a, b) => a - b), n = v.length; return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2; };
const even = ({ counts, gain }) => counts.map((c) => c / gain);
export const middle = (rows) => rows[0].map((_, i) => median(rows.map((r) => r[i])));

export const paperDone = (paper) => paper.white.length >= PLACES && paper.black.length >= PLACES;

// One touch against the papers: 0 is the black paper, 1 is the white, per band.
export function levelOf(touch, paper) {
  const black = middle(paper.black.map(even)), white = middle(paper.white.map(even));
  if (white.some((w, i) => w - black[i] <= 0)) throw new Problem('The white paper reads darker than the black paper. They were probably swapped, so read both again.');
  return even(touch).map((v, i) => Math.max(0, (v - black[i]) / (white[i] - black[i])));
}

// Reasons to try a touch again. Bumpy clay always lets a little light in, so
// only a lot of it counts.
export function objection(reply, what) {
  if (reply.full || Math.max(...reply.counts) >= FULL_SCALE) return 'That was too bright for the sensor. Turn off the lamp above you and try again.';
  if (reply.moved) return 'The light changed during the reading. Hold the foot still and try again.';
  if (what !== 'black' && reply.room > 0.7) return 'Most of that light came from the room. Press the foot flat or shade it with your hand, then try again.';
  return '';
}

export const leaky = (reply, what) => what !== 'black' && reply.room > 0.3;

// How far apart two readings are: 0 is the same color, 100 has nothing in common.
export function apart(a, b) {
  const share = (v) => { const sum = v.reduce((x, y) => x + y, 0) || 1; return v.map((x) => x / sum); };
  const p = share(a), q = share(b);
  return 50 * p.reduce((sum, v, i) => sum + Math.abs(v - q[i]), 0);
}
