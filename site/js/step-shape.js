// Step 4: adjust the sculpture.

import { $, give, make, reveal, say } from './page.js';
import { LIMITS, START } from './sculpture.js';
import { packTile, roundSteps } from './tiles.js';

// Each slider with what it says beside it.
const mm = (v) => `${v} mm`, percent = (v) => `${Math.round(100 * v)}%`;
const SLIDERS = { size: mm, puff: percent, soft: percent, laceSize: percent, laceDepth: (v) => (v ? mm(v) : 'none'), tileDepth: mm, step: (v) => (v ? mm(v) : 'none'), rise: percent, fit: mm };
export const FULL = { puffy: 170, hills: 150 }, SMALL = 100;
const ABOUT = {
  lace: 'Lace drawn from each color, with rooms under it.', layers: "Three colors' rings above each other, in steps.", ripples: "Waves from each color's own numbers, cut like steps.",
  stars: 'Four screens of stars, each finer and deeper.', whirlpool: 'Stars that turn as they go down.', mine: '',
};
let flat = false, asking = false;         // `asking` while the steps for an own pattern are open without one
let wanted = '', whose = '', reading = 0; // which pattern pictures are there or on the way, and for which piece

export function setUpShape(app) {
  const { view } = app;
  for (const radio of document.querySelectorAll('[name=shape]')) {
    radio.onchange = () => {
      const { set } = app.work;
      if (Object.values(FULL).includes(set.size)) set.size = FULL[radio.value];
      set.shape = radio.value;
      app.changed();
    };
  }
  const use = (pattern) => { asking = false; app.work.set.pattern = pattern; app.changed(); if (pattern === 'mine') reveal($('own')); };
  for (const radio of document.querySelectorAll('[name=pattern]')) {
    radio.onchange = () => {
      if (radio.value !== 'mine' || app.work.mine) { use(radio.value); return; }
      asking = true;
      drawShapeStep(app);
      reveal($('own'));
    };
  }
  const own = (name, tile, notes) => { app.work.mine = { name: name.slice(0, 40), tile, notes }; $('own-how').open = false; use('mine'); };
  app.readOwn = async (file) => {
    asking = !app.work.mine || asking;
    const { id } = app.steps, turn = ++reading;
    say($('own-said'), 'Reading the file.');
    try {
      const { ok, tile, notes } = await app.slow.ask('tile', { file }, { first: true });
      if (id !== app.steps.id || turn !== reading) return;            // somebody went on to another piece, or chose another file
      if (ok) own(file.name.replace(/\.\w+$/, ''), tile, notes);
      drawShapeStep(app);
      if (!ok) { say($('own-said'), `${notes[0]}${app.work.mine ? ' Your last pattern is still here.' : ''}`, true); $('own-notes').replaceChildren(); }
    } catch (problem) {
      app.explain($('own-said'), problem);
    }
  };
  $('own-file').onchange = (e) => { const [file] = e.target.files; if (file) app.readOwn(file); e.target.value = ''; };
  $('own-example').onclick = () => { reading++; own('Example', packTile(roundSteps()), []); };
  $('own-back').onclick = () => use('lace');
  for (const key of Object.keys(SLIDERS)) {
    const [min, max] = LIMITS[key];
    Object.assign($(`set-${key}`), { min, max, oninput: (e) => { app.work.set[key] = +e.target.value; app.changed(key); } });
  }
  $('set-backs').onchange = (e) => { app.work.set.backs = e.target.checked; app.changed(); };
  $('set-title').oninput = (e) => { app.work.set.title = e.target.value; app.changed('words'); };
  // Fronts only and in one color, so all of it goes on one plate.
  $('size-small').onclick = () => { Object.assign(app.work.set, { size: SMALL, backs: false }); app.work.oneColor = true; app.changed(); };
  $('size-full').onclick = () => { Object.assign(app.work.set, { size: FULL[app.work.set.shape], backs: true }); app.work.oneColor = false; app.changed(); };
  $('start-values').onclick = () => { const { shape, pattern, title, blobs } = app.work.set; app.work.set = { ...START, shape, pattern, title, blobs, size: FULL[shape] }; app.changed(); };
  $('to-print').onclick = () => app.go('print');

  for (const [kind, type] of [['dxf', 'application/dxf'], ['svg', 'image/svg+xml']]) {
    $(kind).onclick = async () => {
      if (flat) return;
      const name = `${app.label()} outlines.${kind}`;
      flat = true;
      drawShapeStep(app);
      say($('flat-note'), 'Making the outlines. This can take 10 seconds.');
      try {
        const { words } = await app.slow.ask('flat', { ...app.plan(), kind, hexes: app.derived.colors.map((c) => c.roll.hex) });
        give(name, words, type);
        say($('flat-note'), `Saved ${name}, with one layer for each blob and each depth of its pattern.`);
      } catch (problem) {
        app.explain($('flat-note'), problem);
      }
      flat = false;
      app.draw();
    };
  }

  $('puffed').oninput = (e) => { view.blowing = null; view.puff(+e.target.value); };
  $('pull').oninput = (e) => view.pull(+e.target.value);
  $('look-front').onclick = () => view.look(0, 0.08);
  $('look-side').onclick = () => view.look(0.9, 0.25);
  $('look-back').onclick = () => view.look(Math.PI, 0.08);
  $('look-top').onclick = () => view.look(0, 1.45);
  $('save-picture').onclick = async ({ target: button }) => {
    if (!view.works || !app.made) return;
    // Right after a change it's still a quick shape. The picture waits for the sharp one.
    button.disabled = true;
    button.textContent = 'Getting it sharp';
    for (let tries = 0; tries < 80 && app.step !== 'rub' && app.made && !app.made.sharp; tries++) { if (tries % 8 === 0) app.sharpen(true); await new Promise((done) => setTimeout(done, 250)); }
    button.disabled = false;
    button.textContent = 'Save a picture';
    if (!app.made) return;
    const { shape, pattern } = app.work.set, words = document.querySelector(`[name=pattern][value=${pattern}]`).closest('label').textContent.trim().toLowerCase();
    view.picture(2400).toBlob((file) => file && give(`${app.label()}, ${shape === 'hills' ? 'soft hills, ' : ''}${words}.png`, file, 'image/png'), 'image/png');
  };
}

