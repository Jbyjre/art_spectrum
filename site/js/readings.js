// The scan: which touches it needs, its file, and what the numbers mean.

import { FULL_SCALE, NM, Problem } from './bands.js';

export const KINDS = ['white', 'black', 'art', 'phone black', 'photo'];
export const COLUMNS = ['what', 'trip', 'spot', 'touch', ...NM.map(String), 'gain'];
export const TOUCHES = 3;

export function shares(values) {
  const v = values.map((x) => Math.max(x, 0)), sum = v.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) throw new Problem('One spot sent back no light at all. Check that the foot sits flat and scan it again.');
  return v.map((x) => x / sum);
}

// How far apart two sets of shares are: 0 is the same color, 100 has nothing in common.
export const gap = (a, b) => 50 * a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0);

// Up to three touches: the middle one, band by band. More: drop the highest
// and the lowest, then average.
export function middle(rows) {
  return NM.map((_, i) => {
    const v = rows.map((r) => r[i]).sort((a, b) => a - b), n = v.length;
    if (n >= 4) return v.slice(1, -1).reduce((a, b) => a + b, 0) / (n - 2);
    return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
  });
}

// Every touch of a full scan, in order. Eight spots make 81.
export function steps(spots = 8) {
  const todo = [], touch = (what, trip, spot) => {
    for (let t = 1; t <= TOUCHES; t++) todo.push({ what, trip, spot, touch: t });
  };
  touch('white', 0, 0);
  touch('black', 0, 0);
  for (const trip of [1, 2]) for (let s = 1; s <= spots; s++) touch('art', trip, s);
  touch('phone black', 0, 0);
  for (let s = 1; s <= spots; s++) touch('photo', 1, s);
  return todo;
}

export const sameTouch = (a, b) => a.what === b.what && a.trip === b.trip && a.spot === b.spot && a.touch === b.touch;

export function toCSV(rows) {
  const lines = rows.map((r) => [r.what, r.trip, r.spot, r.touch, ...r.counts.map((c) => +c.toFixed(2)), r.gain].join());
  return [COLUMNS.join(), ...lines].join('\n') + '\n';
}

export function fromCSV(text, name = 'That file') {
  if (text.startsWith('PK')) throw new Problem(`${name} is an Excel workbook. In Excel choose Save As, then CSV, and open that one.`);
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const first = lines.findIndex((l) => l.trim());
  if (first < 0) throw new Problem(`${name} is empty.`);
  const mark = [',', ';', '\t'].sort((a, b) => lines[first].split(b).length - lines[first].split(a).length)[0];
  const cells = (l) => l.split(mark).map((c) => c.trim().replace(/^"|"$/g, ''));
  const head = cells(lines[first]).map((c) => c.toLowerCase());
  const missing = ['what', 'spot', ...NM.map(String)].filter((c) => !head.includes(c));
  if (missing.length) throw new Problem(`${name} doesn't look like a scan. Its first line has no column for ${missing.join(', ')}.`);
  const rows = [];
  lines.slice(first + 1).forEach((line, i) => {
    if (!line.replaceAll(mark, '').trim()) return;
    const c = cells(line), at = `Line ${first + i + 2} of ${name}`;
    const number = (column, fallback) => {
      const raw = c[head.indexOf(column)];
      if (raw === undefined || raw === '') {
        if (fallback !== undefined) return fallback;
        throw new Problem(`${at} has no number for ${column}. Delete that line and scan that touch again.`);
      }
      const v = Number(raw);
      if (!Number.isFinite(v)) throw new Problem(`${at} says "${raw}" where the ${column} number should be. Delete that line and scan that touch again.`);
      return v;
    };
    const what = (c[head.indexOf('what')] || '').toLowerCase();
    if (!KINDS.includes(what)) throw new Problem(`${at} starts with "${what}". It should be one of: ${KINDS.join(', ')}.`);
    const row = { what, trip: number('trip', what === 'art' || what === 'photo' ? 1 : 0), spot: number('spot', 0), touch: number('touch', 1), counts: NM.map((n) => number(String(n))), gain: number('gain', 1) };
    if (!(row.gain > 0)) throw new Problem(`${at} has a gain of ${row.gain}. It has to be above zero.`);
    if ((what === 'art' || what === 'photo') && !(row.spot >= 1)) throw new Problem(`${at} is a touch of the ${what} with no spot number.`);
    rows.push(row);
  });
  if (!rows.length) throw new Problem(`${name} has a first line but no readings under it.`);
  return rows;
}

