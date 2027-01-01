// The helpers that do the heavy work, so the page never freezes. One that crashes or gets
// stopped is replaced by a new one, and the page goes on.

import { Problem } from './bands.js';

export class Stopped extends Problem {}

export class Helper {
  // `fresh` is called when a new one took over, because it knows nothing of what came before.
  constructor(name, fresh = () => {}) {
    Object.assign(this, { name, fresh, line: [], job: null, asked: 0, falls: 0 });
    this.begin();
  }
  get busy() { return !!this.job || this.line.length > 0; }

  begin() {
    const worker = new Worker('js/worker.js', { type: 'module', name: this.name });
    this.worker = worker;
    worker.onmessage = ({ data: { id, answer, problem, known, now } }) => {
      if (worker !== this.worker || id !== this.job?.id) return;
      const one = this.job;
      if (now) { one.now?.(now); return; }
      this.job = null;
      if (problem && !known) { this.fell(new Error(problem), one); return; }
      if (problem) one.fail(new Problem(problem)); else { this.falls = 0; one.done(answer); }
      this.next();
    };
    worker.onerror = () => { if (worker === this.worker) this.fell(new Problem("The part of the page that makes shapes didn't load. Check the internet and reload the page."), this.job); };
  }

  // One job at a time, in order. `now` hears how far along it is. A job whose `stale` says
  // that nobody waits for it any more is skipped, and the answer is null.
  ask(job, plan, { now, stale } = {}) {
    return new Promise((done, fail) => { this.line.push({ job, plan, now, stale, done, fail }); this.next(); });
  }
  next() {
    while (!this.job && this.line.length) {
      const one = this.line.shift();
      if (one.stale?.()) { one.done(null); continue; }
      if (!this.worker) this.begin();
      this.job = Object.assign(one, { id: ++this.asked });
      try { this.worker.postMessage({ id: one.id, job: one.job, plan: one.plan }); } catch (problem) { this.job = null; one.fail(problem); }
    }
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
