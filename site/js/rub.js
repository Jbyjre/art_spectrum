// Turns the sensor's stream of readings into slides, the way a pencil rubbing
// turns bumps into dark marks. The sensor is held steep, like a pencil, with its
// front edge on the art, so every bump moves it and the light jumps.

// How much each gain step really multiplies, from the sensor's datasheet.
export const GAINS = [0.512, 1.024, 2.048, 4.16, 8, 16, 32, 64, 128, 252.8, 496];
export const PLACES = 64;               // dips kept for one slide
const SMOOTH = 0.03, ROUGH = 0.06;       // swings below the first are smooth, above the second are rough
const ROUGHER = 1.8;                    // the same two lines when a smooth table says how steady the hand is
const SWAY = [250, 380, 550];           // ms: what changes slower than this is the hand, not the art. For a quick, a 3 second and a slow slide
const AROUND = 1 / 7;                   // how much of the slide, to one side, says if a spot is rough
const LONGEST = 150000, HOP = 200;      // ms: the longest slide, and a bounce that still belongs to it
const SHAKY = 0.2;                       // how much the room may jump between readings, next to the light from the art
const OTHER_PAINT = 11;                  // percent of the light in other bands: a new color

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const sorted = (list) => Float64Array.from(list).sort();
const at = (order, q) => order[Math.round(q * (order.length - 1))];
export const median = (list) => at(sorted(list), 0.5);

// "S 12 340 0 6 1 35 96 59 121 700 34 0" from the Pico, or null if it is damaged.
export function parseSample(line, exposure = 8.33) {
  const v = line.trim().split(' ').slice(1).map(Number);
  if (v.length !== 12 || !v.every((x) => Number.isFinite(x) && x >= 0) || v[3] >= GAINS.length || v[2] > 1) return null;
  const [n, ms, half, gain, lit, ...counts] = v, unit = GAINS[gain] * exposure, light = counts.slice(0, 6).map((c) => c / unit);
  return { line, grain: 1 / unit, n, ms, half, gain, lit: !!lit, bands: light.slice(0, 4), clear: light[4], nir: light[5], flooded: !!counts[6] };
}

// A hand sways and tilts slowly, and bumps go by fast. This takes the slow part off:
// a curve through the readings around each one. `weight` leaves some of them out.
function quickPart(values, times, weight, far) {
  const out = new Float64Array(values.length);
  let a = 0, b = 0;
  for (let i = 0; i < values.length; i++) {
    while (times[a] < times[i] - far) a++;
    while (b < values.length && times[b] <= times[i] + far) b++;
    const s = [0, 0, 0, 0, 0], y = [0, 0, 0];
    for (let j = a; j < b; j++) {
      const u = (times[j] - times[i]) / far;
      let w = weight(j) * (1 - Math.abs(u) ** 3) ** 3 + 1e-9;
      for (let k = 0; k < 5; k++) { s[k] += w; if (k < 3) y[k] += w * values[j]; w *= u; }
    }
    const [m, n, o, p, q] = s, all = m * (o * q - p * p) - n * (n * q - o * p) + o * (n * p - o * o), middle = y[0] * (o * q - p * p) - n * (y[1] * q - p * y[2]) + o * (y[1] * p - o * y[2]);
    out[i] = weight(i) ? values[i] - (all > 1e-9 ? middle / all : y[0] / m) : 0;
  }
  return out;
}
const blur = (list, reach) => list.map((_, i) => { let sum = 0, n = 0; for (let j = Math.max(0, i - reach); j <= Math.min(list.length - 1, i + reach); j++) { sum += list[j]; n++; } return sum / n; });
const swingOf = (list) => { const order = sorted(list); return 1 - Math.exp(at(order, 0.06) - at(order, 0.94)); };

