// The shelf: every piece someone works on, in the browser's own database, which has far
// more room than its other storage. A photo or a map never changes, so each is written once.

import { newId } from './readings.js';
import { History, keep, kept, upToDate } from './store.js';

const NAME = 'art-spectrum-shelf', PARTS = ['pieces', 'steps', 'big'], WEEK = 7 * 86400e3, TAB = newId();
const LEFT = 'art-spectrum-left', OPEN = 'art-spectrum-open', BEFORE = ['art-spectrum-piece', 'art-spectrum-work'];
const forget = (key) => { try { localStorage.removeItem(key); } catch { /* blocked storage */ } };

// What the row of pieces shows, without opening the piece itself.
const cardOf = ({ work }) => ({
  owns: [work, ...work.views].map((v) => v.piece), title: work.title, thumb: work.thumb, empty: !work.photo, photos: 1 + work.views.length, shapes: work.colors.length, scans: [work, ...work.views].reduce((n, v) => n + v.marks.length, 0),
  looked: !!work.found, rest: work.views.filter((v) => !v.found).length, stamps: [work, ...work.views].map((v) => v.stamp).filter(Boolean),
});

export class Shelf {
  constructor(database) {
    Object.assign(this, { database, cards: new Map(), here: new Map(), lines: new Map(), mine: '', told: () => {}, heard: () => {}, parted: () => {} });
    this.base = this.connect();
    try {
      this.air = new BroadcastChannel('art-spectrum');
      this.air.onmessage = ({ data }) => this.listen(data);
    } catch { this.air = null; }
  }

  // Blocked storage gives no database. Then pieces last until the page closes.
  connect() {
    return new Promise((done, fail) => {
      const ask = (this.database || indexedDB).open(NAME, 1);
      setTimeout(() => fail(new Error('no answer')), 5000);
      ask.onupgradeneeded = () => PARTS.forEach((n) => ask.result.createObjectStore(n));
      ask.onsuccess = () => {
        const base = ask.result;
        base.onversionchange = () => base.close();
        base.onclose = () => { this.base = this.connect(); };
        done(base);
      };
      ask.onerror = () => fail(ask.error);
    }).catch(() => null);
  }

  // Pieces that didn't fit stay in memory, and go in as soon as there is room again.
  get waiting() { return [...this.here.values()].filter((s) => s.dirty && !this.cards.get(s.id)?.gone); }
  async retry() {
    if (this.trying) return;
    this.trying = true;
    for (const steps of this.waiting) if (!(await this.write(steps).catch(() => false))) break;
    this.trying = false;
  }

  // Everything in one go is kept, or nothing of it.
  async run(how, job) {
    const base = await this.base;
    if (!base) return null;
    return new Promise((done, fail) => {
      const work = base.transaction(PARTS, how);
      let answer = null;
      work.oncomplete = () => done(answer);
      work.onabort = () => fail(work.error || new Error('cut off'));
      job(Object.fromEntries(PARTS.map((n) => [n, work.objectStore(n)])), (v) => { answer = v; });
    });
  }
  // One after the other for the same piece, so two changes never cross.
  line(id, job) {
    const next = (this.lines.get(id) || Promise.resolve()).then(job, job);
    this.lines.set(id, next);
    next.catch(() => {}).then(() => { if (this.lines.get(id) === next) this.lines.delete(id); });
    return next;
  }

  async begin() {
    const cards = await this.run('readonly', ({ pieces }, answer) => { pieces.getAll().onsuccess = (e) => answer(e.target.result); }).catch(() => null);
    for (const card of cards || []) if (card?.id) this.cards.set(card.id, card);
    this.keeps = !!(await this.base);
    await this.adopt().catch((problem) => console.error(problem));
    const old = [...this.cards.values()].filter((c) => (c.gone || c.empty) && Date.now() - Math.max(c.gone, c.at) > WEEK).map((c) => c.id);
    if (old.length) this.clear(old).catch(() => {});
  }

  list() { return [...this.cards.values()].filter((c) => !c.gone && !c.empty).sort((a, b) => a.number - b.number); }
  // What someone took off. Photos that went into another piece are still there, so those don't count.
  gone() { return [...this.cards.values()].filter((c) => c.gone && !c.empty && !(c.stamps.length && c.stamps.every((s) => this.has(s)))).sort((a, b) => b.gone - a.gone); }
  has(stamp) { return stamp ? this.list().find((c) => c.stamps.includes(stamp)) : undefined; }
  // Two pieces never share their readings.
  owned(piece) { return [...this.cards.values()].some((c) => c.owns.includes(piece)); }
  nameOf(id) { const card = this.cards.get(id); return card?.title || `Piece ${card?.number || 1}`; }

