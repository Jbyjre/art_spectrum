// The helpers that do the heavy work, so the page never freezes. One that crashes or gets
// stopped is replaced by a new one, and the page goes on.

import { Problem } from './bands.js';
import { VERSION } from './version.js';

export class Stopped extends Problem {}

// How long a helper gets to say that it's here. Every next one gets twice as long, for a slow internet.
const ON_ITS_WAY = 20000, NOT_HERE = "The part of the page that makes shapes didn't load. Check the internet and reload the page.";

export class Helper {
  // `fresh` is called when a new one took over, because it knows nothing of what came before.
  // One with `rest` goes away when it had nothing to do for that long, to give its memory
  // back, and comes again for the next job. One that is `late` only starts with its first job.
  constructor(name, { fresh = () => {}, rest = 0, late = false } = {}) {
    Object.assign(this, { name, fresh, rest, line: [], job: null, asked: 0, falls: 0 });
    if (!late) this.begin();
  }
  get busy() { return !!this.job || this.line.length > 0; }

  begin() {
    const worker = new Worker('js/worker.js', { type: 'module', name: this.name });
    this.worker = worker;
    let here = false;
    setTimeout(() => { if (!here && worker === this.worker) this.fell(new Problem(NOT_HERE), this.job); }, ON_ITS_WAY * 2 ** this.falls);
    worker.onmessage = ({ data: { id, answer, problem, known, now, version } }) => {
      if (worker !== this.worker) return;
      if (version) { here = true; this.old = version !== VERSION; return; }
      if (!this.job || id !== this.job.id) return;
      const one = this.job;
      if (now) { one.now?.(now); return; }
      this.job = null;
      if (this.old) { one.fail(new Problem('The page got an update while it was open. Reload it to go on. Everything is saved.')); this.next(); return; }
      if (problem && !known) { this.fell(new Error(problem), one); return; }
      if (problem) one.fail(new Problem(problem)); else { this.falls = 0; one.done(answer); }
      this.next();
    };
    worker.onerror = () => { if (worker === this.worker) this.fell(new Problem(NOT_HERE), this.job); };
  }

  // One job at a time, in order, or `first` when someone is waiting for it. `now` hears how
  // far along it is. A job whose `stale` says that nobody needs it any more is skipped, and
  // the answer is null.
  ask(job, plan, { now, stale, first } = {}) {
    return new Promise((done, fail) => { this.line[first ? 'unshift' : 'push']({ job, plan, now, stale, done, fail }); this.next(); });
  }
  next() {
    while (!this.job && this.line.length) {
      const one = this.line.shift();
      if (one.stale?.()) { one.done(null); continue; }
      if (!this.worker) this.begin();
      this.job = Object.assign(one, { id: ++this.asked });
      try { this.worker.postMessage({ id: one.id, job: one.job, plan: one.plan }); } catch (problem) { this.job = null; one.fail(problem); }
    }
    // Coming back needs the files again, so without a copy of those it stays.
    clearTimeout(this.idle);
    if (this.rest && !this.job && this.worker && navigator.serviceWorker?.controller) this.idle = setTimeout(() => this.end(), this.rest);
  }

  // Something broke that shouldn't have, most often for lack of memory. A new helper gets to
  // try the job once more. When that breaks too, the page says so and goes on with the next one.
  fell(problem, one) {
    const again = one && !one.tried;
    this.end();
    if (++this.falls > 2) { const all = [one, ...this.line].filter(Boolean); this.line = []; all.forEach(({ fail }) => fail(problem)); return; }
    if (again) this.line.unshift(Object.assign(one, { tried: true })); else one?.fail(problem);
    this.begin();
    this.next();
  }
  // Nothing can stop a helper halfway, so it goes and a new one comes.
  stop(words = 'Stopped.') {
    const all = [this.job, ...this.line].filter(Boolean);
    this.line = [];
    this.end();
    this.begin();
    all.forEach(({ fail }) => fail(new Stopped(words)));
  }
  end() {
    this.worker?.terminate();
    Object.assign(this, { worker: null, job: null });
    this.fresh();
  }
}