// The bumps in a slide: the light without the paint's own brightness and without
// the hand's slow sway. `steps` is the same before the sway came off.
function bumpsIn(net) {
  const { which, groups } = paints(net), times = net.map((s) => s.ms), logs = net.map((s) => Math.log(s.level));
  // Each paint is measured against its own middle.
  const usual = groups.map((_, g) => { const mine = logs.filter((_, i) => which[i] === g); return mine.length >= 12 ? median(mine) : null; });
  const steps = logs.map((v, i) => (usual[which[i]] === null ? 0 : v - usual[which[i]]));
  // The middle one of three takes out single bad readings.
  const level = steps.map((v, i) => (i && i < steps.length - 1 ? Math.max(Math.min(steps[i - 1], v), Math.min(Math.max(steps[i - 1], v), steps[i + 1])) : v));
  // Where one paint ends and the next begins, the light changes by itself. And a
  // flash, a shiny spot or a hole must not change how the rest is read.
  const border = which.map((g, i) => { for (let j = Math.max(1, i - 13); j <= Math.min(which.length - 1, i + 14); j++) if (which[j] !== which[j - 1]) return 1; return 0; });
  const usually = level.map((_, i) => median(level.slice(Math.max(0, i - 17), i + 18))), off = level.map((v, i) => Math.abs(v - usually[i])), odd = Math.max(0.45, 6 * median(off));
  const out = border.map((v, i) => (v || off[i] > odd ? 1 : 0)), [quick, normal, slow] = SWAY, far = clamp(((times.at(-1) - times[0]) / 3000) * normal, quick, slow);
  // A wider look lets more of the sway through, so it counts for less.
  return { which, groups, steps, out, bumps: blur(Array.from(quickPart(level, times, (i) => 1 - out[i], far), (v) => v * Math.min(1, normal / far)), 2) };
}

// Smooth or rough, spot by spot: how much the light swings around each place, in
// thousandths. The sensor's own noise is taken off first, or dark paint would
// always seem rough.
function feel(bumps, raw, out, places = PLACES) {
  const off = [], reach = Math.max(5, Math.round(AROUND * bumps.length));
  for (let i = 1; i < raw.length - 1; i++) if (!out[i]) off.push(Math.abs(raw[i] - (raw[i - 1] + raw[i + 1]) / 2));
  const noise = off.length ? 1 - Math.exp(-1.5 * median(off)) : 0;
  return Array.from({ length: places }, (_, p) => {
    const x = Math.round((p / (places - 1)) * (bumps.length - 1)), between = (a, b) => bumps.slice(Math.max(0, x + a), Math.max(0, x + b + 1)).filter((_, i) => !out[Math.max(0, x + a) + i]);
    // What comes before the spot and what comes after it each get a say, and the
    // smoother one counts. So lace stops where the smooth part begins.
    let swing = 1;
    for (const [a, b] of [[-1.8, 0.2], [-0.2, 1.8]]) { const near = between(Math.round(a * reach), Math.round(b * reach)); if (near.length >= 0.7 * reach) swing = Math.min(swing, swingOf(near)); }
    for (let far = 2; swing === 1 && (far - 1) * reach < bumps.length; far++) { const near = between(-far * reach, far * reach); if (near.length >= 0.7 * reach) swing = swingOf(near); }
    return Math.round(1000 * Math.sqrt(Math.max(0, swing * swing - noise * noise)));
  });
}

// The swings that count as smooth and as rough. `hand` is how much the light swings
// when the same hand slides over a smooth table, if it did.
function linesFor(sense, hand) {
  const smooth = hand ? clamp(1.3 * hand, 0.018, 0.12) : SMOOTH;
  return [smooth * sense, (hand ? ROUGHER * smooth : ROUGH) * sense];
}

// How much lace a slide asks for along the way, from 0 to 100. Below 50 it stays
// plain. Where it is rough the lace opens, and it goes deeper the more the light
// swings. `sense` moves the line between the two, also for slides made long ago.
export function laceFrom({ dips, rough, swing }, sense = 1, hand = null) {
  const [low, high] = linesFor(sense, hand), much = (v) => clamp((v - low) / (high - low), 0, 1);
  if (rough?.length !== dips.length) {
    // Slides from before kept their dips centered on 50.
    const s = much(swing);
    return dips.map((v) => Math.round(s ? clamp((v - 50) / s + 50, 0, 100) * s : 0));
  }
  return dips.map((v, i) => { const felt = rough[i] / 1000; return Math.round(much(felt) * (65 + 27 * clamp((felt - high) / (2 * high), 0, 1) + 0.08 * v)); });
}

