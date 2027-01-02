// The copy of the page for when there is no internet has to have every file in it.

import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const SITE = new URL('../site/', import.meta.url);

test('every file the page needs is in the copy, and nothing that is gone', async () => {
  const code = await readFile(new URL('sw.js', SITE), 'utf8'), asked = [], waits = [], self = { addEventListener(name, job) { if (name === 'install') job({ waitUntil: (p) => waits.push(p) }); }, skipWaiting() { throw new Error('the browser loses requests when a new one pushes the old one aside'); } };
  runInNewContext(code, { self, URL, Response, caches: { open: async () => ({ put: async () => {} }) }, fetch: async (file) => { asked.push(file); return { ok: true }; } });
  await Promise.all(waits);
  const have = (await readdir(SITE, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => `${f.parentPath ?? f.path}/${f.name}`.slice(SITE.pathname.length).replace(/^\//, ''));
  // Licenses, the picture for links, the note for the web host and the file itself are not for the page.
  const need = have.filter((f) => !/LICENSE|OFL\.txt|preview\.png|^_headers$|^sw\.js$/.test(f)).map((f) => (f === 'index.html' ? './' : f));
  assert.deepEqual(asked.filter((f) => f !== 'test').sort(), need.sort());      // the live page answers to test, without .html
});

// The file in a pretend browser: what the internet says to each request, what is in the copies, and a clock.
async function offline(internet, copies = {}) {
  const jobs = {}, kept = [], asked = [], timers = [];
  let now = 0;
  const box = { put: async (name, answer) => { kept.push([name, await answer.text()]); } };
  runInNewContext(await readFile(new URL('sw.js', SITE), 'utf8'), {
    URL, Response, Promise, self: { location: { origin: 'https://art.test' }, addEventListener(name, job) { jobs[name] = job; } }, Date: { now: () => now },
    setTimeout: (job, time, ...more) => { timers.push({ at: now + time, go: () => job(...more) }); },
    caches: { open: async () => box, match: async ({ url }) => copies[new URL(url).pathname]?.clone() },
    fetch: (request) => { asked.push(new URL(request.url).pathname); return internet(request); },
  });
  const settled = () => new Promise((done) => setImmediate(done));
  return {
    kept, asked,
    ask(path, mode = 'cors') { let answer; const waits = []; jobs.fetch({ request: { method: 'GET', mode, url: `https://art.test${path}` }, respondWith: (a) => { answer = a; }, waitUntil: (w) => waits.push(w) }); answer.catch(() => {}); return { text: async () => (await answer).text(), fails: () => assert.rejects(answer), waits }; },
    async wait(time) { await settled(); now += time; for (const one of timers.splice(0)) if (one.at <= now) one.go(); else timers.push(one); await settled(); },
  };
}
const file = (words, etag, status = 200) => Object.defineProperty(new Response(words, { status, headers: etag ? { etag } : {} }), 'type', { value: 'basic' });

test('the newest files come first, and only what changed is written down', async () => {
  const page = await offline(async ({ url }) => (url.endsWith('same.js') ? file('same', '"1"') : file('new', '"2"')), { '/same.js': file('same', '"1"'), '/other.js': file('old', '"1"') });
  assert.equal(await page.ask('/same.js').text(), 'same');
  assert.equal(await page.ask('/other.js?x=1').text(), 'new');
  assert.equal(await page.ask('/first.js').text(), 'new');
  await page.wait(0);
  assert.deepEqual(page.kept, [['https://art.test/other.js', 'new'], ['https://art.test/first.js', 'new']]);
});

test('an internet that is there and brings nothing: after 4 seconds the page opens from its copies, all of it', async () => {
  let back = false;
  const page = await offline(() => (back ? Promise.resolve(file('new')) : new Promise(() => {})), { '/': file('page'), '/a.js': file('a'), '/b.js': file('b') });
  const opens = page.ask('/', 'navigate');
  await page.wait(3900);
  await page.wait(200);
  assert.equal(await opens.text(), 'page');
  assert.deepEqual([await page.ask('/a.js').text(), await page.ask('/b.js').text(), page.asked.length], ['a', 'b', 1]);
  back = true;
  await page.wait(31000);
  assert.equal(await page.ask('/a.js').text(), 'new', 'later the internet gets another chance');
});

test('no internet, or a web host with trouble: the copy, and without a copy an honest error', async () => {
  const page = await offline(async ({ url }) => { if (url.endsWith('trouble.js')) return file('sorry', '', 503); throw new TypeError('Failed to fetch'); }, { '/': file('page'), '/trouble.js': file('fine') });
  assert.equal(await page.ask('/trouble.js').text(), 'fine');
  assert.equal(await page.ask('/', 'navigate').text(), 'page');
  await page.ask('/never-seen.js').fails();
  await page.wait(0);
  assert.deepEqual(page.kept, []);
});