  // The piece that was open when this page closed, or else the newest one.
  first() {
    const here = (() => { try { return sessionStorage.getItem(OPEN); } catch { return null; } })();
    return [here, kept(OPEN)].find((id) => this.cards.has(id) && !this.cards.get(id).gone) || this.list().sort((a, b) => b.at - a.at)[0]?.id || null;
  }
  opened(id) {
    this.mine = id;
    try { sessionStorage.setItem(OPEN, id); } catch { /* blocked storage */ }
    keep(OPEN, JSON.stringify(id));
  }

  open(id) { return this.line(id, () => this.read(id)); }
  async read(id) {
    if (!(await this.base) || this.here.get(id)?.dirty) return this.here.get(id) || null;       // it didn't fit, so it is only here
    const found = {};
    await this.run('readonly', ({ pieces, steps, big }) => {
      const range = IDBKeyRange.bound([id], [id, []]), get = (name, ask) => { ask.onsuccess = () => { found[name] = ask.result; }; };
      get('card', pieces.get(id));
      get('steps', steps.get(id));
      get('keys', big.getAllKeys(range));
      get('all', big.getAll(range));
    });
    if (!found.steps) return null;
    const big = [], stored = found.keys.map(([, n]) => n);
    stored.forEach((n, i) => { big[n] = found.all[i]; });
    return new History({ id, big, stored, turn: found.card?.turn || 0, ...found.steps });
  }

  // Puts a new piece at the end of the row.
  async add(work) {
    const made = History.of(work);
    await this.write(made);
    return made.id;
  }
  // Changes a piece that isn't open. The open one changes on the page itself.
  change(id, job) {
    return this.line(id, async () => {
      if (this.mine === id) return null;
      const steps = await this.read(id), work = steps && job(steps.work);
      if (!work) return null;
      steps.note(work, '', true);
      await this.write(steps);
      return steps;
    });
  }

  // Soon, because dragging a slider is many changes in a row.
  keep(steps) {
    clearTimeout(steps.timer);
    steps.timer = setTimeout(() => this.write(steps), 250);
  }
  write(steps) {
    clearTimeout(steps.timer);
    steps.writing = (steps.writing || Promise.resolve()).then(async () => {
      if (!steps.dirty) return true;
      steps.busy = true;
      try { return await this.put(steps); } finally { steps.busy = false; }
    });
    return steps.writing;
  }
  async put(steps) {
    const number = this.cards.get(steps.id)?.number || this.free();
    for (let tries = 0; ; tries++) {
      const { id, past, now, next, uses, stored, big } = steps, adds = [...uses].filter((n) => !stored.has(n)), drops = [...stored].filter((n) => !uses.has(n));
      const card = { gone: 0, ...this.cards.get(id), ...cardOf(steps), ...(this.mine === id ? { gone: 0 } : {}), id, number, at: Date.now(), tab: TAB, turn: steps.turn + 1 };
      steps.dirty = false;
      this.cards.set(id, card);
      if (!(await this.base)) { this.here.set(id, steps); this.told(false); return false; }
      try {
        const clash = await this.run('readwrite', (all, answer) => {
          all.pieces.get(id).onsuccess = ({ target: { result: old } }) => {
            if (old && old.turn !== steps.turn && old.tab !== TAB) { answer(old); return; }
            for (const n of adds) all.big.put(big[n], [id, n]);
            for (const n of drops) all.big.delete([id, n]);
            all.steps.put({ past, now, next }, id);
            all.pieces.put(card, id);
          };
        });
        if (clash) { this.part(steps, clash); continue; }
      } catch (problem) {
        const full = problem?.name === 'QuotaExceededError', old = this.gone().map((c) => c.id).filter((one) => one !== id && !this.here.has(one));
        if (full && old.length) { await this.lift(old).catch(() => {}); continue; }
        if (full && steps.shorten()) continue;
        if (!full && !tries) { this.base = this.connect(); continue; }      // the connection can get lost
        if (!full) console.error(problem);
        steps.dirty = true;
        this.here.set(id, steps);
        this.told(false, full);
        return false;
      }
      steps.turn = card.turn;
      this.here.delete(id);
      adds.forEach((n) => stored.add(n));
      const still = steps.uses;
      drops.forEach((n) => { stored.delete(n); if (!still.has(n)) big[n] = null; });
      this.air?.postMessage({ id, tab: TAB });
      this.told(!this.waiting.length, true);
      if (this.waiting.length) this.retry();
      return true;
    }
  }
  free() { return 1 + Math.max(0, ...this.list().map((c) => c.number)); }
  // Another tab changed this piece too. Both are kept: this tab goes on with a copy.
  part(steps, theirs) {
    this.cards.set(theirs.id, theirs);
    const open = this.mine === steps.id;
    Object.assign(steps, { id: newId(), turn: 0, stored: new Set(), dirty: true });
    if (open) this.opened(steps.id);
    this.parted(steps);
  }
  async listen({ id, tab }) {
    if (tab === TAB) return;
    const card = await this.run('readonly', ({ pieces }, answer) => { pieces.get(id).onsuccess = (e) => answer(e.target.result); }).catch(() => null);
    if (card) this.cards.set(id, card); else this.cards.delete(id);
    this.heard(id);
  }

