// Turns the sensor's stream of readings into slides, the way a pencil rubbing
// turns bumps into dark marks. Bumps sit closer to the sensor and send more
// light back, dips send less.

// How much each gain step really multiplies, from the sensor's datasheet.
export const GAINS = [0.512, 1.024, 2.048, 4.16, 8, 16, 32, 64, 128, 252.8, 496];
export const PLACES = 64;               // dips kept for one slide
const SMOOTH = 0.03, ROUGH = 0.12;      // swings below the first are flat, above the second are full lace
const OTHER_PAINT = 9;                  // percent of the light in other bands: a new color

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const sorted = (list) => Float64Array.from(list).sort();
const at = (order, q) => order[Math.round(q * (order.length - 1))];
export const median = (list) => at(sorted(list), 0.5);

// "S 12 340 0 6 1 35 96 59 121 700 34 0" from the Pico, or null if it is damaged.
export function parseSample(line, exposure = 8.33) {
  const v = line.split(' ').slice(1).map(Number);
  if (v.length !== 12 || !v.every((x) => Number.isFinite(x) && x >= 0) || v[3] >= GAINS.length || v[2] > 1) return null;
  const [n, ms, half, gain, lit, ...counts] = v, unit = GAINS[gain] * exposure, light = counts.slice(0, 6).map((c) => c / unit);
  return { n, ms, half, gain, lit: !!lit, bands: light.slice(0, 4), clear: light[4], nir: light[5], flooded: !!counts[6] };
}

// Takes the room's light out of every reading, using the ones with the LEDs off.
function netOf(samples) {
  const darks = samples.filter((s) => !s.lit), out = [];
  let d = 0;
  for (const s of samples) {
    if (!s.lit) continue;
    while (d < darks.length && darks[d].ms <= s.ms) d++;
    const a = darks[Math.max(0, d - 1)], b = darks[Math.min(darks.length - 1, d)];
    const t = a && b && b.ms > a.ms ? clamp((s.ms - a.ms) / (b.ms - a.ms), 0, 1) : 0;
    const room = a ? a.clear + (b.clear - a.clear) * t : 0;
    // The bands' share of the room comes from the nearest dark reading of the same half.
    const dark = [a, b, darks[d - 2], darks[d + 1]].find((x) => x && x.half === s.half);
    out.push({ ...s, room, level: Math.max(1e-6, s.clear - room), bands: s.bands.map((v, i) => Math.max(0, v - (dark ? dark.bands[i] : 0))) });
  }
  return out;
}

// All eight bands at every reading, each as a share, smoothed over its neighbors.
function mixes(net) {
  const near = 6;
  return net.map((_, i) => {
    const sum = [0, 0, 0, 0, 0, 0, 0, 0], light = [0, 0];
    for (let j = Math.max(0, i - near); j <= Math.min(net.length - 1, i + near); j++) {
      const s = net[j];
      light[s.half] += s.level;
      s.bands.forEach((v, b) => { sum[4 * s.half + b] += v; });
    }
    const even = sum.map((v, b) => v / (light[b >> 2] || 1)), all = even.reduce((a, b) => a + b, 0) || 1;
    return even.map((v) => v / all);
  });
}
const apart = (a, b) => 50 * a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0);

// Splits a slide where the paint changes. Dark paint dims the light just like a
// dip does, but it also changes the mix of colors, and a dip hardly does.
function paints(net) {
  const mix = mixes(net), groups = [], which = new Int16Array(net.length);
  let now = -1, away = 0;
  mix.forEach((m, i) => {
    if (now >= 0 && apart(m, groups[now].mix) <= OTHER_PAINT) away = 0;
    else if (now < 0 || ++away >= 5) {
      now = groups.findIndex((g) => apart(m, g.mix) <= 0.8 * OTHER_PAINT);
      if (now < 0) now = groups.push({ mix: m, count: 0 }) - 1;
      for (let j = Math.max(0, i - away + 1); j < i; j++) which[j] = now;
      away = 0;
    }
    which[i] = now;
    const g = groups[now];
    g.count++;
    if (!away) g.mix = g.mix.map((v, b) => v + (m[b] - v) / Math.min(60, g.count));
  });
  return { which, groups };
}

// Leaves out the landing and the lifting, while the light still changes fast or
// the room shines in under the foot.
function onTheArt(net) {
  const level = net.map((s) => s.level), most = 1.4 * median(net.map((s) => s.room)) + 0.1 * median(level), open = (i) => net[i].room > most;
  let from = 0, to = net.length;
  while (from < to - 10 && (open(from) || level[from] < 0.6 * median(level.slice(from + 4, from + 34)))) from++;
  while (to > from + 10 && (open(to - 1) || level[to - 1] < 0.6 * median(level.slice(Math.max(from, to - 34), to - 4)))) to--;
  return net.slice(from, to);
}

