// The helpers beside the page: one that breaks, or never arrives, is replaced, and its job isn't lost.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Helper } from '../site/js/crew.js';
import { VERSION } from '../site/js/version.js';

// A helper that does nothing by itself.
function pretendHelpers(t) {
  const all = [];
  globalThis.Worker = class { constructor() { Object.assign(this, { jobs: [], gone: false }); all.push(this); } postMessage(job) { this.jobs.push(job); } terminate() { this.gone = true; } says(data) { this.onmessage({ data }); } hello() { this.says({ version: VERSION }); } };
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => { delete globalThis.Worker; });
  return all;
}

test('a helper that never arrives is replaced, and the new one does the job', async (t) => {
  const all = pretendHelpers(t), helper = new Helper('one'), answer = helper.ask('look', { size: 1 });
  t.mock.timers.tick(19000);
  assert.equal(all.length, 1, 'a slow internet gets some time');
  t.mock.timers.tick(1000);
  assert.deepEqual(all.map((w) => w.gone), [true, false]);
  assert.deepEqual(all[1].jobs.map(({ job, plan }) => [job, plan]), [['look', { size: 1 }]]);
  all[1].hello();
  all[0].onmessage({ data: { id: all[0].jobs[0].id, answer: 'from the lost one' } });
  all[1].says({ id: all[1].jobs[0].id, answer: 'done' });
  assert.equal(await answer, 'done');
});

test('when none arrives the page says so, and tries again with the next job', async (t) => {
  const all = pretendHelpers(t), helper = new Helper('one'), answer = helper.ask('look', {});
  t.mock.timers.tick(20000);
  t.mock.timers.tick(39000);
  assert.equal(all.length, 2, 'the second one gets twice as long');
  t.mock.timers.tick(1000);
  await assert.rejects(answer, /didn't load. Check the internet and reload the page/);
  const next = helper.ask('look', {}), last = all.at(-1);
  assert.equal(last.gone, false);
  last.hello();
  last.says({ id: last.jobs[0].id, answer: 'there again' });
  assert.equal(await next, 'there again');
});

test('a helper that is there gets all the time it needs', async (t) => {
  const all = pretendHelpers(t), helper = new Helper('one'), answer = helper.ask('files', {});
  all[0].hello();
  t.mock.timers.tick(600000);
  assert.equal(all.length, 1);
  all[0].says({ id: all[0].jobs[0].id, answer: 'big files' });
  assert.equal(await answer, 'big files');
});

test('a helper that breaks is replaced too, and a job that breaks two of them fails', async (t) => {
  const all = pretendHelpers(t), helper = new Helper('one'), answer = helper.ask('look', {}), after = helper.ask('next', {});
  all[0].hello();
  all[0].onerror();
  all[1].hello();
  all[1].says({ id: all[1].jobs[0].id, problem: 'out of memory' });
  await assert.rejects(answer, /out of memory/);
  assert.equal(all[2].jobs[0].job, 'next');
  all[2].hello();
  all[2].says({ id: all[2].jobs[0].id, answer: 'goes on' });
  assert.equal(await after, 'goes on');
});
