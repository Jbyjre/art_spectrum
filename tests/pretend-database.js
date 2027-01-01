// The browser's own database, rebuilt in memory for the tests. It can be full, slow or
// blocked, and several "tabs" can use the same one.

const rank = (v) => (Array.isArray(v) ? 3 : typeof v === 'string' ? 2 : 1);
export function compare(a, b) {
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (!Array.isArray(a)) return a < b ? -1 : a > b ? 1 : 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) { const d = compare(a[i], b[i]); if (d) return d; }
  return a.length - b.length;
}
globalThis.IDBKeyRange ??= { bound: (low, high) => ({ low, high }) };
const fits = (key, want) => want === undefined || (want && typeof want === 'object' && 'low' in want ? compare(key, want.low) >= 0 && compare(key, want.high) <= 0 : compare(key, want) === 0);

// `room` is how many letters fit. `broken` makes the next transactions fail.
export class PretendDatabase {
  constructor({ room = Infinity } = {}) { Object.assign(this, { room, broken: 0, bases: new Map(), writes: 0 }); }
  size() { let n = 0; for (const stores of this.bases.values()) for (const { rows } of stores.values()) for (const [key, v] of rows) n += key.length + v.length; return n; }

  open(name) {
    const ask = {}, made = this.bases.has(name);
    setImmediate(() => {
      if (!made) this.bases.set(name, new Map());
      const stores = this.bases.get(name);
      ask.result = {
        close() {},
        createObjectStore: (store, { keyPath } = {}) => { stores.set(store, { keyPath, rows: new Map(), indexes: {} }); return { createIndex: (index, path) => { stores.get(store).indexes[index] = path; } }; },
        transaction: (names, how) => this.transaction(stores, how),
      };
      if (!made) ask.onupgradeneeded?.({ target: ask });
      ask.onsuccess?.({ target: ask });
    });
    return ask;
  }

  transaction(stores, how) {
    const before = new Map([...stores].map(([name, s]) => [name, new Map(s.rows)])), todo = [], work = { error: null }, all = this;
    const stop = (error) => { for (const [name, rows] of before) stores.get(name).rows = rows; work.error = error; work.over = true; setImmediate(() => (work.onabort ?? work.onerror)?.({ target: work })); };
    const later = (job) => { if (work.over) throw new Error('the transaction is over'); const ask = {}; todo.push(() => { ask.result = job(); ask.onsuccess?.({ target: ask }); }); return ask; };
    const keysOf = (s, want) => [...s.rows.keys()].map((k) => JSON.parse(k)).sort(compare).filter((k) => fits(k, want));
    work.objectStore = (name) => {
      const s = stores.get(name), read = (k) => { const v = s.rows.get(JSON.stringify(k)); return v === undefined ? undefined : JSON.parse(v); };
      return {
        get: (key) => later(() => read(key)), getAll: (want) => later(() => keysOf(s, want).map(read)), getAllKeys: (want) => later(() => keysOf(s, want)), count: () => later(() => s.rows.size),
        put: (v, key) => { const copy = JSON.stringify(v), k = s.keyPath ? v[s.keyPath] : key; if (how !== 'readwrite') throw new Error('read only'); return later(() => { s.rows.set(JSON.stringify(k), copy); all.writes++; }); },
        delete: (want) => later(() => { for (const k of keysOf(s, want)) s.rows.delete(JSON.stringify(k)); }), clear: () => later(() => s.rows.clear()),
        index: (index) => ({ getAll: (want) => later(() => keysOf(s).map(read).filter((v) => compare(v[s.indexes[index]], want) === 0)) }),
      };
    };
    const step = () => {
      const job = todo.shift();
      if (job) { job(); setImmediate(step); return; }
      if (how === 'readwrite' && this.broken > 0) { this.broken--; stop(new Error('the disk went away')); return; }
      if (how === 'readwrite' && this.size() > this.room) { stop(Object.assign(new Error('full'), { name: 'QuotaExceededError' })); return; }
      work.over = true;
      setImmediate(() => work.oncomplete?.({ target: work }));
    };
    setImmediate(step);
    return work;
  }
}

// Blocks nothing, and can be full as well.
export function pretendStorage(box = {}, room = Infinity) {
  return { box, getItem: (k) => box[k] ?? null, setItem: (k, v) => { if (v.length > room) throw new Error('full'); box[k] = String(v); }, removeItem: (k) => { delete box[k]; } };
}
// Runs a job with this storage in the place of the browser's own.
export async function withStorage(storage, job) {
  const names = ['localStorage', 'sessionStorage'], old = names.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'sessionStorage', { value: pretendStorage(), configurable: true, writable: true });
  try { return await job(storage); } finally { names.forEach((n, i) => { if (old[i]) Object.defineProperty(globalThis, n, old[i]); else delete globalThis[n]; }); }
}
let tabs = 0;
// A tab has its own copy of the page's code, like in a browser.
export async function newTab(database) {
  const { Shelf } = await import(`../site/js/shelf.js?tab=${++tabs}`), shelf = new Shelf(database);
  shelf.air?.unref?.();       // an open channel would keep the tests from ending
  await shelf.begin();
  return shelf;
}