// Where the hand was moving: from the first change to the last. `steps` is how
// bright each reading is for its paint.
function moving(steps, swing) {
  const settle = 9, all = [0, steps.length];
  if (swing < 0.06 || steps.length < 6 * settle) return all;
  const near = 0.012 + 0.03 * swing, first = median(steps.slice(settle, 2 * settle)), last = median(steps.slice(-2 * settle, -settle));
  let a = settle, b = steps.length - settle;
  while (a < b && Math.abs(steps[a] - first) < near) a++;
  while (b > a && Math.abs(steps[b - 1] - last) < near) b--;
  return b - a < 25 ? all : [a > 30 ? a - 6 : 0, steps.length - b > 30 ? b + 6 : steps.length];
}

// What a slide says: its dips from 0 to 100 along the way, how strongly the
// light swung, its eight bands, and whether it is any good.
export function judge(samples) {
  const all = netOf(samples);
  let net = all.length > 40 ? onTheArt(all) : all;
  const long = net.length ? (net.at(-1).ms - net[0].ms) / 1000 : 0;
  if (net.length < 30 || long < 0.6) return { ok: false, words: 'That was very quick. Slide for about 3 seconds.' };
  const sent = samples.at(-1).n - samples[0].n + 1, lost = 1 - samples.length / sent;
  if (lost > 0.4) return { ok: false, words: `${Math.round(100 * lost)}% of the readings got lost on the way. Plug the Pico straight into the computer and slide again.` };
  const flooded = net.filter((s) => s.flooded).length / net.length;
  if (flooded > 0.15) return { ok: false, words: 'That was too bright for the sensor. Turn off the lamp above you and slide again.' };

  const { which, groups } = paints(net);
  const logs = net.map((s) => Math.log(s.level));
  // Each paint is measured against the middle of its own range, so it doesn't
  // matter how many of its bumps the slide went over.
  const usual = groups.map((_, g) => { const mine = sorted(logs.filter((_, i) => which[i] === g)); return mine.length >= 12 ? (at(mine, 0.08) + at(mine, 0.92)) / 2 : null; });
  const steps = logs.map((v, i) => (usual[which[i]] === null ? 0 : v - usual[which[i]]));
  // The middle one of three takes out single bad readings.
  let calm = steps.map((v, i) => (i && i < steps.length - 1 ? Math.max(Math.min(steps[i - 1], v), Math.min(Math.max(steps[i - 1], v), steps[i + 1])) : v));
  const order = sorted(calm), low = at(order, 0.05), high = at(order, 0.95), swing = 1 - Math.exp(low - high);
  const [from, to] = moving(calm, swing), kinds = which.slice(from, to);
  net = net.slice(from, to);
  calm = calm.slice(from, to);

  const start = net[0].ms, span = net.at(-1).ms - start, sum = new Float64Array(PLACES), hits = new Float64Array(PLACES);
  net.forEach((s, i) => {
    const x = ((s.ms - start) / span) * (PLACES - 1), a = Math.floor(x), t = x - a;
    sum[a] += (1 - t) * calm[i]; hits[a] += 1 - t;
    if (t) { sum[a + 1] += t * calm[i]; hits[a + 1] += t; }
  });
  const strength = clamp((swing - SMOOTH) / (ROUGH - SMOOTH), 0, 1);
  let before = 0;
  const dips = Array.from(sum, (v, i) => {
    if (hits[i]) before = clamp((high - v / hits[i]) / (high - low || 1), 0, 1);
    return Math.round(100 * (0.5 + (before - 0.5) * strength));
  });

  const main = groups.reduce((best, g, i) => (g.count > groups[best].count ? i : best), 0), light = new Array(8).fill(0), seen = [0, 0];
  net.forEach((s, i) => { if (kinds[i] === main) { seen[s.half]++; s.bands.forEach((v, b) => { light[4 * s.half + b] += v; }); } });
  light.forEach((v, b) => { light[b] = v / (seen[b >> 2] || 1); });

  const room = median(net.map((s) => s.room / (s.room + s.level))), colors = groups.filter((g) => g.count > 0.12 * net.length).length;
  const notes = [];
  if (swing < SMOOTH) notes.push('It feels smooth here, so this blob gets even, shallow lace.');
  else notes.push(`The dips sent back ${Math.round(100 * swing)}% less light than the bumps.`);
  if (colors > 1) notes.push('It crossed into another color, and the page allowed for that.');
  if (room > 0.5) notes.push('A lot of room light got in. Shading the sensor with your hand helps.');
  if (lost > 0.1) notes.push('Some readings got lost, and the gaps were filled in.');
  return { ok: true, words: notes.join(' '), dips, swing, light, room, lost, colors, long };
}

