// The copy of the page for when there is no internet has to have every file in it.

import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const SITE = new URL('../site/', import.meta.url);

test('every file the page needs is in the copy, and nothing that is gone', async () => {
  const code = await readFile(new URL('sw.js', SITE), 'utf8'), asked = [], waits = [], self = { addEventListener(name, job) { if (name === 'install') job({ waitUntil: (p) => waits.push(p) }); }, skipWaiting() {} };
  runInNewContext(code, { self, URL, Response, caches: { open: async () => ({ put: async () => {} }) }, fetch: async (file) => { asked.push(file); return { ok: true }; } });
  await Promise.all(waits);
  const have = (await readdir(SITE, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => `${f.parentPath ?? f.path}/${f.name}`.slice(SITE.pathname.length).replace(/^\//, ''));
  // Licenses, the picture for links, the note for the web host and the file itself are not for the page.
  const need = have.filter((f) => !/LICENSE|OFL\.txt|preview\.png|^_headers$|^sw\.js$/.test(f)).map((f) => (f === 'index.html' ? './' : f));
  assert.deepEqual(asked.filter((f) => f !== 'test').sort(), need.sort());      // the live page answers to test, without .html
});
