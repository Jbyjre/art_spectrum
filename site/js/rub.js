// Turns the sensor's stream of readings into slides, the way a pencil rubbing
// turns bumps into dark marks. Bumps sit closer to the sensor and send more
// light back, dips send less.

// How much each gain step really multiplies, from the sensor's datasheet.
export const GAINS = [0.512, 1.024, 2.048, 4.16, 8, 16, 32, 64, 128, 252.8, 496];
export const PLACES = 64;               // dips kept for one slide
const SMOOTH = 0.03, ROUGH = 0.12;      // swings below the first are smooth, above the second are rough
const AROUND = 1 / 7;                   // how much of the slide, to both sides, says if a spot is rough
const LONGEST = 150000, HOP = 200;      // ms: the longest slide, and a bounce that still belongs to it
const GLARE = 0.75, HOLE = -1.1;        // brighter than any bump, darker than any dip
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

// Smooth or rough, spot by spot: how much the light swings around each place, in
// thousandths. The sensor's own noise is taken off first, or dark paint would
// always seem rough.
function feel(calm, raw, places = PLACES) {
  const off = [], reach = Math.max(5, Math.round(AROUND * calm.length));
  for (let i = 1; i < raw.length - 1; i++) off.push(Math.abs(raw[i] - (raw[i - 1] + raw[i + 1]) / 2));
  const grain = off.length ? 0.81 * median(off) : 0, noise = 1 - Math.exp(-2.95 * grain);
  return Array.from({ length: places }, (_, p) => {
    const x = Math.round((p / (places - 1)) * (calm.length - 1)), near = sorted(calm.slice(Math.max(0, x - reach), x + reach + 1)), swing = 1 - Math.exp(at(near, 0.06) - at(near, 0.94));
    return Math.round(1000 * Math.sqrt(Math.max(0, swing * swing - noise * noise)));
  });
}

// How much lace a slide asks for along the way, from 0 to 100. Smooth stays plain,
// and where it is rough the lace opens in the dips. `sense` moves the line between
// smooth and rough, also for slides made long ago.
export function laceFrom({ dips, rough, swing }, sense = 1) {
  const much = (v) => clamp((v - SMOOTH * sense) / ((ROUGH - SMOOTH) * sense), 0, 1);
  if (rough?.length !== dips.length) {
    // Slides from before kept their dips centered on 50.
    const s = clamp((swing - SMOOTH) / (ROUGH - SMOOTH), 0, 1);
    return dips.map((v) => Math.round(s ? clamp((v - 50) / s + 50, 0, 100) * much(swing) : 0));
  }
  const reach = Math.max(2, Math.round(AROUND * dips.length));
  return dips.map((v, i) => {
    const near = dips.slice(Math.max(0, i - reach), i + reach + 1), low = Math.min(...near), high = Math.max(...near);
    return Math.round((high > low ? (100 * (v - low)) / (high - low) : 0) * much(rough[i] / 1000));
  });
}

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

