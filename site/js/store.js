// What a piece of art is made of, every step back, and the rolls someone added.
// Nothing leaves this browser.

import { Problem } from './bands.js';
import { checkedRolls, checkedWork, steady } from './checked.js';
import { newId } from './readings.js';
import { START } from './sculpture.js';

const ROLLS = 'art-spectrum-rolls', HAND = 'art-spectrum-hand', VERSION = 3;
const MOST = 80;                // steps back

// What belongs to one photo. A piece can have more photos of the same art, and each of
// those keeps all of this for itself. Marks, the crop and the line around the art go from
// 0 to 1 across the whole photo. `map` says which shape each spot of the crop belongs to,
// `lost` holds the colors that went into another shape, and `how` what the photo shows: a
// 'piece' in a room, the 'whole' picture, or '' to let the page decide. `kept` is what it
// chose, `advice` what it said about the photo and `hint` what it said about the file.
// `stamp` tells one photo file from another. `looks` are the colors it found and how much of
// the art each one covers, and `helped` says that another photo brought a color back.
const freshView = () => ({
  piece: newId(), photo: null, thumb: '', stamp: '', example: false, crop: { left: 0, top: 0, right: 1, bottom: 1 }, how: '', ring: null, near: false, found: '', kept: '', sure: true, advice: '', hint: '',
  map: null, colors: [], lost: [], looks: [], helped: false, marks: [],
});
export const viewOf = (work) => Object.fromEntries(Object.keys(freshView()).map((key) => [key, work[key]]));

// `mine` is a pattern somebody drew, kept as letters. `views` are the other photos, and
// `picked` says who chose the one in use: the 'page', a 'hand', or nobody yet.
// `hand` is how much the light jumps when this hand slides over something smooth.
export const fresh = () => ({
  version: VERSION, title: '', ...freshView(), views: [], picked: '',
  hand: handNow(), paper: { white: null, black: null }, set: { ...START }, mine: null, printer: 'u1', baseRoll: 'black', oneColor: false,
});
export const freshColor = () => ({ roll: null });
export const noRolls = () => ({ mine: [], off: [] });

// Something somebody did, which should not go away when they pick another photo.
export const touched = (work) => !!(work.title || work.marks.length || work.views.length || work.mine || work.ring || work.found === 'by hand' || work.oneColor || work.colors.some((c) => c.roll || c.name || c.mine) || JSON.stringify(work.set) !== JSON.stringify(START));

// Projects from the first version had touches where there are slides now, and the
// second one had taps where there is a map of the shapes now.
export function upToDate(work) {
  if (work.version === VERSION || work.version === 2) return checkedWork({ ...fresh(), ...work, version: VERSION, set: work.version === 2 ? { ...work.set, laceDepth: START.laceDepth, blobs: START.blobs } : work.set });
  if (work.version !== 1) return null;
  const colors = work.colors.filter(Boolean).map(({ touches = [], ...c }) => ({ ...c, ...(touches.length ? { reads: touches.map((t) => t.level) } : {}) }));
  return checkedWork({ ...fresh(), ...work, version: VERSION, colors, paper: fresh().paper, set: { ...START, ...work.set, laceDepth: START.laceDepth, blobs: START.blobs } });
}