// How much the light swings under this hand on something smooth, or null when the
// slide was no good or the table was not smooth.
export const handFrom = ({ ok, rough }) => { const hand = ok ? at(sorted(rough), 0.85) / 1000 : 1; return hand < 0.1 ? +Math.max(0.005, hand).toFixed(4) : null; };

// Takes the room's light out of every reading, using the ones with the LEDs off
// before and after it. `shift` is how much the room changed between those two.
function netOf(samples) {
  const darks = samples.filter((s) => !s.lit), all = walk(darks), halves = [0, 1].map((h) => walk(darks.filter((s) => s.half === h)));
  return samples.filter((s) => s.lit).map((s) => {
    const [a, b, t] = all(s.ms), room = a ? a.clear + (b.clear - a.clear) * t : 0, [c, d, u] = halves[s.half](s.ms);
    return { ...s, room, shift: a ? Math.abs(b.clear - a.clear) : 0, level: Math.max(1e-6, s.clear - room), bands: s.bands.map((v, i) => Math.max(0, v - (c ? c.bands[i] + (d.bands[i] - c.bands[i]) * u : 0))) };
  });
}
// Goes along a list in order: the two on either side of a moment, and how far it is between them.
function walk(list) {
  let next = 0;
  return (ms) => {
    while (next < list.length && list[next].ms <= ms) next++;
    const a = list[Math.max(0, next - 1)], b = list[Math.min(list.length - 1, next)];
    return [a, b, a && b.ms > a.ms ? clamp((ms - a.ms) / (b.ms - a.ms), 0, 1) : 0];
  };
}