function plus(canvas) {
  const ctx = canvas.getContext('2d'), n = canvas.width;
  ctx.clearRect(0, 0, n, n);
  ctx.fillStyle = '#5b686e';
  ctx.fillRect(0.3 * n, 0.47 * n, 0.4 * n, 0.06 * n);
  ctx.fillRect(0.47 * n, 0.3 * n, 0.06 * n, 0.4 * n);
}
// Small pictures of the patterns, in the first color and from its numbers.
async function drawPatterns(app, reads, hex, mine) {
  const key = JSON.stringify([reads, hex, mine?.tile]);
  if (key === wanted) return;
  wanted = key;
  const boxes = [...document.querySelectorAll('[name=pattern]')].map((radio) => [radio.value, radio.nextElementSibling]), own = $('own-picture');
  // Another piece's colors would be wrong here, so those go right away.
  if (whose !== app.steps.id) for (const canvas of [...boxes.map(([, c]) => c), own]) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  whose = app.steps.id;
  if (!mine) plus(boxes.find(([name]) => name === 'mine')[1]);
  const side = boxes[0][1].width, big = own.width, stale = () => key !== wanted;
  const put = (canvas, picture) => { if (picture) canvas.getContext('2d').putImageData(new ImageData(picture, canvas.width), 0, 0); };
  await null;       // the sculpture itself goes first
  const made = await app.slow.ask('pictures', { names: boxes.map(([name]) => name), reads, hex, mine: mine?.tile || null, side, big }, { stale, first: app.strong }).catch(() => null);
  if (stale()) return;
  if (!made) { wanted = ''; return; }
  made.small.forEach((picture, i) => put(boxes[i][1], picture));
  put(own, made.own);
}

export function drawShapeStep(app) {
  const { work: { set, mine }, made, derived } = app;
  const picked = asking ? 'mine' : set.pattern;
  document.querySelector(`[name=pattern][value=${picked}]`).checked = true;
  say($('pattern-note'), ABOUT[picked]);
  $('own').hidden = picked !== 'mine';
  say($('own-said'), picked === 'mine' && mine ? `Your pattern is on the sculpture now: ${mine.name}` : '');
  $('own-notes').replaceChildren(...(mine?.notes || []).map((words) => make('li', {}, words)));
  $('own-picture').hidden = !mine;
  $('own-size').hidden = !!mine;
  $('own-label').textContent = mine ? 'Choose another file' : 'Choose a file';
  $('own-label').classList.toggle('quiet', !!mine);
  $('set-laceDepth').parentElement.hidden = set.pattern !== 'lace';
  $('set-tileDepth').parentElement.hidden = set.pattern === 'lace';
  if (derived.colors.length) drawPatterns(app, derived.colors.map((c) => c.shares[0]), derived.colors[0].shown, mine);
  $('svg').disabled = $('dxf').disabled = flat || !made;
  document.querySelector(`[name=shape][value=${set.shape}]`).checked = true;
  for (const [key, words] of Object.entries(SLIDERS)) {
    $(`set-${key}`).value = set[key];
    $(`out-${key}`).textContent = words(set[key]);
  }
  $('set-backs').checked = set.backs;
  if (document.activeElement !== $('set-title')) $('set-title').value = set.title;
  $('only-puffy').hidden = set.shape !== 'puffy';
  $('only-hills').hidden = set.shape !== 'hills';
}