export function kept(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }       // private windows and blocked storage
}
export function keep(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

// Hands every long string in a piece to `swap`: its photos, the maps of their shapes and a pattern.
function swapBig(work, swap) {
  const map = (m) => (m ? { ...m, runs: swap(m.runs) } : null), view = (v) => ({ ...v, photo: swap(v.photo), map: map(v.map), lost: (v.lost || []).map(map) });
  return { ...view(work), views: (work.views || []).map(view), mine: work.mine ? { ...work.mine, tile: swap(work.mine.tile) } : null };
}

// Every change can be taken back, also after a reload. Photos and maps are big, so the
// steps only hold their number in `big`. `at` is when a step was made.
export class History {
  constructor({ id = newId(), big = [], past = [], now = null, next = [], turn = 0, stored = [] } = {}) {
    const fine = (step) => { try { return !!JSON.parse(step.packed)?.version; } catch { return false; } }, steps = (list) => (Array.isArray(list) ? list.filter(fine) : []);
    const usable = Array.isArray(big) && fine(now);
    Object.assign(this, { id, turn, stored: new Set(stored), big: usable ? big : [], past: usable ? steps(past) : [], next: usable ? steps(next) : [], kind: '', dirty: false, busy: false });
    this.work = (usable && this.open(now)) || fresh();
    this.now = usable ? now : this.pack(this.work, 0);
  }
  // A piece that has just been made, with nothing to go back to.
  static of(work, id) {
    const made = new History({ id });
    made.work = work;
    made.now = made.pack(work);
    made.dirty = true;
    return made;
  }

  pack(work, at = Date.now()) {
    const uses = new Set(), number = (long) => { if (typeof long !== 'string') return -1; let n = this.big.indexOf(long); if (n < 0) n = this.big.push(long) - 1; uses.add(n); return n; };
    return { packed: JSON.stringify(swapBig(work, number)), uses: [...uses], at };
  }
  open({ packed }) {
    return upToDate(swapBig(JSON.parse(packed), (v) => (typeof v === 'number' ? this.big[v] ?? null : v))) || fresh();
  }
  get uses() { return new Set([...this.past, this.now, ...this.next].flatMap((step) => step.uses)); }

  // Call this after a change. Changes of one `kind` close together, like
  // dragging a slider, count as one step. What the page finds by itself joins the step before.
  note(work, kind = '', join = false) {
    const step = this.pack(work);
    this.work = work;
    if (step.packed === this.now.packed) return false;
    if (!join && (!kind || kind !== this.kind || step.at - this.last > 1500)) this.past.push(this.now);
    if (this.past.length > MOST) this.past.shift();
    this.last = step.at;
    if (join) step.at = this.now.at;
    Object.assign(this, { now: step, next: join ? this.next : [], kind, dirty: true });
    return true;
  }
  back() { return this.jump(this.past, this.next); }
  forward() { return this.jump(this.next, this.past); }
  jump(from, to) {
    if (!from.length) return null;
    to.push(this.now);
    this.now = from.pop();
    Object.assign(this, { kind: '', dirty: true });
    return this.open(this.now);
  }
  // With little room left, the oldest steps go first.
  shorten() {
    if (!this.past.length && !this.next.length) return false;
    Object.assign(this, { past: this.past.slice(Math.ceil(this.past.length / 2)), next: [] });
    return true;
  }
}

export function loadRolls() {
  const { mine, off } = { ...noRolls(), ...kept(ROLLS) };
  return { mine: checkedRolls(mine), off: Array.isArray(off) ? off : [] };
}
// A hand stays the same from one piece to the next, until someone starts over.
export const handNow = () => steady(kept(HAND));
export const keepHand = (hand) => { keep(HAND, JSON.stringify(hand)); return hand; };
export const saveRolls = (rolls) => keep(ROLLS, JSON.stringify(rolls));

// A project holds one piece, or all of them. In parts, because many photos make a long file.
export const toFile = (work, rolls, slides = []) => JSON.stringify({ kind: 'art-spectrum', ...work, rolls: rolls.mine, slides }, null, 1);
export const allToFile = (pieces, rolls) => (pieces.length === 1 ? [toFile(pieces[0].work, rolls, pieces[0].slides)]
  : [`{"kind":"art-spectrum","version":${VERSION},"rolls":${JSON.stringify(rolls.mine)},"pieces":[`, ...pieces.flatMap(({ work, slides }, i) => [i ? ',' : '', JSON.stringify({ ...work, slides })]), ']}']);

export function fromFile(text, name) {
  const no = () => new Problem(`${name} isn't a project saved from this page, or part of it is missing. Choose the file that Save project made.`), list = (v) => (Array.isArray(v) ? v : []);
  let file;
  try { file = JSON.parse(text); } catch { throw no(); }
  const saved = file?.kind !== 'art-spectrum' ? [] : Array.isArray(file.pieces) ? file.pieces : [file];
  if (!saved.length) throw no();
  const pieces = [], wrong = [];
  for (const one of saved) {
    try {
      if (!Array.isArray(one?.colors) || typeof one.photo !== 'string') throw no();
      const { kind, rolls, slides, ...rest } = one, work = upToDate(rest);
      if (!work) throw new Problem(`${name} was saved by a newer version of this page. Reload the page and open it again.`);
      if (!work.photo) throw new Problem(`The photo in ${name} is damaged, so it can't be opened. Try an older copy of the project, or start with the photo again.`);
      pieces.push({ work, slides: list(slides) });
    } catch (problem) { wrong.push(problem); }
  }
  if (!pieces.length) throw wrong[0];
  return { pieces, left: wrong.length, rolls: checkedRolls(file.rolls) };
}