// Leaves out the landing and the lifting, while the light still changes fast or
// the room shines in under the foot.
function onTheArt(net) {
  const level = net.map((s) => s.level), most = 1.4 * median(net.map((s) => s.room)) + 0.1 * median(level), edge = 25, open = (i) => (i < edge || i >= net.length - edge) && (net[i].room > most || net[i].shift > 0.25 * net[i].level + most);
  let from = 0, to = net.length;
  while (from < to - 10 && (open(from) || level[from] < 0.6 * median(level.slice(from + 4, from + 34)))) from++;
  // A foot that starts beside the art or runs off its edge sees far less for a while.
  const low = 0.25 * median(level), quarter = Math.floor(net.length / 4), first = level.findIndex((v) => v > low), last = level.findLastIndex((v) => v > low);
  if (first > 0 && first < quarter) from = Math.max(from, first);
  if (net.length - 1 - last < quarter) to = last + 1;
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
export function judge(heard, { usual: pace = 3, turned = false } = {}) {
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
  if (usually < 2.5 * median(net.map((s) => s.grain))) return { ok: false, words: "Hardly any light came back. Look into the opening: the sensor's two small lights should be on. If they are, hold the foot flat on the art." };
  const jumps = darks.length > 5 ? median(darks.slice(1).map((s, i) => Math.abs(s.clear - darks[i].clear))) / usually : 0;
  if (jumps > SHAKY) return { ok: false, words: 'The light in the room flickers too much. Turn that lamp off, or shade the sensor with your hand, and slide again.' };

  const { which, groups } = paints(net);
  const logs = net.map((s) => Math.log(s.level));
  // Each paint is measured against the middle of its own range, so it doesn't
  // matter how many of its bumps the slide went over.
  const usual = groups.map((_, g) => { const mine = sorted(logs.filter((_, i) => which[i] === g)); return mine.length >= 12 ? (at(mine, 0.08) + at(mine, 0.92)) / 2 : null; });
  const steps = logs.map((v, i) => (usual[which[i]] === null ? 0 : v - usual[which[i]]));
  // The middle one of three takes out single bad readings.
  let calm = steps.map((v, i) => (i && i < steps.length - 1 ? Math.max(Math.min(steps[i - 1], v), Math.min(Math.max(steps[i - 1], v), steps[i + 1])) : v));
  // A flash, a shiny spot, a hole or a bounce must not change how the rest is read.
  const center = median(calm), odd = calm.filter((v) => v - center > GLARE || v - center < HOLE).length, plain = odd < 0.2 * calm.length ? calm.filter((v) => v - center <= GLARE && v - center >= HOLE) : calm;
  const order = sorted(plain), low = at(order, 0.05), high = at(order, 0.95), swing = 1 - Math.exp(low - high);
  let [from, to] = moving(calm, swing);
  // Light that stays the same at an end is a hand that waited, or a smooth part of
  // the art. A slide that took no longer than usual didn't wait for long.
  const most = Math.round((0.35 * calm.length) / long);
  if (long < 1.35 * pace || ((to - from) / calm.length) * long < 0.5 * pace) { from = Math.min(from, most); to = Math.max(to, calm.length - most); }
  const kinds = which.slice(from, to);
  net = net.slice(from, to);
  calm = calm.slice(from, to);

  const start = net[0].ms, span = net.at(-1).ms - start, sum = new Float64Array(PLACES), hits = new Float64Array(PLACES);
  net.forEach((s, i) => {
    if (plain !== calm && calm[i] - center > GLARE) return;
    const x = ((s.ms - start) / span) * (PLACES - 1), a = Math.floor(x), t = x - a;
    sum[a] += (1 - t) * calm[i]; hits[a] += 1 - t;
    if (t) { sum[a + 1] += t * calm[i]; hits[a + 1] += t; }
  });
  let before = 0;
  const found = Array.from(sum, (v, i) => { if (hits[i]) before = clamp((high - v / hits[i]) / (high - low || 1), 0, 1); return before; });
  // The opening is wider than one place, so neighbors belong together.
  const dips = found.map((v, i) => Math.round((100 * ((found[i - 1] ?? v) + 2 * v + (found[i + 1] ?? v))) / 4));

  const turn = swing > ROUGH && !turned ? turnIn(dips) : 0;
  if (turn) {
    const there = judge(heard.filter((s) => s.ms <= start + turn * span), { usual: pace, turned: true });
    if (there.ok) return { ...there, words: `${there.words} You slid there and back, so the page used the way there.` };
  }

  // Flashes and shiny spots count as bumps here, like everywhere else.
  const tame = (v) => Math.min(v, high + 0.05), rough = feel(calm.map(tame), steps.slice(from, to).map(tame)), open = laceFrom({ dips, rough }).some((v) => v >= 50), plainPart = rough.filter((v) => v < 1000 * SMOOTH).length / PLACES;
  const main = groups.reduce((best, g, i) => (g.count > groups[best].count ? i : best), 0), light = new Array(8).fill(0), seen = [0, 0];
  net.forEach((s, i) => { if (kinds[i] === main) { seen[s.half]++; s.bands.forEach((v, b) => { light[4 * s.half + b] += v; }); } });
  light.forEach((v, b) => { light[b] = v / (seen[b >> 2] || 1); });

  const room = median(net.map((s) => s.room / (s.room + s.level))), colors = groups.filter((g) => g.count > 0.12 * net.length).length;
  const notes = [];
  if (!open) notes.push('It feels smooth here, so this part stays plain.');
  else notes.push(`${plainPart > 0.25 ? 'Part of it is smooth and stays plain. The rest is rough' : 'It feels rough'}: the dips sent back ${Math.round(100 * swing)}% less light than the bumps.`);
  if (colors > 1) notes.push('It crossed into another color, and the page allowed for that.');
  if (room > 0.5) notes.push('A lot of room light got in. Shading the sensor with your hand helps.');
  if (lost > 0.1) notes.push('Some readings got lost, and the gaps were filled in.');
  const [still, other] = stills(calm).map((n) => (n * long) / calm.length);
  if (swing > ROUGH && still > Math.max(0.7, 0.18 * long) && other < 0.1 * long) notes.push(`The light stayed the same for ${still.toFixed(1)} seconds, so that part counts as smooth. If your hand stopped there, do this row again.`);
  return { ok: true, words: notes.join(' '), dips, rough, swing, light, room, lost, colors, long, span: [start, start + span] };
}

// How much two rows of numbers rise and fall together, up to 1.
function alike(a, b) {
  const mean = (v) => v.reduce((x, y) => x + y, 0) / v.length, ma = mean(a), mb = mean(b), spread = (v, m) => Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0));
  return a.reduce((s, x, i) => s + (x - ma) * (b[i] - mb), 0) / (spread(a, ma) * spread(b, mb) || 1);
}

