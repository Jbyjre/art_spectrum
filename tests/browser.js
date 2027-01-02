// Opens the page in a real browser with a pretend Pico and goes from a picture
// to print files, with things going wrong on the way. Needs Playwright:
//   npm install --no-save playwright && npx playwright install chromium
//   npm run test:browser

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { stl, triangles } from '../site/js/files3d.js';
import { library, painting } from './helpers.js';
import { photo } from './photos.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const SITE = new URL('../site/', import.meta.url).pathname, TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
// The headers that the live page sends along.
const HEADERS = Object.fromEntries([...(await readFile(new URL('../site/_headers', import.meta.url), 'utf8')).matchAll(/^ {2}([\w-]+): (.+)$/gm)].map(([, name, value]) => [name, value]));
const answer = async (ask, reply) => {
  const path = new URL(ask.url, 'http://x').pathname, file = join(SITE, path === '/' ? 'index.html' : path);
  try { const body = await readFile(file); reply.writeHead(200, { ...HEADERS, 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body); } catch { reply.writeHead(404).end(); }
};
const server = createServer(answer);

// A PNG from { width, height, data }, see-through where `clear` says so.
function png({ width, height, data }, clear = () => false) {
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (kind, body) => { const all = Buffer.concat([Buffer.from(kind), body]), out = Buffer.alloc(all.length + 8); out.writeUInt32BE(body.length); all.copy(out, 4); out.writeUInt32BE(crc(all), all.length + 4); return out; };
  const head = Buffer.alloc(13), rows = Buffer.alloc(height * (1 + 4 * width));
  head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 6;
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) { const k = 4 * (j * width + i), at = j * (1 + 4 * width) + 1 + 4 * i; rows.set([data[k], data[k + 1], data[k + 2], clear(i / width, j / height) ? 0 : 255], at); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}
function resized({ width: w, height: h, data }, width, height) {
  const out = new Uint8ClampedArray(4 * width * height);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) { const k = 4 * (Math.floor((j * h) / height) * w + Math.floor((i * w) / width)), o = 4 * (j * width + i); for (let c = 0; c < 4; c++) out[o + c] = data[k + c]; }
  return { width, height, data: out };
}

let browser, address, pretend;
before(async () => {
  await new Promise((done) => server.listen(0, done));
  address = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });      // 3D without a graphics card
  pretend = (await readFile(new URL('./pretend.js', import.meta.url), 'utf8')).replace(/^export /gm, '');
});
after(async () => { await browser.close(); server.close(); });

// What the browser keeps of the piece that is open.
const SAVED = `window.saved = async () => {
  const get = (ask) => new Promise((done, fail) => { ask.onsuccess = () => done(ask.result); ask.onerror = () => fail(ask.error); });
  const base = await get(indexedDB.open('art-spectrum-shelf')), id = JSON.parse(localStorage.getItem('art-spectrum-open')), all = base.transaction(['steps', 'big']), steps = id && await get(all.objectStore('steps').get(id));
  if (!steps) { base.close(); return null; }
  const range = IDBKeyRange.bound([id], [id, []]), [keys, big] = await Promise.all([get(all.objectStore('big').getAllKeys(range)), get(all.objectStore('big').getAll(range))]), long = (n) => big[keys.findIndex(([, k]) => k === n)], now = JSON.parse(steps.now.packed);
  base.close();
  return { ...now, photo: long(now.photo), mine: now.mine && { ...now.mine, tile: long(now.mine.tile) } };
};`;

// Waits until what the browser keeps is right.
async function kept(page, right, more, long = 30000) {
  for (const end = Date.now() + long; ;) {
    if (await page.evaluate(right, more)) return;
    assert.ok(Date.now() < end, `waited too long for ${right}`);
    await page.waitForTimeout(150);
  }
}

// The page with a pretend Pico. `before` runs in the page ahead of everything else.
async function open({ before: first = '', at = address, ...how } = {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true, serviceWorkers: 'block', ...how });
  await context.addInitScript({ content: SAVED });
  await context.addInitScript({ content: `(() => { ${pretend}; const { serial, world } = pretendSerial(); Object.defineProperty(Navigator.prototype, 'serial', { get: () => serial, configurable: true }); Object.assign(window, { pico: world, waves }); })(); ${first}` });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => errors.push(e.message));
  // Extras are folded away. This opens what a click needs first, the way a person would.
  for (const how2 of ['click', 'check', 'fill', 'selectOption']) {
    const really = page[how2].bind(page);
    page[how2] = async (what, ...rest) => {
      await page.evaluate((w) => { let d = null; try { d = document.querySelector(w); } catch { return; } for (d = d?.matches('summary') ? null : d?.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; }, what).catch(() => {});
      return really(what, ...rest);
    };
  }
  await page.goto(at);
  const words = (id) => page.textContent(`#${id}`), pick = (name, buffer, mimeType = 'image/png') => page.setInputFiles('#photo', { name, mimeType, buffer });
  return { page, context, words, pick, errors, done: async () => { await context.close(); assert.deepEqual(errors, []); } };
}
const kid = photo('a kid’s crayon drawing');
// The first slide goes over a smooth table.
const overTable = async (page) => {
  await page.waitForTimeout(700);
  await page.evaluate(() => pico.slide({ seconds: 2, paint: () => 'wood' }));
  await page.waitForFunction(() => /Got it/.test(document.getElementById('rub-note').textContent));
};
const arrow = (page) => page.waitForFunction(() => document.querySelectorAll('#blob-rows li').length > 0);

