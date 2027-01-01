// What the page remembers: the piece being worked on with every step back, and
// the rolls someone added. Nothing leaves this browser.

import { Problem } from './bands.js';
import { checkedRolls, checkedWork, steady } from './checked.js';
import { newId } from './readings.js';
import { START } from './sculpture.js';

const WORK = 'art-spectrum-work', PIECE = 'art-spectrum-piece', ROLLS = 'art-spectrum-rolls', HAND = 'art-spectrum-hand', VERSION = 3;
const MOST = 80;                // steps back

// Marks, the crop and the line around a piece go from 0 to 1 across the whole photo.
// `map` says which shape each spot of the crop belongs to, `lost` holds the colors
// that went into another shape, and `how` what the photo shows: a 'piece' in a
// room, the 'whole' picture, or '' to let the page decide. `kept` is what it chose.
// `mine` is a pattern somebody drew, kept as letters.
// `hand` is how much the light jumps when this hand slides over something smooth.
export const fresh = () => ({
  version: VERSION, piece: newId(), title: '', photo: null, example: false, crop: { left: 0, top: 0, right: 1, bottom: 1 }, how: '', ring: null, near: false, found: '', kept: '', sure: true,
  map: null, colors: [], lost: [], marks: [], hand: steady(kept(HAND)), paper: { white: null, black: null }, set: { ...START }, mine: null, printer: 'u1', baseRoll: 'black', oneColor: false,
});
export const freshColor = () => ({ roll: null });
export const noRolls = () => ({ mine: [], off: [] });

// Projects from the first version had touches where there are slides now, and the
// second one had taps where there is a map of the shapes now.
function upToDate(work) {
  if (work.version === VERSION || work.version === 2) return checkedWork({ ...fresh(), ...work, version: VERSION, set: work.version === 2 ? { ...work.set, laceDepth: START.laceDepth, blobs: START.blobs } : work.set });
  if (work.version !== 1) return null;
  const colors = work.colors.filter(Boolean).map(({ touches = [], ...c }) => ({ ...c, ...(touches.length ? { reads: touches.map((t) => t.level) } : {}) }));
  return checkedWork({ ...fresh(), ...work, version: VERSION, colors, paper: fresh().paper, set: { ...START, ...work.set, laceDepth: START.laceDepth, blobs: START.blobs } });
}

function kept(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }       // private windows and blocked storage
}
function keep(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

// Every change can be taken back, also after a reload. Photos and maps are big, so
// the steps only hold their number.
export class History {
  constructor(saved = kept(PIECE)) {
    const fine = (packed) => { try { return !!JSON.parse(packed)?.version; } catch { return false; } }, steps = (list) => (Array.isArray(list) ? list.filter(fine) : []);
    const usable = Array.isArray(saved?.photos) && fine(saved.now), old = usable ? null : kept(WORK);
    Object.assign(this, { photos: usable ? saved.photos : [], past: usable ? steps(saved.past) : [], next: usable ? steps(saved.next) : [], kind: '', at: 0 });
    this.work = (usable && this.open(saved.now)) || (old && upToDate(old)) || fresh();
    this.now = this.pack(this.work);
  }

  pack(work) {
    const number = (big) => { const at = this.photos.indexOf(big); return at < 0 ? this.photos.push(big) - 1 : at; };
    return JSON.stringify({ ...work, ...(work.mine ? { mine: { ...work.mine, tile: number(work.mine.tile) } } : {}), photo: work.photo ? number(work.photo) : -1, map: work.map ? { ...work.map, runs: number(work.map.runs) } : null, lost: (work.lost || []).map((l) => ({ ...l, runs: number(l.runs) })) });
  }
  open(packed) {
    const work = JSON.parse(packed);
    const whole = (one) => ({ ...one, runs: typeof one.runs === 'number' ? this.photos[one.runs] : one.runs });
    return upToDate({ ...work, mine: work.mine ? { ...work.mine, tile: this.photos[work.mine.tile] } : null, photo: this.photos[work.photo] ?? null, map: work.map ? whole(work.map) : null, lost: (work.lost || []).map(whole) }) || fresh();
  }

  // Call this after a change. Changes of one `kind` close together, like
  // dragging a slider, count as one step. So does one that joins the step before.
  note(work, kind = '', join = false) {
    const packed = this.pack(work), time = Date.now();
    if (packed === this.now) return;
    if (!join && (!kind || kind !== this.kind || time - this.at > 1500)) this.past.push(this.now);
    if (this.past.length > MOST) this.past.shift();
    Object.assign(this, { now: packed, next: [], kind, at: time });
    this.save();
  }
  back() { return this.jump(this.past, this.next); }
  forward() { return this.jump(this.next, this.past); }
  jump(from, to) {
    if (!from.length) return null;
    to.push(this.now);
    this.now = from.pop();
    this.kind = '';
    this.save();
    return this.open(this.now);
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.saveNow(), 250);
  }
  // When the browser's room runs out, the oldest steps aren't saved. Until the
  // page closes they can still be taken back.
  saveNow() {
    clearTimeout(this.timer);
    let ok = false, { past, next } = this;
    for (;;) {
      const all = [...past, this.now, ...next], used = [...new Set(all.flatMap((p) => { const { photo, map, mine, lost = [] } = JSON.parse(p); return [photo, map?.runs, mine?.tile, ...lost.map((l) => l.runs)]; }))].filter((n) => n >= 0), photos = [];
      used.forEach((n) => { photos[n] = this.photos[n]; });
      ok = keep(PIECE, JSON.stringify({ photos: Array.from(photos, (p) => p ?? null), past, now: this.now, next }));
      if (ok || (!past.length && !next.length)) break;
      past = past.slice(Math.ceil(past.length / 2));
      next = [];
    }
    this.saved = ok;
    this.told?.(ok);
    return ok;
  }
}

export function loadRolls() {
  const { mine, off } = { ...noRolls(), ...kept(ROLLS) };
  return { mine: checkedRolls(mine), off: Array.isArray(off) ? off : [] };
}
// A hand stays the same from one piece to the next.
export const keepHand = (hand) => { keep(HAND, JSON.stringify(hand)); return hand; };
export const saveRolls = (rolls) => keep(ROLLS, JSON.stringify(rolls));

export const toFile = (work, rolls, slides = []) => JSON.stringify({ kind: 'art-spectrum', ...work, rolls: rolls.mine, slides }, null, 1);

export function fromFile(text, name) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Problem(`${name} isn't a project saved from this page.`); }
  if (file?.kind !== 'art-spectrum' || !Array.isArray(file.colors) || typeof file.photo !== 'string') throw new Problem(`${name} isn't a project saved from this page.`);
  const { kind, rolls, slides, ...saved } = file, list = (v) => (Array.isArray(v) ? v : []), work = upToDate(saved);
  if (!work) throw new Problem(`${name} was saved by a newer version of this page. Reload the page and open it again.`);
  if (!work.photo) throw new Problem(`The photo in ${name} is damaged, so it can't be opened.`);
  return { work, rolls: checkedRolls(rolls), slides: list(slides) };
}