// White paper that comes out darker than black paper means they were swapped.
export function swapped({ white, black }) {
  const sum = (light) => light.reduce((a, b) => a + b, 0);
  return !!white && !!black && sum(white) < 2 * sum(black);
}

// Watches the stream and tells when the sensor lands on the art and when it lifts.
export class Watcher {
  constructor({ landed, lifted, cut } = {}) {
    this.landed = landed || (() => {});
    this.lifted = lifted || (() => {});
    this.cut = cut || (() => {});
    this.reset();
  }

  reset() {
    this.air = null;            // the least light seen lately, which is the sensor held up
    this.recent = [];
    this.lits = [];             // readings since the last one with the LEDs off
    this.room = null;
    this.slide = null;
    this.usual = null;
    this.gone = 0;
    this.byHand = false;
  }

  get down() { return !!this.slide; }

  // The space bar or the button, for paint too dark to tell from thin air.
  hold(on) {
    if (on && !this.slide) { this.byHand = true; this.begin([]); }
    if (!on && this.byHand) { this.byHand = false; this.end(); }
  }

  begin(already) {
    this.slide = [...already];
    this.usual = null;
    this.gone = 0;
    this.landed();
  }
  end() {
    const { slide } = this;
    this.slide = null;
    this.lifted(slide);
  }

  // The cable came out or the computer slept. Half a slide is worth nothing.
  drop() {
    const open = !!this.slide;
    this.reset();
    if (open) this.cut();
  }

  hear(s) {
    if (this.recent.length && s.n <= this.recent.at(-1).n) this.drop();       // the Pico started over
    this.recent.push(s);
    if (this.recent.length > 40) this.recent.shift();
    if (this.slide) this.slide.push(s);
    if (s.lit) {
      this.lits.push(s.clear);
      if (this.lits.length > 40) this.lits.shift();
      this.level = Math.max(0, s.clear - (this.room || 0));
      return;
    }
    // Decide only now, when the room's light is known on both sides.
    const { lits } = this, before = this.room ?? s.clear, after = s.clear;
    this.room = after;
    if (lits.length < 3) return;
    this.lits = [];
    const middle = Math.max(1e-6, median(lits) - after), least = Math.min(...lits) - Math.max(before, after);
    if (Math.abs(after - before) < 0.25 * Math.max(after, before) + 0.002) this.air = this.air === null ? middle : Math.min(this.air * 1.004, middle);
    if (this.byHand) return;
    if (!this.slide) {
      if (this.air !== null && least > 3 * this.air + 0.002) this.begin(this.recent.slice(-18));
      return;
    }
    const thin = middle < 1.7 * this.air + 0.001, dim = this.usual !== null && middle < 0.3 * this.usual && after > 2 * middle;
    this.gone = thin || dim ? this.gone + 1 : 0;
    if (!this.gone) this.usual = this.usual === null ? middle : this.usual + 0.1 * (middle - this.usual);
    if (this.gone >= 2 || this.slide.length > 2500) this.end();
  }
}

// The dips so far, while the hand is still moving. Nobody knows yet how long the
// slide will be, so it is drawn as if it will take `guess` seconds.
export function soFar(samples, guess = 3) {
  const net = netOf(samples);
  if (net.length < 12) return null;
  const levels = net.map((s) => s.level), order = sorted(levels), low = at(order, 0.06), high = at(order, 0.94), swing = 1 - low / high;
  const strength = clamp((swing - SMOOTH) / (ROUGH - SMOOTH), 0, 1), start = net[0].ms, long = Math.max(1000 * guess, 1.04 * (net.at(-1).ms - start));
  const dips = new Array(PLACES).fill(null);
  net.forEach((s, i) => {
    const place = Math.floor(((s.ms - start) / long) * PLACES), v = levels.slice(Math.max(0, i - 1), i + 2);
    dips[place] = Math.round(100 * (0.5 + (clamp((high - v[v.length >> 1]) / (high - low || 1), 0, 1) - 0.5) * strength));
  });
  for (let i = 1; i < PLACES; i++) if (dips[i] === null && dips.slice(i).some((d) => d !== null)) dips[i] = dips[i - 1];
  const light = new Array(8).fill(0), seen = [0, 0];
  net.forEach((s) => { seen[s.half]++; s.bands.forEach((v, b) => { light[4 * s.half + b] += v; }); });
  return { dips, swing, light: light.map((v, b) => v / (seen[b >> 2] || 1)), level: levels.at(-1), high };
}
