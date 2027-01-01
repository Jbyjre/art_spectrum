// Every slide exactly as the Pico sent it, kept in this browser. The dips are
// worked out from these, so a better way to do that can use old slides too.

import { BAND_NAMES } from './bands.js';
import { judge, parseSample } from './rub.js';

const MOST = 400;               // slides kept, about 8 MB
let made = 0;
export const newId = () => `${Date.now().toString(36)}-${(++made).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// `about` says where the slide was: piece, name, from and to.
export const slideOf = (samples, said, link, about) => ({
  id: newId(), when: new Date().toISOString(), kept: said.ok, said: said.words, exposure: link.exposure, lamps: link.lamps || 0, pico: link.about || {}, ...about,
  air: samples.filter((s) => s.air).map((s) => s.n), lines: samples.map((s) => s.line).join('\n'),
});
export function samplesOf({ lines, exposure, air = [] }) {
  const up = new Set(air);
  return lines.split('\n').map((l) => parseSample(l, exposure)).filter(Boolean).map((s) => (up.has(s.n) ? { ...s, air: true } : s));
}

// Quotes what needs it, and keeps a name that starts like a formula from being one.
function cell(v) {
  const words = /^[=+@-]\D/.test(v) ? `'${v}` : String(v);
  return /[",\r\n]/.test(words) ? `"${words.replaceAll('"', '""')}"` : words;
}
const row = (...cells) => cells.map(cell).join(',');
const spot = (p) => (p ? p.map((v) => `${Math.round(100 * v)}%`).join(' ') : '');

// A spreadsheet with one line for each reading, then one for each slide.
export function toCsv(slides) {
  const out = [row('slide', 'name', 'part', 'reading', 'ms', 'LEDs', 'gain step', 'exposure ms', ...BAND_NAMES, 'clear', 'near infrared', 'too bright')], end = ['', row('slide', 'name', 'when', 'used', 'light jump %', 'room light %', 'seconds', 'from', 'to', 'lamp blinks', 'board', 'said')];
  slides.forEach((slide, i) => {
    const samples = samplesOf(slide), { span: [start, stop] = [-1, Infinity], swing, room, long } = judge(samples), pc = (v) => (v === undefined ? '' : (100 * v).toFixed(1));
    for (const s of samples) {
      const counts = s.line.split(' ').slice(6), none = ['', '', '', ''], bands = s.half ? [...none, ...counts.slice(0, 4)] : [...counts.slice(0, 4), ...none];
      out.push(row(i + 1, slide.name, s.air ? 'lifted' : s.ms < start ? 'landing' : s.ms > stop ? 'lifting' : 'sliding', s.n, s.ms, s.lit ? 'on' : 'off', s.gain, slide.exposure, ...bands, counts[4], counts[5], s.flooded ? 'yes' : ''));
    }
    end.push(row(i + 1, slide.name, slide.when, slide.kept ? 'yes' : 'no', pc(swing), pc(room), long?.toFixed(2) ?? '', spot(slide.from), spot(slide.to), slide.lamps || '', slide.pico.board || '', slide.said));
  });
  return [...out, ...end].join('\r\n');
}

const sound = (s) => !!s && typeof s.id === 'string' && typeof s.lines === 'string' && Number.isFinite(s.exposure);

// Uses the browser's database, which has far more room than its other storage.
// When that is blocked, slides last until the page is closed.
export class Readings {
  constructor(database) {
    this.here = new Map();
    this.open = new Promise((done, fail) => {
      const ask = (database || indexedDB).open('art-spectrum', 1);     // even asking for it can fail
      ask.onupgradeneeded = () => ask.result.createObjectStore('slides', { keyPath: 'id' });
      ask.onsuccess = () => done(ask.result);
      ask.onerror = () => fail(ask.error);
    }).catch(() => null);
  }

  async run(how, job) {
    const base = await this.open;
    if (!base) return null;
    return new Promise((done) => {
      try {
        const work = base.transaction('slides', how), ask = job(work.objectStore('slides'));
        work.oncomplete = () => done(ask?.result ?? null);
        work.onerror = work.onabort = () => done(null);
      } catch { done(null); }
    });
  }

  async add(...slides) {
    const good = slides.filter(sound).map((s) => ({ name: 'slide', when: '', said: '', kept: true, ...s, air: Array.isArray(s.air) ? s.air : [], pico: s.pico || {} }));
    good.forEach((s) => this.here.set(s.id, s));
    await this.run('readwrite', (all) => { good.forEach((s) => all.put(s)); });
    const ids = await this.run('readonly', (all) => all.getAllKeys());
    if (ids?.length > MOST) await this.run('readwrite', (all) => { ids.sort().slice(0, ids.length - MOST).forEach((id) => all.delete(id)); });
  }
  // The slides of one piece, oldest first.
  async of(piece) {
    const kept = (await this.run('readonly', (all) => all.getAll())) || [], both = new Map([...kept, ...this.here.values()].map((s) => [s.id, s]));
    return [...both.values()].filter((s) => s.piece === piece).sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : 0));
  }
}
