// What the page remembers: the piece being worked on with every step back, and
// the rolls someone added. Nothing leaves this browser.

import { Problem } from './bands.js';
import { START } from './sculpture.js';

const WORK = 'art-spectrum-work', PIECE = 'art-spectrum-piece', ROLLS = 'art-spectrum-rolls', VERSION = 2;
const MOST = 80;                // steps back

// Taps, marks and the crop go from 0 to 1 across the whole photo.
export const fresh = () => ({
  version: VERSION, title: '', photo: null, example: false, crop: { left: 0, top: 0, right: 1, bottom: 1 }, smooth: 2, found: '',
  colors: [], outs: [], marks: [], paper: { white: null, black: null }, set: { ...START }, printer: 'u1', baseRoll: 'black', oneColor: false,
});
export const freshColor = (...taps) => ({ taps, roll: null });
export const noRolls = () => ({ mine: [], off: [] });

// Projects from the first version had touches where there are slides now.
function upToDate(work) {
  if (work.version === VERSION) return { ...fresh(), ...work, set: { ...START, ...work.set } };
  if (work.version !== 1) return null;
  const colors = work.colors.map(({ touches = [], ...c }) => ({ ...c, ...(touches.length ? { reads: touches.map((t) => t.level) } : {}) }));
  return { ...fresh(), ...work, version: VERSION, colors, paper: fresh().paper, set: { ...START, blobs: 14, ...work.set } };
}

function kept(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }       // private windows and blocked storage
}
function keep(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

// Every change can be taken back, also after a reload. Photos are big, so the
// steps only hold their number.
export class History {
  constructor(saved = kept(PIECE)) {
    const usable = saved && Array.isArray(saved.photos) && typeof saved.now === 'string';
    const old = usable ? null : kept(WORK);
    Object.assign(this, { photos: [], past: [], next: [], now: '', kind: '', at: 0 }, usable ? saved : {});
    this.work = (usable && upToDate(this.open(this.now))) || (old && upToDate(old)) || fresh();
    this.now = this.pack(this.work);
  }

  pack(work) {
    let photo = work.photo ? this.photos.indexOf(work.photo) : -1;
    if (work.photo && photo < 0) photo = this.photos.push(work.photo) - 1;
    return JSON.stringify({ ...work, photo });
  }
  open(packed) {
    const work = JSON.parse(packed);
    return { ...work, photo: this.photos[work.photo] ?? null };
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
  // When the browser's room runs out, the oldest steps go first.
  saveNow() {
    clearTimeout(this.timer);
    let ok = false;
    for (;;) {
      const all = [...this.past, this.now, ...this.next], used = [...new Set(all.map((p) => JSON.parse(p).photo))].filter((n) => n >= 0), photos = [];
      used.forEach((n) => { photos[n] = this.photos[n]; });
      ok = keep(PIECE, JSON.stringify({ photos: Array.from(photos, (p) => p ?? null), past: this.past, now: this.now, next: this.next }));
      if (ok || (!this.past.length && !this.next.length)) break;
      this.past = this.past.slice(Math.ceil(this.past.length / 2));
      this.next = [];
    }
    this.saved = ok;
    this.told?.(ok);
    return ok;
  }
}

export const loadRolls = () => ({ ...noRolls(), ...kept(ROLLS) });
export const saveRolls = (rolls) => keep(ROLLS, JSON.stringify(rolls));

export const toFile = (work, rolls) => JSON.stringify({ kind: 'art-spectrum', ...work, rolls: rolls.mine }, null, 1);

export function fromFile(text, name) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Problem(`${name} isn't a project saved from this page.`); }
  if (file?.kind !== 'art-spectrum' || !Array.isArray(file.colors) || typeof file.photo !== 'string') throw new Problem(`${name} isn't a project saved from this page.`);
  const { kind, rolls = [], ...saved } = file, work = upToDate(saved);
  if (!work) throw new Problem(`${name} was saved by a newer version of this page. Reload the page and open it again.`);
  return { work, rolls };
}