describe('the page', { concurrency: 3 }, () => {
  test('files that open', async () => {
    const { page, words, pick, done } = await open(), jpeg = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); [c.width, c.height] = [400, 200]; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 200, 200); x.fillStyle = '#36c'; x.fillRect(200, 0, 200, 200); return c.toDataURL('image/jpeg').split(',')[1]; }), 'base64');
    // A phone's note that the photo has to be turned a quarter.
    const turned = Buffer.concat([jpeg.subarray(0, 2), Buffer.from('ffe1002245786966000049492a000800000001001201030001000000060000000000000000', 'hex').subarray(0, 36), jpeg.subarray(2)]);
    const size = () => page.evaluate(async () => { const { photo } = await window.saved(), i = new Image(); i.src = photo; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; c.getContext('2d').drawImage(i, 0, 0, 3, 3, 0, 0, 1, 1); return [i.naturalWidth, i.naturalHeight, ...c.getContext('2d').getImageData(0, 0, 1, 1).data]; });
    const kinds = {
      'sideways.jpg': [turned, 'image/jpeg', ([w, h]) => h > w], 'see-through.png': [png(kid, (x) => x < 0.1), 'image/png', ([, , r, g, b]) => r > 240 && g > 240 && b > 240],
      'small.png': [png(resized(kid, 90, 68)), 'image/png', () => true], 'huge.png': [png(resized(kid, 6000, 4500)), 'image/png', ([w]) => w === 1200], 'wide.png': [png(resized(kid, 900, 120)), 'image/png', ([w, h]) => w > 4 * h],
      'drawing.svg': [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 150"><rect width="200" height="150" fill="#fff"/><circle cx="70" cy="70" r="50" fill="#d33"/><rect x="120" y="60" width="60" height="70" fill="#36c"/></svg>'), 'image/svg+xml', () => true],
    };
    let last = '';
    for (const [name, [bytes, type, right]] of Object.entries(kinds)) {
      await pick(name, bytes, type);
      await kept(page, async (before) => {
        if (document.querySelector('#photo-note.bad')) return true;
        const now = await window.saved();
        return !!now?.found && now.stamp !== before;
      }, last);
      last = (await page.evaluate(() => window.saved())).stamp;
      assert.ok(await page.isHidden('#shelf'), 'a photo nobody did anything with gives its place to the next one');
      assert.equal(await page.locator('#photo-note.bad').count(), 0, `${name}: ${await words('photo-note')}`);
      const seen = await size();
      assert.ok(right(seen), `${name}: ${seen}`);
    }
    await done();
  });

  // The drawn clay landscape the way an iPhone saves it: on its side and in stronger colors.
  // Chrome on Windows can't open that by itself, and doesn't know what kind of file it is.
  test('an iPhone photo opens the right way up, in normal colors, also with the wrong name', async () => {
    const { page, words, done } = await open(), phone = [...await readFile(new URL('./phone.heic', import.meta.url))];
    assert.match(await page.getAttribute('#photo', 'accept'), /image.*heic/);
    for (const [name, type] of [['IMG_0001.HEIC', ''], ['IMG_0001.jpg', 'image/jpeg']]) {
      const [size, ...spots] = await page.evaluate(async ([bytes, called, kind]) => {
        const { openPhoto } = await import('./js/photo.js'), { photo } = await openPhoto(new File([new Uint8Array(bytes)], called, { type: kind })), i = new Image();
        i.src = photo; await i.decode();
        const c = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
        return [[i.naturalWidth, i.naturalHeight], ...[[448, 340], [288, 312], [220, 296]].map(([x, y]) => { c.drawImage(i, x - 4, y - 4, 9, 9, 0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)]; })];
      }, [phone, name, type]);
      assert.deepEqual(size, [640, 480]);
      for (const [n, [what, right]] of [['river', [39, 113, 179]], ['land', [34, 95, 46]], ['hill', [160, 189, 101]]].entries()) assert.ok(spots[n].every((v, c) => Math.abs(v - right[c]) < 11), `${name}: the ${what} is ${spots[n]}, not ${right}`);
    }
    // Without the internet it says what is missing.
    await page.route('**/vendor/heif.mjs', (r) => r.abort());
    await page.setInputFiles('#photo', { name: 'IMG_0002.HEIC', mimeType: '', buffer: Buffer.from(phone) });
    await page.waitForFunction(() => /didn't load. Check the internet/.test(document.querySelector('#photo-note.bad')?.textContent)).catch(async () => assert.fail(await words('photo-note')));
    await page.unroute('**/vendor/heif.mjs');
    await page.setInputFiles('#photo', { name: 'IMG_0002.HEIC', mimeType: '', buffer: Buffer.from(phone) });
    await page.waitForSelector('#tab-shape:not([disabled])');
    await done();
  });

  test('files that are no use say why, and leave the work alone', async () => {
    const { page, words, pick, done } = await open();
    await pick('good.png', png(kid));
    await page.waitForSelector('#tab-shape:not([disabled])');
    const whole = png(kid), kinds = {
      'tiny.png': [png(resized(kid, 12, 9)), 'image/png', /too small/], 'broken.jpg': [Buffer.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 1, 2, 3]), 'image/jpeg', /damaged/], 'half.png': [whole.subarray(0, 60), 'image/png', /empty/], 'empty.png': [Buffer.alloc(0), 'image/png', /is empty/],
      'phone.heic': [Buffer.from('....ftypheic....'), 'image/heic', /HEIC/], 'homework.pdf': [Buffer.from('%PDF-1.4'), 'application/pdf', /PDF/], 'clip.mp4': [Buffer.from('....ftypmp42'), 'video/mp4', /not a picture/], 'notes.txt': [Buffer.from('hello'), 'text/plain', /JPG or PNG/],
    };
    for (const [name, [bytes, type, why]] of Object.entries(kinds)) {
      await pick(name, bytes, type);
      await page.waitForFunction((want) => new RegExp(want).test(document.querySelector('#photo-note.bad')?.textContent), why.source, { timeout: 30000 }).catch(async () => assert.fail(`${name}: ${await words('photo-note')}`));
      assert.ok(await page.isEnabled('#tab-shape'), `${name} left the good photo alone`);
    }
    await done();
  });

  test('from a picture to print files, with the cable pulled on the way', async () => {
    const { page, words, pick, done } = await open(), marks = () => page.locator('.mark-row').count();
    const slide = async (deep, seconds = 1.6, paint = 'gray') => { await page.evaluate(([d, s, p]) => pico.slide({ seconds: s, bumps: waves(12, d), paint: () => p }), [deep, seconds, paint]); await page.waitForFunction(() => !/^Reading/.test(document.getElementById('rub-note').textContent)); };
    await pick('art.png', png(kid));
    await page.waitForSelector('#tab-rub:not([disabled])');
    await page.click('#tab-rub');
    await page.click('#sensor-box button');
    await page.waitForSelector('#while-on:not([hidden])');
    assert.match(await words('rub-now'), /smooth table/);
    await page.waitForTimeout(700);
    await slide(1.5);
    assert.match(await words('rub-note'), /jumped a lot on that table/);
    await overTable(page);
    await arrow(page);
    await page.waitForTimeout(900);
    await slide(1.5);
    assert.match(await words('rub-note'), /Kept/);
    assert.equal(await marks(), 1);

    const cut = page.evaluate(() => pico.slide({ seconds: 2, bumps: waves(14, 1.5) }));
    await page.waitForTimeout(800);
    await page.evaluate(() => pico.unplug());
    await page.waitForFunction(() => /cut off/.test(document.getElementById('rub-note').textContent));
    await cut;
    await page.evaluate(() => pico.plug());
    await page.waitForSelector('#while-on:not([hidden])');
    await page.waitForTimeout(900);
    assert.equal(await marks(), 1);

    await slide(0, 2.4);
    assert.match(await words('rub-note'), /smooth/);
    await slide(1.5, 0.3);
    assert.match(await words('rub-note'), /quick.*Nothing was changed/);
    assert.equal(await marks(), 2);

    await page.click('#paper-white');
    await slide(0, 1, 'black');
    await slide(0, 1, 'white');
    assert.match(await words('rub-note'), /switched them/);
    assert.match(await words('paper-said'), /black papers are in/);

    await page.click('#undo');
    await page.click('#undo');
    await page.click('#undo');
    assert.equal(await marks(), 1);
    await page.reload();
    await page.waitForSelector('.mark-row');
    await page.click('#redo');
    assert.equal(await marks(), 2);

    await page.click('#kept-readings summary');
    await page.waitForFunction(() => /from 8 slides/.test(document.getElementById('reading-count').textContent));
    const [table] = await Promise.all([page.waitForEvent('download'), page.click('#csv')]), rows = (await readFile(await table.path(), 'utf8')).split('\r\n');
    assert.ok(rows.length > 600 && /^slide,name,part/.test(rows[0]), `${rows.length} rows`);

    await page.click('#tab-print');
    await page.waitForFunction(() => /plates/.test(document.getElementById('total').textContent));
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#download')]), zip = await readFile(await file.path());
    for (const name of ['Plate 1', 'parts-list.html', 'project.json', 'outlines.svg', 'outlines.dxf']) assert.ok(zip.includes(name), name);
    await done();
  });

  test('a circle around one piece crops to it, and shapes can be changed by hand and taken back', async () => {
    const { page, words, pick, done } = await open(), count = async () => +/^\d+/.exec(await words('blob-count'))[0], settled = () => page.waitForFunction(() => !/Looking/.test(document.querySelector('.step:not([hidden]) .now').textContent));
    // Draws on the photo, with places from 0 to 1 across what shows of it.
    const draw = async (points) => {
      const { x, y, w, h } = await page.evaluate(async () => { const c = document.getElementById('photo-view'), r = c.getBoundingClientRect(), { crop } = await window.saved(), whole = document.querySelector('[data-step=photo]').getAttribute('aria-selected') === 'true', wide = whole ? 1 : crop.right - crop.left, tall = whole ? 1 : crop.bottom - crop.top, pw = 320 * wide, ph = 240 * tall, s = Math.min((r.width - 36) / pw, (r.height - 36) / ph); return { x: r.x + (r.width - pw * s) / 2, y: r.y + (r.height - ph * s) / 2, w: pw * s, h: ph * s }; });
      await page.mouse.move(x + points[0][0] * w, y + points[0][1] * h);
      await page.mouse.down();
      for (const [u, v] of points.slice(1)) await page.mouse.move(x + u * w, y + v * h, { steps: 6 });
      await page.mouse.up();
    };
    await pick('art.png', png(kid));
    await page.waitForSelector('#tab-rub:not([disabled])');
    await settled();
    await page.click('#take-ring');
    await draw(Array.from({ length: 25 }, (_, i) => [0.46 + 0.3 * Math.cos(i / 4), 0.52 + 0.36 * Math.sin(i / 4)]));
    await page.waitForFunction(() => document.getElementById('take-ring').ariaPressed === 'true' && !/Looking|Draw/.test(document.getElementById('take-now').textContent));
    await page.waitForTimeout(500);
    const { crop } = await page.evaluate(() => window.saved());
    assert.ok(crop.left > 0.08 && crop.right < 0.85, JSON.stringify(crop));
    await page.click('#take-whole');
    await page.click('#tab-blobs');
    await settled();
    await page.waitForTimeout(600);

    const start = await count();
    await page.click('#tool-split');
    await draw([[0.3, 0.02], [0.32, 0.98]]);
    await page.waitForTimeout(300);
    const cut = await count();
    assert.ok(cut === start + 1, `${start} shapes, then ${cut}: ${await words('blobs-note')}`);
    await page.click('#tool-join');
    // The new half is still picked, so one more tap says what it belongs with.
    await page.locator('#chips button[aria-pressed=false]').first().click();
    assert.equal(await count(), cut - 1);
    await page.click('#tool-add');
    await draw([[0.05, 0.05], [0.15, 0.06], [0.16, 0.12]]);
    await page.waitForTimeout(300);
    assert.equal(await count(), cut);
    await page.fill('#shape-name', 'the kite');
    assert.match(await words('chips'), /the kite/);
    await page.click('#leave-out');
    assert.equal(await count(), cut - 1);
    for (let i = 0; i < 5; i++) await page.click('#undo');
    assert.equal(await count(), start);
    if (await page.isVisible('#lost')) { await page.locator('#lost-chips button').first().click(); await page.waitForTimeout(300); assert.ok(await count() >= start, 'a dropped color comes back'); }
    await page.click('#tab-shape');
    await page.waitForFunction(() => !document.getElementById('svg').disabled);
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#dxf')]), dxf = await readFile(await file.path(), 'utf8');
    assert.ok(/P1F?_OUTLINE/.test(dxf) && /_LACE1_1-0MM/.test(dxf));
    await done();
  });

  test('a small piece in a big room: the page crops to it by itself, and one tap takes the whole photo again', async () => {
    const { page, words, pick, done } = await open(), work = async () => { await page.waitForTimeout(600); return page.evaluate(() => window.saved()); }, looked = () => page.waitForFunction(() => { const t = document.getElementById('take-now').textContent; return t && !/Looking|Draw/.test(t); });
    await pick('desk.jpg', await readFile(new URL('./real/mountains-far.jpg', import.meta.url)), 'image/jpeg');
    await looked();
    const near = await work();
    assert.ok(near.crop.right - near.crop.left < 0.7 && near.kept === 'piece', JSON.stringify(near.crop));
    await page.click('#take-whole');
    await page.waitForFunction(() => document.getElementById('take-whole').ariaPressed === 'true');
    await looked();
    const whole = await work();
    assert.deepEqual(whole.crop, { left: 0, top: 0, right: 1, bottom: 1 });
    await page.click('#take-piece');
    await page.waitForFunction(() => document.getElementById('take-piece').ariaPressed === 'true');
    await looked();
    assert.deepEqual((await work()).crop, near.crop, 'the same photo gives the same crop');
    await page.click('#whole');
    await page.waitForTimeout(300);
    await looked();
    assert.deepEqual((await work()).crop, { left: 0, top: 0, right: 1, bottom: 1 }, 'the crop someone asked for stays');
    assert.equal(await words('photo-note'), '');
    await done();
  });

  test('blocked storage, a private window: everything works, and the page says it is not saved', async () => {
    const { page, words, pick, done } = await open({ before: "Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('denied', 'SecurityError'); } });" });
    await pick('art.png', png(kid));
    await page.click('#tab-shape:not([disabled])');
    await page.waitForSelector('#not-saved:not([hidden])');
    await page.waitForFunction(() => !document.getElementById('svg').disabled);
    assert.equal(await words('shape-note'), '');
    await page.click('#undo');
    assert.ok(await page.isEnabled('#redo'));
    await done();
  });

  test('without the internet the page opens again, and a helper that was stopped comes back', async () => {
    const { page, context, pick, done } = await open({ serviceWorkers: 'allow' });
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await kept(page, async (want) => (await (await caches.open('art-spectrum-files')).keys()).length >= want, 70);
    await context.setOffline(true);
    await page.reload();
    await pick('art.png', png(kid));
    await page.click('#tab-print:not([disabled])');
    await page.waitForFunction(() => !document.getElementById('download').disabled, null, { timeout: 40000 });
    await page.click('#download');
    await page.click('#stop-files');
    await page.waitForFunction(() => /^Stopped/.test(document.getElementById('print-note').textContent));
    await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#download:not([disabled])')]);
    await done();
  });

  test('an internet that is there and brings nothing: the page still opens, from its copies', async () => {
    let stuck = false;
    const own = createServer((ask, reply) => { if (!stuck) answer(ask, reply); });      // the other tests go on with theirs
    await new Promise((ready) => own.listen(0, ready));
    try {
      const { page, pick, words, done } = await open({ serviceWorkers: 'allow', at: `http://localhost:${own.address().port}/` });
      await page.waitForFunction(() => navigator.serviceWorker.controller);
      await kept(page, async (want) => (await (await caches.open('art-spectrum-files')).keys()).length >= want, 70);
      stuck = true;
      const from = Date.now();
      await page.reload();
      await pick('art.png', png(kid));
      assert.ok(Date.now() - from < 45000, `${Date.now() - from} ms`);
      await page.click('#tab-shape:not([disabled])');
      await page.waitForFunction(() => document.getElementById('shaping').hidden);
      await page.click('#tab-print');
      await page.waitForFunction(() => /about/.test(document.getElementById('total').textContent));
      assert.doesNotMatch(await words('print-note'), /internet/);
      await done();
    } finally { own.closeAllConnections(); own.close(); }
  });

  test('an update that goes live while the page is open: it says to reload, and everything is still there', async () => {
    const { page, context, words, done } = await open();
    await page.click('#try-example');
    await page.click('#tab-print:not([disabled])');
    await page.waitForFunction(() => !document.getElementById('download').disabled, null, { timeout: 40000 });
    await context.route('**/js/version.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const VERSION = 9999;' }));
    await page.click('#download');
    await page.click('#stop-files');
    await page.click('#download:not([disabled])');
    await page.waitForFunction(() => /got an update while it was open. Reload it/.test(document.getElementById('print-note').textContent), null, { timeout: 60000 });
    await page.reload();
    await page.waitForFunction(() => !document.getElementById('download').disabled, null, { timeout: 40000 });
    assert.equal(await words('print-note'), '');
    await done();
  });

  const real = async (...names) => Promise.all(names.map(async (name) => ({ name: `${name}.jpg`, mimeType: 'image/jpeg', buffer: await readFile(new URL(`./real/${name}.jpg`, import.meta.url)) })));
  const best = (page) => page.waitForFunction(() => /shows your art best/.test(document.getElementById('photo-note').textContent), null, { timeout: 60000 });
  const opened = (page) => page.waitForFunction(() => !document.getElementById('adding').textContent && !/^Opening/.test(document.getElementById('photo-note').textContent));

  test('many photos at once: every good one opens, and the others get one plain sentence', async () => {
    const { page, words, done } = await open(), good = await real('camel', 'swan', 'barn', 'toucan', 'trees');
    await page.setInputFiles('#photo', [...good.slice(0, 2), { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([255, 216, 255, 224, 0, 16]) }, good[0], ...good.slice(2), { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }]);
    await opened(page);
    assert.equal(await page.locator('.piece').count(), 5);
    assert.equal(await words('how-many'), 'Your art (5)');
    assert.equal(await words('photo-note'), "5 photos opened. camel.jpg was already here. These didn't open: broken.jpg and notes.txt. They may be damaged, or no pictures at all. JPG and PNG always work.");
    assert.equal(await words('same-words'), 'Do these 5 photos show the same art?');
    // Each piece keeps what was done to it, whatever happens in between.
    const title = async (n, name) => { await page.click(`#pieces li:nth-child(${n}) .piece`); await page.click('#tab-photo'); await page.fill('#title', name); };
    for (const n of [1, 2, 3, 4, 5]) await title(n, `number ${n}`);
    for (let i = 0; i < 12; i++) await page.evaluate((n) => document.querySelectorAll('.piece')[n].click(), (i * 3) % 5);
    await page.click('#pieces li:nth-child(2) .off');
    await page.click('#undo');
    await page.waitForFunction(() => document.querySelectorAll('.piece').length === 5);
    await page.waitForTimeout(500);
    const names = () => page.evaluate(() => [...document.querySelectorAll('.piece b')].map((b) => b.textContent));
    assert.deepEqual(await names(), [1, 2, 3, 4, 5].map((n) => `number ${n}`));
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
    assert.equal(file.suggestedFilename(), 'art spectrum, 5 pieces.json');
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll('.piece').length === 5);
    assert.deepEqual(await names(), [1, 2, 3, 4, 5].map((n) => `number ${n}`));
    await page.click('#start-over');
    await page.waitForFunction(() => !document.querySelector('.piece') && !document.getElementById('try-example').hidden);
    await page.setInputFiles('#open', { name: 'all.json', mimeType: 'application/json', buffer: await readFile(await file.path()) });
    await page.waitForFunction(() => document.querySelectorAll('.piece').length === 5);
    assert.deepEqual(await names(), [1, 2, 3, 4, 5].map((n) => `number ${n}`));
    await done();
  });

  test('Open project takes photos too, and a file that is no use says so where it can be read', async () => {
    const { page, words, done } = await open(), [swan] = await real('swan'), step = () => page.textContent('[aria-selected="true"]');
    await page.setInputFiles('#open', swan);
    await page.waitForSelector('#tab-shape:not([disabled])');
    for (const [name, text, why] of [['notes.txt', 'hello', /won't open as a picture/], ['half.json', '{"kind":"art-spectrum","vers', /^half\.json isn't a project saved from this page, or part of it is missing\. Choose the file/]]) {
      await page.click('#tab-shape');
      assert.match(await step(), /^4/);
      await page.setInputFiles('#open', { name, mimeType: 'text/plain', buffer: Buffer.from(text) });
      await page.waitForFunction((want) => new RegExp(want).test(document.querySelector('#photo-note.bad')?.textContent), why.source);
      assert.match(await step(), /^1/, 'the message is on step 1');
      assert.ok(await page.isEnabled('#tab-shape'), `${name} left the work alone`);
    }
    // The pattern box is low on the step. Only the side panel moves to show it.
    await page.click('#tab-shape');
    await page.click('.patterns label:has([value=mine])');
    await page.waitForSelector('#own:not([hidden])');
    assert.equal(await page.evaluate(() => scrollY), 0, 'the page itself stays where it is');
    assert.ok(await page.evaluate(() => document.getElementById('own').getBoundingClientRect().bottom <= innerHeight), 'the box is in view');
    assert.equal(await words('own-said'), '');
    // A saved project and a photo in one go: two pieces.
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')]), [camel] = await real('camel');
    await page.click('#start-over');
    await page.waitForSelector('#try-example:not([hidden])');
    await page.setInputFiles('#open', [{ name: 'swan.json', mimeType: 'application/json', buffer: await readFile(await file.path()) }, camel]);
    await page.waitForFunction(() => document.querySelectorAll('.piece').length === 2);
    await done();
  });

  // The first versions kept taps on the colors. Those still become the shapes they stood for.
  test('a project from an early version opens with its shapes and settings', async () => {
    const { page, done } = await open(), tap = (x, y) => ({ taps: [{ x, y }], roll: null });
    for (const version of [1, 2]) {
      const old = { kind: 'art-spectrum', version, title: `from version ${version}`, photo: `data:image/png;base64,${png(photo('a flat graphic')).toString('base64')}`, example: false, crop: { left: 0, top: 0, right: 1, bottom: 1 }, smooth: 1.5, ...(version === 2 ? { found: 'by hand', marks: [] } : {}), colors: [tap(0.3, 0.5), tap(0.7, 0.5)], outs: [{ x: 0.03, y: 0.03 }], paper: { white: null, black: null }, set: { shape: 'hills', size: 120, laceDepth: 6 }, printer: 'mk4', baseRoll: 'black', oneColor: false, rolls: [] };
      await page.setInputFiles('#open', { name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old)) });
      await page.waitForFunction((title) => document.getElementById('title').value === title || document.querySelector('.piece[aria-pressed=true]')?.textContent.includes(title) || document.querySelectorAll('.piece').length === 0, old.title);
      await page.waitForFunction(() => document.getElementById('tab-shape').getAttribute('aria-selected') === 'true' && document.getElementById('shaping').hidden);
      assert.deepEqual(await page.evaluate(() => [document.getElementById('set-size').value, document.querySelector('[name=shape]:checked').value]), ['120', 'hills']);
      await page.click('#tab-blobs');
      assert.ok(await page.locator('#chips > *').count() > 1, `version ${version} has its shapes`);
      await page.click('#tab-photo');
      assert.equal(await page.inputValue('#title'), old.title);
    }
    await done();
  });

  test('photos of the same art stay together, and the shapes come from the best one', async () => {
    const { page, words, done } = await open(), used = async () => (await page.evaluate(() => window.saved())).stamp;
    await page.setInputFiles('#photo', await real('mountains-far', 'mountains-close', 'mountains-side'));
    await opened(page);
    await page.click('#same-answers button');
    await page.waitForFunction(() => /^Looking through your photos for the best one: [12] of 3\.$/.test(document.getElementById('photo-note').textContent));
    await best(page);
    assert.match(await words('photo-note'), /^Photo 2 shows your art best/, 'not the one from far away');
    assert.equal(await page.locator('.shot').count(), 3);
    assert.ok(await page.isHidden('#shelf'), 'three photos, one piece');
    await page.waitForTimeout(500);
    const first = await used();
    // A scan goes along to the same color in another photo.
    await page.click('#tab-rub');
    await page.click('[data-tool=paint]');
    await page.waitForFunction(() => document.getElementById('shaping').hidden);
    const box = await page.locator('#photo-view').boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.56, box.y + box.height * 0.42, { steps: 5 });
    await page.mouse.up();
    await page.click('#tab-photo');
    await page.click('.shot:nth-child(3)');
    await page.waitForFunction(() => /photo 3 now/.test(document.getElementById('photo-note').textContent));
    assert.match(await words('photo-note'), /One scan moved along/);
    await page.click('#own-piece');
    await page.waitForFunction(() => document.querySelectorAll('.piece').length === 2 && document.querySelectorAll('.shot').length === 2);
    for (let i = 0; i < 2; i++) await page.click('#undo');
    await page.waitForFunction(() => document.querySelectorAll('.shot').length === 3 && document.getElementById('shelf').hidden);
    await page.waitForTimeout(500);
    assert.equal(await used(), first);
    await done();
  });

  test('the best photo is found however late somebody answers, and a bad one never holds it up', async () => {
    const cores = (n) => ({ before: `Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => ${n} });` }), photos = await real('mountains-far', 'mountains-close', 'mountains-side');
    const late = await open(cores(4));
    await late.page.setInputFiles('#photo', photos);
    await late.page.waitForFunction(() => { const all = [...document.querySelectorAll('.piece small')]; return all.length === 3 && all.every((s) => /shape/.test(s.textContent)); }, null, { timeout: 60000 });
    await late.page.click('#same-answers button');
    await best(late.page);
    assert.match(await late.words('photo-note'), /^Photo 2 shows your art best/);
    await late.done();
    const bad = await open(cores(2));
    await bad.page.setInputFiles('#photo', photos);
    await opened(bad.page);
    await bad.page.evaluate(() => { let first = true; const really = Image.prototype.decode; Image.prototype.decode = function () { const no = first; first = false; return no ? Promise.reject(new Error('broken on purpose')) : really.call(this); }; });
    await bad.page.fill('#title', 'a title is no reason to keep a worse photo');
    await bad.page.click('#same-answers button');
    await best(bad.page);
    assert.match(await bad.words('photo-note'), /^Photo [13] shows your art best/);
    await bad.done();
  });

  test('no internet once the page is open: photo, slide and print files all still work', async () => {
    const { page, context, pick, done } = await open();
    await page.click('#tab-photo');
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await pick('art.png', png(kid));
    await page.click('#tab-print:not([disabled])');
    await page.waitForFunction(() => /plate/.test(document.getElementById('total').textContent));
    await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#download')]);
    await done();
  });

  test('the photo is changed, the page reloaded and the picker cancelled in the middle of a slide', async () => {
    const { page, words, pick, done } = await open();
    await pick('art.png', png(kid));
    await page.click('#tab-rub:not([disabled])');
    await page.evaluate(() => { const real = navigator.serial.requestPort; let no = 1; navigator.serial.requestPort = () => (no-- > 0 ? Promise.reject(new DOMException('cancelled', 'NotFoundError')) : real()); });
    await page.click('#sensor-box button');
    await page.waitForFunction(() => /No Pico was picked/.test(document.getElementById('sensor-box').textContent));
    await page.click('#sensor-box button');
    await page.waitForSelector('#while-on:not([hidden])');
    await overTable(page);
    await arrow(page);
    await page.waitForTimeout(700);
    page.evaluate(() => pico.slide({ seconds: 3, bumps: waves(14, 1.5) })).catch(() => {});
    await page.waitForFunction(() => /^Reading/.test(document.getElementById('rub-note').textContent));
    await pick('other.png', png(photo('a pet')));
    await page.waitForFunction(() => document.querySelector('[data-step=photo]').getAttribute('aria-selected') === 'true');
    await page.click('#tab-rub:not([disabled])');
    assert.equal(await page.locator('.mark-row').count(), 0, 'half a slide never lands on another picture');
    await arrow(page);
    await page.waitForTimeout(3500);
    page.evaluate(() => pico.slide({ seconds: 3, bumps: waves(14, 1.5) })).catch(() => {});
    await page.waitForFunction(() => /^Reading/.test(document.getElementById('rub-note').textContent));
    await page.reload();
    await page.waitForSelector('#tab-rub:not([disabled])');
    await page.click('#tab-rub');
    assert.equal(await page.locator('.mark-row').count(), 0);
    assert.doesNotMatch(await words('rub-note'), /wrong/);
    await done();
  });

  test('a second photo before the first is open, and undo and redo as fast as someone can click', async () => {
    const { page, words, pick, done } = await open();
    const found = () => page.waitForFunction(() => document.querySelectorAll('#chips > *').length > 2);
    await page.evaluate(() => { const real = window.createImageBitmap; let first = true; window.createImageBitmap = async (...a) => { const slow = first; first = false; if (slow) await new Promise((go) => setTimeout(go, 1500)); return real(...a); }; });
    await pick('slow.png', png(photo('a pet')));
    await page.waitForTimeout(100);
    await pick('quick.png', png(kid));
    await page.click('#tab-blobs:not([disabled])');
    await found();
    const first = await words('chips');
    await page.waitForTimeout(2500);
    assert.equal(await words('chips'), first, 'the slow photo does not land on top');
    await pick('third.png', png(photo('a pet')));
    await page.waitForFunction(() => document.querySelector('[data-step=photo]').getAttribute('aria-selected') === 'true');
    await page.click('#tab-blobs');
    await page.waitForFunction((old) => !['', old].includes(document.getElementById('chips').textContent.trim()), first);
    await found();
    const last = await words('chips');
    assert.notEqual(last, first);
    await page.evaluate(() => { for (const shiftKey of [false, true]) for (let i = 0; i < 6; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey })); });
    await page.waitForTimeout(600);
    await page.waitForFunction(() => document.getElementById('redo').disabled && !document.getElementById('undo').disabled);
    await page.click('#tab-blobs');
    assert.equal(await words('chips'), last);
    assert.ok(await page.isHidden('#shelf'), 'one photo took the place of the other');
    await page.click('#find-again');
    await page.waitForTimeout(1500);
    assert.equal(await words('chips'), last, 'the picture on screen belongs to these blobs');
    await done();
  });

  test('a quick click right after choosing another piece never changes the old one', async () => {
    const { page, done } = await open(), pattern = (n) => page.evaluate(async (number) => {
      await new Promise((go) => setTimeout(go, 900));
      const get = (ask) => new Promise((ok) => { ask.onsuccess = () => ok(ask.result); }), base = await get(indexedDB.open('art-spectrum-shelf')), all = base.transaction(['pieces', 'steps']);
      const [cards, ids, steps] = await Promise.all([get(all.objectStore('pieces').getAll()), get(all.objectStore('steps').getAllKeys()), get(all.objectStore('steps').getAll())]);
      base.close();
      return JSON.parse(steps[ids.indexOf(cards.find((c) => c.number === number).id)].now.packed).set.pattern;
    }, n);
    const piece = (n) => page.click(`#pieces li:nth-child(${n}) .piece`), pick = async (name) => { await page.click('#tab-shape'); await page.click(`.patterns label:has([value=${name}])`); };
    await page.setInputFiles('#photo', await real('swan', 'camel'));
    await opened(page);
    await page.click('#same-answers button:last-child');
    for (const n of [2, 1]) { await piece(n); await page.waitForSelector('#tab-shape:not([disabled])'); await pick(n === 1 ? 'stars' : 'ripples'); }
    // From here on a piece takes its time to open.
    await page.evaluate(() => { const fast = Image.prototype.decode; Image.prototype.decode = async function () { await new Promise((go) => setTimeout(go, 600)); return fast.call(this); }; });
    const spot = await page.locator('.patterns label:has([value=whirlpool])').boundingBox();
    await piece(2);
    await page.mouse.click(spot.x + 20, spot.y + 20);
    assert.deepEqual([await pattern(1), await pattern(2)], ['stars', 'ripples'], 'a click while it opens does nothing');
    await pick('whirlpool');
    assert.deepEqual([await pattern(1), await pattern(2)], ['stars', 'whirlpool']);
    // Undo waits for the piece that is opening, and takes back what was done there.
    await piece(1);
    await page.click('#undo');
    await page.waitForTimeout(900);
    assert.deepEqual([await pattern(1), await pattern(2)], ['lace', 'whirlpool']);
    // To the other piece and right back: the one on the page is also the one after a reload.
    await page.evaluate(() => { const [one, two] = document.querySelectorAll('.piece'); two.click(); one.click(); });
    await page.waitForTimeout(900);
    const open1 = () => page.evaluate(() => [...document.querySelectorAll('.piece')].findIndex((p) => p.getAttribute('aria-pressed') === 'true'));
    assert.equal(await open1(), 0);
    await page.reload();
    await page.waitForSelector('.piece[aria-pressed=true]');
    assert.equal(await page.locator('.piece').count(), 2);
    assert.equal(await open1(), 0);
    await done();
  });

  test('every step has one big button to go on, and the extras open with one click', async () => {
    const { page, pick, done } = await open(), big = () => page.evaluate(() => [...document.querySelectorAll('.panel .button:not(.quiet), .panel label.button:not(.quiet)')].filter((b) => b.offsetParent).map((b) => b.textContent.trim()));
    assert.deepEqual(await big(), ['Choose photos']);
    await pick('art.png', png(kid));
    await page.waitForFunction(() => { const words = document.getElementById('take-now').textContent; return words && !/Looking/.test(words); });
    for (const [want, next] of [[['Next: Shapes'], 'to-blobs'], [['Next: Scan'], 'to-rub'], [['Connect the sensor'], 'to-shape'], [['Next: Print'], 'to-print'], [['Download the print files'], null]]) {
      assert.deepEqual(await big(), want);
      // Everything that is folded away can be reached, and nothing else is open.
      const folded = await page.evaluate(() => [...document.querySelectorAll('.step:not([hidden]) details')].filter((d) => d.offsetParent && !d.parentElement.closest('details')).map((d) => d.open));
      assert.ok(folded.length >= 1 && !folded.includes(true), `${want}: ${folded}`);
      for (const line of await page.locator('.step:not([hidden]) > details > summary, .step:not([hidden]) > .group > details > summary').all()) { if (!(await line.isVisible())) continue; await line.click(); assert.ok(await line.evaluate((e) => e.parentElement.open && e.nextElementSibling !== null)); await line.click(); }
      const inView = await page.evaluate((id) => { const b = (id ? document.getElementById(id) : document.getElementById('download')).getBoundingClientRect(); return b.top > 0 && b.bottom <= innerHeight; }, next);
      assert.ok(inView, `the button of ${want} stays in view`);
      if (next) await page.click(`#${next}`);
    }
    for (const title of ['Step 4: Sculpture', 'Step 3: Scan', 'Step 2: Shapes', 'Step 1: Photo']) { await page.locator('.step:not([hidden]) [data-go]').click(); assert.equal((await page.locator('.step:not([hidden]) :is(h1, h2)').first().textContent()).trim(), title); }
    await done();
  });

  test('steps 3 and 4 show the colors of the art, and step 5 the colors of the filament', async () => {
    const { page, pick, words, done } = await open(), width = 480, height = 360, data = new Uint8ClampedArray(4 * width * height);
    // A purple square on paper. No filament in the list is purple.
    for (let k = 0; k < width * height; k++) { const x = k % width, y = Math.floor(k / width); data.set(x > 110 && x < 370 && y > 70 && y < 290 ? [142, 36, 170, 255] : [250, 249, 246, 255], 4 * k); }
    await pick('purple.png', png({ width, height, data }));
    await page.waitForFunction(() => { const words = document.getElementById('take-now').textContent; return words && !/Looking/.test(words); });
    const purple = async (step) => {
      await page.click(`#tab-${step}:not([disabled])`);
      await page.waitForTimeout(300);
      await page.waitForFunction(() => document.getElementById('shaping').hidden);
      await page.waitForTimeout(400);
      return page.evaluate(async (shot) => {
        const image = new Image(), c = document.createElement('canvas');
        image.src = `data:image/png;base64,${shot}`;
        await image.decode();
        [c.width, c.height] = [image.width, image.height];
        c.getContext('2d').drawImage(image, 0, 0);
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0;       // left of the small pictures in the corner
        for (let k = 0; k < d.length; k += 4) n += (k / 4) % c.width < 0.7 * c.width && d[k] > 1.5 * d[k + 1] && d[k + 2] > 1.1 * d[k];
        return n;
      }, (await page.locator('#view').screenshot()).toString('base64'));
    };
    const [scan, sculpture, print, back] = [await purple('rub'), await purple('shape'), await purple('print'), await purple('shape')];
    assert.ok(scan > 3000 && sculpture > 3000 && back > 3000 && print < 100, `${scan}, ${sculpture}, ${print}, ${back} purple dots`);
    assert.match(await words('same-roll'), /^Purple will print in .+, the closest in the list\. You can add a closer roll/);
    // In one color it is that color everywhere.
    await page.click('#tab-print');
    await page.check('#one-color');
    assert.ok((await purple('shape')) < 100);
    await done();
  });

  test('a big picture to keep, and step 5 says what is scanned and when another stand saves a roll change', async () => {
    const { page, pick, words, done } = await open();
    await pick('four colors.png', png(painting()));
    await page.click('#tab-shape:not([disabled])');
    await page.waitForFunction(() => document.getElementById('shaping').hidden);
    const save = async () => { const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save-picture')]); return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }; };
    const before = await page.evaluate(() => { const { width, height } = document.getElementById('view'); return [width, height]; }), lace = await save();
    assert.equal(lace.name, 'sculpture, deep lace.png');
    assert.equal(Math.max(lace.bytes.readUInt32BE(16), lace.bytes.readUInt32BE(20)), 2400);
    assert.ok(lace.bytes.length > 200000, `${lace.bytes.length} bytes`);
    assert.deepEqual(await page.evaluate(() => { const { width, height } = document.getElementById('view'); return [width, height]; }), before, 'the view on the page is as it was');
    // Pressed the moment a saved piece opens, before there is a sculpture and while it still puffs up, it waits for the same picture.
    await page.waitForTimeout(1500);
    await page.reload();
    await page.click('#tab-shape:not([disabled])');
    const early = await save();
    await page.waitForTimeout(2500);
    assert.ok(early.bytes.equals((await save()).bytes), 'the early picture is the finished sculpture');
    await page.check('[name=pattern][value=stars]');
    await page.check('[name=shape][value=hills]');
    await page.waitForTimeout(500);
    await page.waitForFunction(() => document.getElementById('shaping').hidden);
    assert.equal((await save()).name, 'sculpture, soft hills, star screens.png');
    await page.check('[name=shape][value=puffy]');

    await page.click('#tab-print');
    await page.waitForSelector('#stand-tip:not([hidden])');
    assert.match(await words('scan-state'), /^Nothing is scanned yet, so the pattern goes everywhere\.$/);
    assert.match(await words('stand-words'), /^With the plate, base and pins in .+, (it all fits on one plate|you don't have to change a roll(, and the whole front is done after the first plate)?)\.$/);
    await page.click('#use-stand');
    await page.waitForFunction(() => document.getElementById('stand-tip').hidden && /about/.test(document.getElementById('total').textContent));
    assert.ok(!/put .+ in toolhead/.test((await page.$$eval('#start-order li', (l) => l.map((x) => x.textContent))).slice(1).join()), 'no roll to change any more');

    await page.click('#tab-rub');
    await page.click('#sensor-box button');
    await page.waitForSelector('#while-on:not([hidden])');
    await overTable(page);
    await page.waitForFunction(() => /^Next: .+slide from the dot to the arrow/.test(document.getElementById('rub-now').textContent));
    await page.waitForTimeout(900);
    await page.evaluate(() => pico.slide({ seconds: 2.7, bumps: waves(12, 1.5), paint: () => 'gray' }));
    await page.waitForFunction(() => document.querySelectorAll('.mark-row').length === 1);
    await page.click('#tab-print');
    await page.waitForFunction(() => /^1 of \d+ parts are scanned\. The other \d+ get the pattern everywhere\.$/.test(document.getElementById('scan-state').textContent));
    await done();
  });

  test('every pattern can be picked, also one from a file, and taken back', async () => {
    const { page, words, done } = await open(), made = async () => { await page.waitForTimeout(250); await page.waitForFunction(() => document.getElementById('shaping').hidden); };
    const pattern = (name) => page.check(`[name=pattern][value=${name}]`), picked = () => page.evaluate(async () => { const { set, mine } = await window.saved(); return [set.pattern, mine?.name ?? '', !!mine?.tile]; });
    const upload = async (name, buffer, want) => { await page.setInputFiles('#own-file', { name, mimeType: 'model/stl', buffer }); await page.waitForFunction((w) => new RegExp(w).test(document.getElementById('own-said').textContent), want, { timeout: 40000 }).catch(async () => assert.fail(`${name}: ${await words('own-said')}`)); await made(); };
    await page.click('#try-example');
    await made();
    await page.click('#tab-shape');
    for (const name of ['layers', 'ripples', 'stars', 'whirlpool', 'lace']) { await pattern(name); await made(); assert.equal(await page.locator('#shape-note.bad').count(), 0, name); }
    await pattern('mine');
    assert.ok(await page.isVisible('#own-example'));
    const { Manifold } = await library(), box = Manifold.cube([40, 40, 14]), file = (solid) => Buffer.from(stl(triangles(solid)));
    await upload('flat.stl', file(box), 'top is flat');
    await page.waitForTimeout(400);
    assert.deepEqual(await picked(), ['lace', '', false], 'the lace stays until there is a pattern to use');
    await upload('bowl.stl', file(box.subtract(Manifold.sphere(16, 48).translate([20, 20, 16]))), 'now: bowl');
    await upload('flat.stl', file(box), 'last pattern is still here');
    await page.waitForTimeout(400);
    assert.deepEqual(await picked(), ['mine', 'bowl', true]);
    await page.reload();
    await page.click('#tab-shape');
    await made();
    assert.match(await words('own-said'), /on the sculpture now: bowl/);
    const [saved] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), page.evaluate(() => document.getElementById('dxf').click())]);
    assert.match(await readFile(await saved.path(), 'latin1'), /P1F?_PATTERN_\d+-\dMM/);
    await page.click('#own-back');
    await page.waitForTimeout(400);
    assert.deepEqual(await picked(), ['lace', 'bowl', true]);
    await page.click('#undo');
    await page.waitForTimeout(400);
    assert.deepEqual(await picked(), ['mine', 'bowl', true]);
    await done();
  });

  test('to the test page and back, and extra clicks while the files are being made', async () => {
    const { page, words, done } = await open();
    await page.click('#try-example');
    await page.click('#tab-rub:not([disabled])');
    await page.click('#sensor-box button');
    await page.waitForSelector('#while-on:not([hidden])');
    await overTable(page);
    await arrow(page);
    await page.waitForTimeout(700);
    await page.evaluate(() => pico.slide({ seconds: 2, bumps: waves(14, 1.5) }));
    await page.waitForFunction(() => document.querySelectorAll('.mark-row').length === 1);
    await page.goto(`${address}test.html`);
    await page.goBack();
    await page.waitForSelector('#tab-print:not([disabled])');
    // It may have to load everything again, and the slide shows once the sculpture is there.
    await page.waitForFunction(() => document.getElementById('shaping').hidden && document.querySelectorAll('.mark-row').length > 0);
    assert.equal(await page.locator('.mark-row').count(), 1, 'the slide is still there');
    await page.click('#tab-print');
    await page.waitForFunction(() => !document.getElementById('download').disabled, null, { timeout: 40000 });
    const label = await words('download'), files = [];
    page.on('download', (d) => files.push(d));
    await page.click('#download');
    await page.selectOption('#printer', 'mk4');
    await page.evaluate(() => { for (const id of ['download', 'download-practice']) document.getElementById(id).click(); });
    await page.waitForFunction((l) => document.getElementById('download').textContent === l && !document.getElementById('download').disabled, label, { timeout: 60000 });
    await page.waitForTimeout(500);
    assert.equal(files.length, 1);
    await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#download-practice')]);
    await done();
  });

  test('sliding before the arrow is there: the page says to wait, and the next slide works', async () => {
    const { page, words, done } = await open({ before: "const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, ...rest) { setTimeout(() => post.call(this, m, ...rest), m.job === 'look' ? 5000 : 0); };" });
    const drawn = () => page.evaluate(() => { const c = document.getElementById('view'), gl = c.getContext('webgl2'), dots = new Uint8Array(4 * c.width * c.height); gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, dots); return dots.some((v, i) => i % 4 === 3 && v > 0); });
    await page.click('#try-example');
    await page.click('#tab-rub:not([disabled])');
    await page.click('#sensor-box button');
    await page.waitForSelector('#while-on:not([hidden])');
    await page.click('#table');              // skips the table
    assert.doesNotMatch(await words('rub-now'), /table/);
    await page.waitForTimeout(700);
    await page.evaluate(() => pico.slide({ seconds: 1.5, bumps: waves(14, 1.5) }));
    assert.match(await words('rub-note'), /no arrow yet/);
    await page.click('#kept-readings summary');
    await page.waitForFunction(() => /from 1 slide/.test(document.getElementById('reading-count').textContent));     // kept all the same
    const hand = page.evaluate(() => pico.slide({ seconds: 7, bumps: waves(14, 1.5) }));
    await arrow(page);
    await page.waitForTimeout(400);
    assert.ok(await drawn(), 'the sculpture shows while the hand moves');
    await hand;
    assert.equal(await page.locator('.mark-row').count(), 0, 'nobody could know which row that was');
    await page.evaluate(() => pico.slide({ seconds: 2, bumps: waves(14, 1.5) }));
    await page.waitForFunction(() => document.querySelectorAll('.mark-row').length === 1);
    await done();
  });

  test('the next piece knows your hand, and Start over begins with the table again', async () => {
    const { page, done } = await open(), says = (what) => page.waitForFunction((w) => document.getElementById('rub-now').textContent.startsWith(w), what), TABLE = 'First, slide over a smooth table';
    const toScan = async () => { await page.click('#tab-rub:not([disabled])'); await page.waitForFunction(() => document.getElementById('shaping').hidden); };
    await page.click('#try-example');
    await toScan();
    await page.click('#sensor-box button');
    await says(TABLE);
    await overTable(page);
    await says('Next: the ');
    await page.click('#tab-photo');
    await page.setInputFiles('#more-photos', { name: 'four colors.png', mimeType: 'image/png', buffer: png(painting()) });
    await page.waitForFunction(() => document.querySelectorAll('.piece').length === 2);
    await toScan();
    await says('Next: the ');

    for (const skip of [true, false]) {
      await page.click('#start-over');
      await page.waitForFunction(() => !document.querySelector('.piece') && !document.getElementById('try-example').hidden);
      await page.click('#try-example');
      await toScan();
      await says(TABLE);
      assert.ok(await page.evaluate(() => document.getElementById('hold-how').open), 'how to hold it shows again');
      // Skipping the table counts until the next Start over as well.
      if (skip) { await page.click('#table'); await says('Next: the '); }
    }
    await done();
  });

  test('twenty quick nudges of a slider are not made one by one', async () => {
    const { page, done } = await open({ before: "const post = Worker.prototype.postMessage; window.looks = 0; Worker.prototype.postMessage = function (m, ...rest) { if (m.job === 'look' && !m.plan.sharp) window.looks++; return post.call(this, m, ...rest); };" });
    await page.click('#try-example');
    await page.click('#tab-shape:not([disabled])');
    await page.waitForFunction(() => !document.getElementById('svg').disabled);
    const before = await page.evaluate(() => window.looks);
    for (let i = 0; i < 20; i++) { await page.evaluate((v) => { const s = document.getElementById('set-puff'); s.value = v; s.dispatchEvent(new Event('input')); }, 0.6 + 0.03 * i); await page.waitForTimeout(220); }
    await page.waitForFunction(() => document.getElementById('shaping').hidden, null, { timeout: 40000 });
    assert.ok(await page.evaluate(() => window.looks) - before < 12);
    await done();
  });

  for (const seed of [1, 2, 3, 4]) {
    test(`150 random clicks, taps, drags and keys, round ${seed}`, async () => {
      const { page, pick, done } = await open();
      let s = seed * 7919;
      const random = (n) => { s = (s * 48271) % 2147483647; return s % n; }, trail = [];
      await pick('art.png', png(kid));
      await page.waitForSelector('#tab-rub:not([disabled])');
      page.on('dialog', (d) => d.dismiss().catch(() => {}));
      await page.evaluate(() => { HTMLAnchorElement.prototype.click = () => {}; setInterval(() => { if (Math.random() < 0.3) pico.slide({ seconds: 0.4 + 1.5 * Math.random(), bumps: waves(14, 1.5) }); }, 1500); });
      for (let i = 0; i < 150; i++) {
        trail.push(await page.evaluate(([pickOne, a, b]) => {
          const seen = [...document.querySelectorAll('button, input:not([type=file]), select, canvas, summary, [role=tab]')].filter((e) => !e.disabled && e.offsetParent);
          const el = seen[pickOne % seen.length], name = el.id || el.textContent.slice(0, 20), box = el.getBoundingClientRect();
          if (el.type === 'range' || el.type === 'color' || el.type === 'text') { el.value = el.type === 'range' ? +el.min + ((+el.max - el.min) * (a % 5)) / 4 : el.type === 'color' ? '#12ab9f' : ['', '🎨 sun', '../..', '<b>"x"</b>', 'ä'.repeat(40)][a % 5].slice(0, el.maxLength > 0 ? el.maxLength : 99); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
          else if (el.tagName === 'SELECT') { el.selectedIndex = a % el.options.length; el.dispatchEvent(new Event('change', { bubbles: true })); }
          else if (el.tagName === 'CANVAS') { const at = (x, y) => ({ bubbles: true, pointerId: 1, clientX: box.x + (box.width * x) / 100, clientY: box.y + (box.height * y) / 100, button: 0, buttons: 1 }); el.dispatchEvent(new PointerEvent('pointerdown', at(a % 100, b % 100))); el.dispatchEvent(new PointerEvent('pointermove', at(b % 100, a % 100))); el.dispatchEvent(new PointerEvent('pointerup', at(b % 100, a % 100))); }
          else el.click();
          if (b % 9 === 0) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: b % 2 === 0, bubbles: true }));
          return name;
        }, [random(100000), random(100000), random(100000)]));
        if (random(6) === 0) await page.waitForTimeout(random(400));
      }
      await page.waitForTimeout(1500);
      const wrong = await page.evaluate(() => [...document.querySelectorAll('.note, .small')].map((e) => e.textContent).filter((t) => /went wrong/.test(t)));
      assert.deepEqual(wrong, [], trail.slice(-12).join(' > '));
      await done();
    });
  }
});