// All eight bands at every reading, each as a share, smoothed over its neighbors.
function mixes(net) {
  const near = 6;
  return net.map((one, i) => {
    const sum = [0, 0, 0, 0, 0, 0, 0, 0], light = [0, 0];
    for (let j = Math.max(0, i - near); j <= Math.min(net.length - 1, i + near); j++) {
      const s = net[j];
      light[s.half] += s.level;
      s.bands.forEach((v, b) => { sum[4 * s.half + b] += v; });
    }
    // Too little light to tell a color by.
    if (light[0] + light[1] < 40 * one.grain) return null;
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
    if (!m) { which[i] = Math.max(0, now); return; }
    if (now >= 0 && apart(m, groups[now].mix) <= OTHER_PAINT) away = 0;
    else if (now < 0 || ++away >= 14) {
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
  // A group that settled on the same colors as an earlier one is the same paint.
  const same = groups.map((g, i) => groups.findIndex((h, j) => j === i || apart(g.mix, h.mix) <= 0.8 * OTHER_PAINT));
  which.forEach((g, i) => { which[i] = same[g] ?? 0; });
  const count = (g) => which.filter((w) => w === g).length;
  return { which, groups: groups.length ? groups.map((g, i) => ({ mix: g.mix, count: count(i) })) : [{ mix: [], count: net.length }] };
}

// Leaves out the landing and the lifting, while the room shines in or the light
// still changes fast. Just above the art the light is at its brightest, and it
// drops again before the edge touches, so that peak goes too.
function onTheArt(net) {
  const level = net.map((s) => s.level), all = median(level), most = 1.4 * median(net.map((s) => s.room)) + 0.1 * all, low = 0.25 * all;
  const open = (s) => s.room > most || s.shift > 0.25 * s.level + most;
  // How many readings to leave out at the start of a list. The end is the same, backwards.
  const landing = (list, lights) => {
    let skip = 0;
    while (skip < list.length - 10 && ((skip < 25 && open(list[skip])) || lights[skip] < 0.6 * median(lights.slice(skip + 4, skip + 34)))) skip++;
    // A slide that starts beside the art or runs off it sees far less for a while.
    const first = lights.findIndex((v) => v > low);
    if (first < list.length / 4) skip = Math.max(skip, first);
    const peak = Math.min(skip + 24, Math.floor(list.length / 5));
    for (let i = skip; i < peak; i++) if (Math.abs(Math.log(lights[i] / median(lights.slice(i + 6, i + 30)))) > 0.06) skip = i + 2;
    return skip;
  };
  const from = landing(net, level), left = net.slice(from), to = left.length - landing(left.slice().reverse(), level.slice(from).reverse());
  return left.slice(0, Math.max(10, to));
}

// How much the light jumps around each reading.
const lively = (bumps, reach = 10) => bumps.map((_, i) => { const near = bumps.slice(Math.max(0, i - reach), i + reach + 1); return Math.max(...near) - Math.min(...near); });
// Where the hand was moving: from the first bump to the last.
function moving(bumps, swing, line) {
  const all = [0, bumps.length];
  if (swing < line || bumps.length < 60) return all;
  const jumps = lively(bumps), enough = 0.3 * at(sorted(jumps), 0.6), a = jumps.findIndex((v) => v > enough), b = jumps.findLastIndex((v) => v > enough) + 1;
  return b - a < 25 ? all : [a > 30 ? a - 2 : 0, bumps.length - b > 30 ? b + 2 : bumps.length];
}

// What a slide says: its dips from 0 to 100 along the way, how strongly the
// light swung, its eight bands, and whether it is any good. For white and black paper
// only the light counts, and then `bands` is true.
export function judge(heard, { hand = null, bands = false } = {}) {
  const samples = heard.filter((s) => !s.air), all = netOf(samples);
  let net = all.length > 40 ? onTheArt(all) : all;
  const long = net.length ? (net.at(-1).ms - net[0].ms) / 1000 : 0;
  if (net.length < 30 || long < 0.6) return { ok: false, words: 'That was very quick. Slide for about 3 seconds.' };
  const sent = heard.at(-1).n - heard[0].n + 1, lost = 1 - heard.length / sent;
  if (lost > 0.4) return { ok: false, words: `${Math.round(100 * lost)}% of the readings got lost on the way. Plug the Pico straight into the computer and slide again.` };
  const flooded = net.filter((s) => s.flooded).length / net.length;
  if (flooded > 0.15) return { ok: false, words: 'That was too bright for the sensor. Turn off the lamp above you and slide again.' };

  if (long > 0.98 * (LONGEST / 1000)) return { ok: false, words: 'That took more than two minutes, so it stopped by itself. Slide for about 3 seconds.' };
  const usually = median(net.map((s) => s.level)), darks = samples.filter((s) => !s.lit && s.ms >= net[0].ms && s.ms <= net.at(-1).ms);
  // With less light than this, smooth and rough look the same.
  if (usually < (bands ? 2.5 : 20) * median(net.map((s) => s.grain))) return { ok: false, words: "Hardly any light came back. Look at the sensor: its two small lights should be on. If they are, rest its front edge on the art." };
  const jumps = darks.length > 5 ? median(darks.slice(1).map((s, i) => Math.abs(s.clear - darks[i].clear))) / usually : 0;
  if (jumps > SHAKY) return { ok: false, words: 'The light in the room flickers too much. Turn that lamp off, or shade the sensor with your hand, and slide again.' };

  let { which, groups, steps, out, bumps } = bumpsIn(net);
  const swing = swingOf(bumps), line = linesFor(1, hand)[1], [a, b] = stopped(bumps), still = ((b - a) * long) / bumps.length, rests = swingOf([...bumps.slice(0, a), ...bumps.slice(b)]) > line && still > Math.max(0.7, 0.18 * long);
  if (!bands && rests && still > Math.max(4, 0.5 * long)) return { ok: false, words: `Your hand stopped for ${Math.round(still)} seconds on the way. Slide again in one go.` };
  let [from, to] = moving(bumps, swing, line);
  // A hand that rests before it starts leaves light without bumps, and so does a
  // smooth part of the art. Only a short rest is left out.
  const most = Math.round((0.35 * bumps.length) / long);
  from = Math.min(from, most);
  to = Math.max(to, bumps.length - most);
  const kinds = which.slice(from, to);
  net = net.slice(from, to);
  bumps = bumps.slice(from, to);
  out = out.slice(from, to);

  const start = net[0].ms, span = net.at(-1).ms - start, sum = new Float64Array(PLACES), hits = new Float64Array(PLACES);
  const order = sorted(bumps), low = at(order, 0.05), high = at(order, 0.95);
  net.forEach((s, i) => {
    const x = ((s.ms - start) / span) * (PLACES - 1), a = Math.floor(x), t = x - a;
    sum[a] += (1 - t) * bumps[i]; hits[a] += 1 - t;
    if (t) { sum[a + 1] += t * bumps[i]; hits[a + 1] += t; }
  });
  let before = 0;
  const found = Array.from(sum, (v, i) => { if (hits[i]) before = clamp((high - v / hits[i]) / (high - low || 1), 0, 1); return before; });
  // The opening is wider than one place, so neighbors belong together.
  const dips = found.map((v, i) => Math.round((100 * ((found[i - 1] ?? v) + 2 * v + (found[i + 1] ?? v))) / 4));

  const rough = feel(bumps, steps.slice(from, to), out), plainPart = laceFrom({ dips, rough }, 1, hand).filter((v) => v < 50).length / PLACES;
  const main = groups.reduce((best, g, i) => (g.count > groups[best].count ? i : best), 0), light = new Array(8).fill(0), seen = [0, 0];
  net.forEach((s, i) => { if (kinds[i] === main) { seen[s.half]++; s.bands.forEach((v, b) => { light[4 * s.half + b] += v; }); } });
  light.forEach((v, b) => { light[b] = v / (seen[b >> 2] || 1); });

  // Bumps go by too fast or too slowly then, so smooth might not be true.
  if (!bands && plainPart === 1 && long < 1.8) return { ok: false, words: "That was too quick to tell if it's smooth or rough. Slide for about 3 seconds." };
  if (!bands && long > 6 && plainPart > (long > 8 ? 0.7 : 0.999)) return { ok: false, words: `That took ${Math.round(long)} seconds, too long to tell smooth from rough. Slide in one go, in about 3 seconds.` };
  // A sensor that rests on the art keeps its distance. One that floats above it doesn't.
  const drift = sorted(blur(steps.slice(from, to), 15).slice(12, -12)), floats = swing < 0.1 && drift.length > 40 && 1 - Math.exp(at(drift, 0.05) - at(drift, 0.95)) > 0.22;

  const room = median(net.map((s) => s.room / (s.room + s.level))), colors = groups.filter((g) => g.count > 0.12 * net.length).length;
  const notes = [];
  if (plainPart === 1) notes.push('It feels smooth here, so this part stays plain.');
  else notes.push(`${plainPart > 0.25 ? 'Part of it is smooth and stays plain. The rest is rough' : 'It feels rough'}: the light jumped by ${Math.round(100 * Math.max(swing, at(sorted(rough), 0.9) / 1000))}%.`);
  if (floats) notes.push('The light drifted a lot. If the sensor floated above the art, do this row again with its front edge resting on it.');
  if (colors > 1) notes.push('It crossed into another color, and the page allowed for that.');
  if (room > 0.5) notes.push('A lot of room light got in. Shading the sensor with your hand helps.');
  if (lost > 0.1) notes.push('Some readings got lost, and the gaps were filled in.');
  if (rests) notes.push(`The light stayed the same for ${still.toFixed(1)} seconds in the middle. If your hand stopped there, do this row again.`);
  if (long < 1.8) notes.push('That was quick. About 3 seconds reads better.');
  if (long > 6) notes.push('That was slow. About 3 seconds reads better.');
  return { ok: true, words: notes.join(' '), dips, rough, swing, light, room, lost, colors, long, span: [start, start + span] };
}

// The longest stretch without a bump that has bumps on both sides. A hand that stopped leaves one.
function stopped(bumps) {
  const jumps = lively(bumps), calm = Math.max(0.03, 0.4 * at(sorted(jumps), 0.7)), edge = Math.min(40, 0.12 * jumps.length);
  let from = 0, longest = [0, 0];
  for (let i = 0; i <= jumps.length; i++) if (i === jumps.length || jumps[i] > calm) { if (from > edge && i < jumps.length - edge && i - from > longest[1] - longest[0]) longest = [from, i]; from = i + 1; }
  return longest;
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
    this.up = null;             // when the edge came off, while it may still be a bounce
    this.back = 0;
    this.spent = false;         // the longest slide is over, and the sensor is still down
    this.byHand = false;
  }

  get down() { return !!this.slide; }

  // The space bar or the button, for paint too dark to tell from thin air.
  hold(on) {
    if (on && !this.slide) { this.byHand = true; this.begin(1); }
    if (!on && this.byHand) { this.byHand = false; this.end(); }
  }

  // Starts with a dark reading from just before, so the room's light is known all along.
  begin(darks) {
    const { recent } = this, starts = recent.flatMap((s, i) => (s.lit ? [] : [i]));
    this.slide = recent.slice(starts.at(-darks) ?? 0);
    this.usual = null;
    this.gone = 0;
    this.landed();
  }
  end() {
    const slide = this.slide.slice(0, this.slide.findLastIndex((s) => !s.air) + 1);
    this.slide = null;
    this.up = null;
    this.lifted(slide);
  }

  // The cable came out or the computer slept. Half a slide is worth nothing.
  drop() {
    const { slide } = this;
    this.reset();
    if (slide) this.cut(slide);
  }

  hear(s) {
    const last = this.recent.at(-1);
    if (last && (s.n <= last.n || s.ms - last.ms > 1500)) this.drop();
    this.recent.push(s);
    if (this.recent.length > 40) this.recent.shift();
    if (this.slide) {
      if (this.up !== null) s.air = true;
      this.slide.push(s);
      if (s.ms - this.slide[0].ms > LONGEST) { this.end(); this.spent = !this.byHand; this.byHand = false; }
    }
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
    if (Math.abs(after - before) < 0.25 * Math.max(after, before) + 0.002) this.air = this.air === null ? middle : Math.min(this.slide ? this.air : this.air * 1.004, middle);
    if (this.byHand) return;
    if (!this.slide) {
      if (this.spent) this.spent = middle > 1.7 * this.air + 0.001;
      else if (this.air !== null && least > 3 * this.air + 0.002 + 4 * s.grain) {
        this.begin(3);
        this.usual = middle;
      }
      return;
    }
    const shift = Math.abs(after - before), thin = middle < 1.7 * this.air + 0.001 + 2 * s.grain + 0.5 * shift, dim = middle < 0.3 * this.usual && after > 2 * middle;
    if (this.up === null) {
      this.gone = thin || dim ? this.gone + 1 : 0;
      if (!this.gone) this.usual += (middle > this.usual ? 0.5 : 0.1) * (middle - this.usual);
      if (this.gone < 2) return;
      this.up = s.ms;
      this.back = 0;
      this.left = this.slide.length;
      return;
    }
    // Only a good part of the old light, twice in a row, means it came back down.
    // A flickering lamp can look like that for a moment.
    this.back = middle > 0.4 * this.usual + shift ? this.back + 1 : 0;
    if (this.back === 2) {
      this.slide.slice(Math.max(0, this.left - 16), this.left).forEach((one) => { one.air = true; });
      this.up = null;
      this.gone = 0;
    } else if (!this.back && s.ms - this.up >= HOP) this.end();
  }
}

// The lace so far, while the hand is still moving. Nobody knows yet how long the
// slide will be, so it is drawn as if it will take `guess` seconds.
export function soFar(samples, guess = 3, sense = 1, hand = null) {
  const net = netOf(samples);
  if (net.length < 24) return null;
  const { bumps, steps, out } = bumpsIn(net), levels = net.map((s) => s.level), order = sorted(bumps), low = at(order, 0.06), high = at(order, 0.94);
  const start = net[0].ms, long = Math.max(1000 * guess, 1.04 * (net.at(-1).ms - start)), done = Math.max(2, Math.min(PLACES, Math.ceil(((net.at(-1).ms - start) / long) * PLACES)));
  const so = Array.from({ length: done }, (_, p) => Math.round(100 * clamp((high - bumps[Math.round((p / (done - 1)) * (bumps.length - 1))]) / (high - low || 1), 0, 1)));
  const dips = [...laceFrom({ dips: so, rough: feel(bumps, steps, out, done) }, sense, hand), ...new Array(PLACES - done).fill(null)];
  const light = new Array(8).fill(0), seen = [0, 0];
  net.forEach((s) => { seen[s.half]++; s.bands.forEach((v, b) => { light[4 * s.half + b] += v; }); });
  return { dips, swing: swingOf(bumps), light: light.map((v, b) => v / (seen[b >> 2] || 1)), level: levels.at(-1), high: at(sorted(levels), 0.94) };
}