// A hand that went there and back leaves the same bumps twice, the second time
// reversed. Says where it turned, from 0 to 1, or 0 if it didn't. Evenly spaced
// bumps look like that too, so those don't count.
function turnIn(dips) {
  const spread = (list) => Array.from({ length: 24 }, (_, i) => { const x = (i / 23) * (list.length - 1), a = Math.floor(x); return list[a] + ((list[a + 1] ?? list[a]) - list[a]) * (x - a); });
  let best = 0.97, turn = 0;
  for (let m = Math.round(0.3 * dips.length); m <= 0.7 * dips.length; m++) {
    const there = spread(dips.slice(0, m)), like = alike(there, spread(dips.slice(m)).reverse());
    if (like > best && there.filter((v, i) => i && v > 50 !== there[i - 1] > 50).length >= 2) { best = like; turn = m; }
  }
  for (let k = 5; turn && k <= 0.7 * dips.length; k++) if (alike(dips.slice(k), dips.slice(0, -k)) > 0.8) return 0;
  return turn / dips.length;
}

// The two longest stretches without a change. A hand that stopped leaves one.
function stills(steps) {
  const long = [0, 0];
  let from = 0;
  for (let i = 1; i <= steps.length; i++) {
    if (i < steps.length && Math.abs(steps[i] - median(steps.slice(from, Math.min(i, from + 9)))) < 0.015) continue;
    long.push(i - from);
    from = i;
  }
  return long.sort((a, b) => b - a).slice(0, 2);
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
    this.up = null;             // when the foot came off, while it may still be a bounce
    this.back = 0;
    this.spent = false;         // the longest slide is over, and the foot is still down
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
export function soFar(samples, guess = 3, sense = 1) {
  const net = netOf(samples);
  if (net.length < 12) return null;
  const levels = net.map((s) => s.level), logs = levels.map(Math.log), calm = logs.map((v, i) => median(logs.slice(Math.max(0, i - 1), i + 2))), order = sorted(levels), high = at(order, 0.94);
  const start = net[0].ms, long = Math.max(1000 * guess, 1.04 * (net.at(-1).ms - start)), done = Math.max(2, Math.min(PLACES, Math.ceil(((net.at(-1).ms - start) / long) * PLACES)));
  const lowest = Math.log(at(order, 0.06)), highest = Math.log(high), so = Array.from({ length: done }, (_, p) => Math.round(100 * clamp((highest - calm[Math.round((p / (done - 1)) * (calm.length - 1))]) / (highest - lowest || 1), 0, 1)));
  const dips = [...laceFrom({ dips: so, rough: feel(calm, logs, done) }, sense), ...new Array(PLACES - done).fill(null)];
  const light = new Array(8).fill(0), seen = [0, 0];
  net.forEach((s) => { seen[s.half]++; s.bands.forEach((v, b) => { light[4 * s.half + b] += v; }); });
  return { dips, swing: 1 - at(order, 0.06) / high, light: light.map((v, b) => v / (seen[b >> 2] || 1)), level: levels.at(-1), high };
}