  // Pieces someone takes off stay for a week, so that can be undone.
  async mark(ids, gone) {
    for (const id of ids) {
      const card = this.cards.get(id), taken = !gone && card?.gone && this.list().some((c) => c.number === card.number);
      if (card) this.cards.set(id, { ...card, gone, number: taken ? this.free() : card.number });
    }
    await this.run('readwrite', ({ pieces }) => { for (const id of ids) pieces.get(id).onsuccess = ({ target: { result: old } }) => { if (old) pieces.put({ ...old, gone, number: this.cards.get(id)?.number || old.number }, id); }; }).catch((problem) => console.error(problem));
    for (const id of ids) this.air?.postMessage({ id, tab: TAB });
  }
  async take(ids) { await this.mark(ids, Date.now()); this.retry(); }
  async bring(ids) { await this.mark(ids, 0); this.retry(); }
  // Makes room. What someone took off stays in memory, so it can still come back today.
  async lift(ids) {
    for (const id of ids) {
      const steps = !this.here.has(id) && await this.read(id), card = this.cards.get(id);
      if (steps) this.here.set(id, Object.assign(steps, { turn: 0, stored: new Set(), dirty: true }));
      await this.clear([id], true);
      if (card) this.cards.set(id, card);
    }
  }
  async clear(ids, keepHere = false) {
    for (const id of ids) { this.cards.delete(id); if (!keepHere) this.here.delete(id); }
    await this.run('readwrite', ({ pieces, steps, big }) => { for (const id of ids) { pieces.delete(id); steps.delete(id); big.delete(IDBKeyRange.bound([id], [id, []])); } });
  }

  // The page is closing and the database may not finish in time. The simple storage does,
  // so the last change goes there, and `adopt` puts it in its place the next time. That also
  // goes for a change that is being written right now, because closing cuts it off.
  leave(steps) {
    if (!(steps?.dirty || steps?.busy) || !steps.work.photo) return true;
    const { id, turn, past, now, next } = steps, big = (uses) => Object.fromEntries([...uses].filter((n) => !steps.stored.has(n)).map((n) => [n, steps.big[n]]));
    return keep(LEFT, JSON.stringify({ id, turn, tab: TAB, past, now, next, big: big(steps.uses) })) || keep(LEFT, JSON.stringify({ id, turn, tab: TAB, now, big: big(now.uses) }));
  }
  // The browser can bring a closed page back to life, for example with its Back button. Then the
  // page goes on by itself, and its last change must not come back later on top of newer ones.
  back(steps) { forget(LEFT); return this.write(steps); }
  async adopt() {
    const left = kept(LEFT);
    forget(LEFT);
    if (left?.now?.packed) {
      const steps = (this.cards.has(left.id) && await this.read(left.id)) || new History({ id: left.id }), card = this.cards.get(left.id);
      const mine = !card || card.turn === left.turn || card.tab === left.tab;
      const wentOn = card?.tab === left.tab && card.turn > left.turn + 1;
      if (!wentOn && steps.now.packed !== left.now.packed) {
        for (const [n, long] of Object.entries(left.big || {})) steps.big[n] = long;
        const work = steps.open(left.now);
        if (work.photo) {
          if (left.past && left.next) Object.assign(steps, { work, past: left.past, now: left.now, next: left.next, dirty: true }); else steps.note(work);
          if (!mine) Object.assign(steps, { id: newId(), turn: 0, stored: new Set() });
          await this.write(steps);
        }
      }
    }
    // Before there was a shelf, one piece sat in the simple storage. It moves over once.
    const [piece, older] = BEFORE.map(kept), step = (packed) => { try { const { photo, map, mine, lost = [] } = JSON.parse(packed); return { packed, at: 0, uses: [...new Set([photo, map?.runs, mine?.tile, ...lost.map((l) => l.runs)])].filter((n) => n >= 0) }; } catch { return null; } };
    const steps = piece?.now && Array.isArray(piece.photos) ? new History({ big: piece.photos, now: step(piece.now), past: [].concat(piece.past || []).map(step).filter(Boolean), next: [].concat(piece.next || []).map(step).filter(Boolean) }) : older?.photo && upToDate(older) ? History.of(upToDate(older)) : null;
    let same = false;
    for (const card of steps ? [...this.cards.values()].filter((c) => c.owns.includes(steps.work.piece)) : []) same ||= JSON.stringify((await this.read(card.id))?.work) === JSON.stringify(steps.work);
    if (steps?.work.photo && !same) {
      steps.dirty = true;
      if (!(await this.write(steps))) return;
    }
    BEFORE.forEach(forget);
  }
}