// A finished scan. art[spot] and photo[spot] are eight shares, level[spot] is
// the art against white paper, trips[spot] holds one set of shares per trip.
export function read(rows) {
  const good = rows.filter((r) => Math.max(...r.counts) < FULL_SCALE);
  const lost = rows.length - good.length;
  const of = (what, spot, trip) => good.filter((r) => r.what === what && (spot === undefined || r.spot === spot) && (trip === undefined || r.trip === trip)).map((r) => r.counts.map((c) => c / r.gain));
  const paper = (what, words) => {
    const found = of(what);
    if (!found.length) throw new Problem(`The scan has no usable reading of ${words}. Scan that step again.`);
    return middle(found);
  };
  const black = paper('black', 'black paper');
  const white = paper('white', 'white paper').map((v, i) => v - black[i]);
  if (white.some((v) => v <= 0)) throw new Problem('The white paper reads darker than the black paper. They were probably swapped, so scan both again.');
  const phoneBlack = paper('phone black', 'the black picture on your phone');
  const against = (values, dark) => values.map((v, i) => (v - dark[i]) / white[i]);

  const has = (what) => new Set(good.filter((r) => r.what === what).map((r) => r.spot));
  const onArt = has('art'), onPhoto = has('photo');
  const all = [...new Set([...onArt, ...onPhoto])].sort((a, b) => a - b);
  const lacking = all.filter((s) => !onArt.has(s) || !onPhoto.has(s));
  if (!all.length) throw new Problem('The scan has no spots yet.');
  if (lacking.length) throw new Problem(`Spot ${lacking.join(', ')} was read on ${onArt.has(lacking[0]) ? 'the art but not on the photo' : 'the photo but not on the art'}. Scan the missing side.`);

  const scan = { spots: all, art: {}, photo: {}, level: {}, trips: {}, lost };
  const share = (values, spot, side) => {
    try { return shares(values); } catch {
      throw new Problem(`Spot ${spot} on the ${side} sent back no more light than black does. Pick a lighter spot, or check that the foot sat flat.`);
    }
  };
  for (const s of all) {
    const touches = of('art', s).map((t) => against(t, black));
    scan.level[s] = middle(touches).map((v) => Math.max(v, 0));
    scan.art[s] = share(scan.level[s], s, 'art');
    scan.photo[s] = share(middle(of('photo', s).map((t) => against(t, phoneBlack))), s, 'photo');
    scan.trips[s] = [1, 2].map((trip) => of('art', s, trip)).filter((t) => t.length).map((t) => share(middle(t.map((v) => against(v, black))), s, 'art'));
  }
  return scan;
}

// Is the photo further from the art than the art is from itself on a second trip?
export function verdict(scan) {
  const spots = scan.spots.map((spot) => {
    const [one, two] = scan.trips[spot];
    return { spot, photo: gap(scan.art[spot], scan.photo[spot]), again: two ? gap(one, two) : null };
  });
  const checked = spots.every((s) => s.again !== null);
  const clear = spots.filter((s) => s.again !== null && s.photo >= 2 * s.again && s.photo > 0).length;
  const median = (v) => { const s = [...v].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  const photo = median(spots.map((s) => s.photo)), again = checked ? median(spots.map((s) => s.again)) : null;
  let result = 'unchecked';
  if (checked) result = photo <= again ? 'same' : clear >= 0.75 * spots.length ? 'different' : 'mixed';
  return { spots, clear, photo, again, result };
}
