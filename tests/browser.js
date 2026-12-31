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
import { photo } from './photos.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const SITE = new URL('../site/', import.meta.url).pathname, TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = createServer(async (ask, reply) => {
  const path = new URL(ask.url, 'http://x').pathname, file = join(SITE, path === '/' ? 'index.html' : path);
  try { const body = await readFile(file); reply.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body); } catch { reply.writeHead(404).end(); }
});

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
  browser = await chromium.launch();
  pretend = (await readFile(new URL('./pretend.js', import.meta.url), 'utf8')).replace(/^export /gm, '');
});
after(async () => { await browser.close(); server.close(); });

async function open() {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  await context.addInitScript({ content: `(() => { ${pretend}; const { serial, world } = pretendSerial(); Object.defineProperty(Navigator.prototype, 'serial', { get: () => serial, configurable: true }); Object.assign(window, { pico: world, waves }); })()` });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(address);
  const words = (id) => page.textContent(`#${id}`), pick = (name, buffer, mimeType = 'image/png') => page.setInputFiles('#photo', { name, mimeType, buffer });
  return { page, words, pick, errors, done: async () => { await context.close(); assert.deepEqual(errors, []); } };
}
const kid = photo('a kid’s crayon drawing');

describe('the page', { concurrency: 3 }, () => {
  test('files that open', async () => {
    const { page, words, pick, done } = await open(), jpeg = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); [c.width, c.height] = [400, 200]; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 200, 200); x.fillStyle = '#36c'; x.fillRect(200, 0, 200, 200); return c.toDataURL('image/jpeg').split(',')[1]; }), 'base64');
    // A phone's note that the photo has to be turned a quarter.
    const turned = Buffer.concat([jpeg.subarray(0, 2), Buffer.from('ffe1002245786966000049492a000800000001001201030001000000060000000000000000', 'hex').subarray(0, 36), jpeg.subarray(2)]);
    const size = () => page.evaluate(async () => { const [saved] = JSON.parse(localStorage.getItem('art-spectrum-piece')).photos.slice(-1), i = new Image(); i.src = saved; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; c.getContext('2d').drawImage(i, 0, 0, 3, 3, 0, 0, 1, 1); return [i.naturalWidth, i.naturalHeight, ...c.getContext('2d').getImageData(0, 0, 1, 1).data]; });
    const kinds = {
      'sideways.jpg': [turned, 'image/jpeg', ([w, h]) => h > w], 'see-through.png': [png(kid, (x) => x < 0.1), 'image/png', ([, , r, g, b]) => r > 240 && g > 240 && b > 240],
      'small.png': [png(resized(kid, 90, 68)), 'image/png', () => true], 'huge.png': [png(resized(kid, 6000, 4500)), 'image/png', ([w]) => w === 1200], 'wide.png': [png(resized(kid, 900, 120)), 'image/png', ([w, h]) => w > 4 * h],
      'drawing.svg': [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 150"><rect width="200" height="150" fill="#fff"/><circle cx="70" cy="70" r="50" fill="#d33"/><rect x="120" y="60" width="60" height="70" fill="#36c"/></svg>'), 'image/svg+xml', () => true],
    };
    let count = 0;
    for (const [name, [bytes, type, right]] of Object.entries(kinds)) {
      await pick(name, bytes, type);
      await page.waitForFunction((n) => {
        if (document.querySelector('#photo-note.bad')) return true;
        const saved = JSON.parse(localStorage.getItem('art-spectrum-piece') || 'null');
        return saved?.photos.length === n && JSON.parse(saved.now).photo === n - 1 && JSON.parse(saved.now).found;
      }, ++count);
      assert.equal(await page.locator('#photo-note.bad').count(), 0, `${name}: ${await words('photo-note')}`);
      const seen = await size();
      assert.ok(right(seen), `${name}: ${seen}`);
    }
    await done();
  });

  test('files that are no use say why, and leave the work alone', async () => {
    const { page, words, pick, done } = await open();
    await pick('good.png', png(kid));
    await page.waitForSelector('#tab-shape:not([disabled])');
    const whole = png(kid), kinds = {
      'tiny.png': [png(resized(kid, 12, 9)), 'image/png', /too small/], 'broken.jpg': [Buffer.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 1, 2, 3]), 'image/jpeg', /damaged/], 'half.png': [whole.subarray(0, 60), 'image/png', /empty/], 'empty.png': [Buffer.alloc(0), 'image/png', /damaged/],
      'phone.heic': [Buffer.from('....ftypheic....'), 'image/heic', /HEIC/], 'homework.pdf': [Buffer.from('%PDF-1.4'), 'application/pdf', /PDF/], 'clip.mp4': [Buffer.from('....ftypmp42'), 'video/mp4', /not a picture/], 'notes.txt': [Buffer.from('hello'), 'text/plain', /JPG or PNG/],
    };
    for (const [name, [bytes, type, why]] of Object.entries(kinds)) {
      await pick(name, bytes, type);
      await page.waitForFunction((want) => new RegExp(want).test(document.querySelector('#photo-note.bad')?.textContent), why.source, { timeout: 8000 }).catch(async () => assert.fail(`${name}: ${await words('photo-note')}`));
      assert.ok(await page.isEnabled('#tab-shape'), `${name} left the good photo alone`);
    }
    await done();
  });

  test('from a picture to print files, with the cable pulled on the way', async () => {
    const { page, words, pick, done } = await open(), marks = () => page.locator('.mark-row').count();
    const slide = async (deep, seconds = 1.6, paint = 'gray') => { await page.evaluate(([d, s, p]) => pico.slide({ seconds: s, bumps: waves(3, d), paint: () => p }), [deep, seconds, paint]); await page.waitForTimeout(250); };
    await pick('art.png', png(kid));
    await page.waitForSelector('#tab-rub:not([disabled])');
    await page.click('#tab-rub');
    await page.click('#sensor-box button');
    await page.waitForSelector('#while-on:not([hidden])');
    await page.waitForTimeout(900);
    await slide(2.5);
    assert.match(await words('rub-note'), /Kept/);
    assert.equal(await marks(), 1);

    const cut = page.evaluate(() => pico.slide({ seconds: 2, bumps: waves(3, 2) }));
    await page.waitForTimeout(800);
    await page.evaluate(() => pico.unplug());
    await page.waitForFunction(() => /cut off/.test(document.getElementById('rub-note').textContent));
    await cut;
    await page.evaluate(() => pico.plug());
    await page.waitForSelector('#while-on:not([hidden])');
    await page.waitForTimeout(900);
    assert.equal(await marks(), 1);

    await slide(0);
    assert.match(await words('rub-note'), /smooth/);
    await slide(2.5, 0.3);
    assert.match(await words('rub-note'), /quick.*Nothing was changed/);
    assert.equal(await marks(), 2);

    await page.click('summary:has-text("White and black")');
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

    await page.click('#tab-print');
    await page.waitForFunction(() => /plates/.test(document.getElementById('total').textContent));
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#download')]), zip = await readFile(await file.path());
    for (const name of ['Plate 1', 'parts-list.html', 'project.json', 'outlines.svg', 'outlines.dxf']) assert.ok(zip.includes(name), name);
    await done();
  });
});
