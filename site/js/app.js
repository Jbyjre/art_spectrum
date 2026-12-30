// The page: steps on the left, the picture or the print on the right.

import { BAND_COLORS, BAND_NAMES, FULL_SCALE, NM, Problem } from './bands.js';
import { DESIGNS, PRINTERS, plan, tiles } from './designs.js';
import { estimate } from './estimate.js';
import { zip } from './files3d.js';
import { colorAt, inOrder, openPhoto, pickSpots, pixelsOf } from './photo.js';
import { fromCSV, gap, read, sameTouch, shares, steps, toCSV, verdict } from './readings.js';
import { Sensor, canConnect } from './sensor.js';
import { drawPattern, layout, render } from './sheet.js';
import { BLACK, SPOOLS, WHITE, choose, plasticFor } from './spools.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter((k) => k !== null && k !== undefined));
  return node;
};
const chip = (hex) => { const c = el('span', { className: 'chip' }); c.style.background = hex; return c; };
const list = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

// Shown until there is a piece of art: eight filaments, really measured.
const EXAMPLE = ['R6', 'R4', 'R1', 'M7', 'M8', 'M5', 'R8', 'R7'].map((id) => SPOOLS.find((s) => s.id === id));

const FRESH = { title: '', count: 8, photo: null, spots: [], rows: [], design: 'stamps', printer: 'four', match: 'every', base: 'white', loose: false, picks: {} };
let state = { ...FRESH }, step = 'art', chosen = null, pixels = null, sensor = null, busy = false, saveFailed = false;

// ------------------------------------------------------------ keeping work

const KEY = 'art-spectrum';
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    saveFailed = false;
  } catch {
    saveFailed = true;
  }
}
function load() {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY));
    if (kept && typeof kept === 'object' && Array.isArray(kept.rows) && Array.isArray(kept.spots)) state = { ...FRESH, ...kept };
  } catch { /* nothing saved, or storage is off */ }
}

// ------------------------------------------------------------ the scan

const todo = () => steps(state.count);
const nextTouch = () => todo().find((t) => !state.rows.some((r) => sameTouch(r, t)));
const finished = () => state.rows.length > 0 && !nextTouch();

let scanCache = null;
function scan() {
  if (scanCache) return scanCache;
  if (finished()) scanCache = read(state.rows);
  else if (state.spots.length) scanCache = estimate(state.spots.map((s) => s.hex));
  else {
    scanCache = estimate(EXAMPLE.map((s) => s.hex));
    scanCache.example = true;
  }
  return scanCache;
}
const title = () => (scan().example ? 'Eight Spools' : state.title.trim());
const base = () => (state.base === 'black' ? BLACK : WHITE);

function spools() {
  const s = scan();
  if (s.example && state.match === 'every') return Object.fromEntries(EXAMPLE.map((spool, i) => [i + 1, spool]));
  const slots = PRINTERS[state.printer].slots;
  const best = choose(s, state.match === 'four' && slots > 1 ? slots - 1 : Infinity, SPOOLS, base());
  for (const [spot, id] of Object.entries(state.picks)) {
    const picked = SPOOLS.find((p) => p.id === id);
    if (picked && best[spot]) best[spot] = picked;
  }
  return best;
}

const plates = () => plan({ design: state.design, scan: scan(), spools: spools(), base: base(), title: title(), printer: state.printer, loose: state.loose });

// ------------------------------------------------------------ the stage

let perPixel = 1, shown = null;
function drawStage() {
  const picture = (step === 'art' || step === 'scan') && state.photo;
  $('picture').hidden = !picture;
  $('sheet').hidden = !!picture;
  $('designs').hidden = !!picture;
  $('picture').classList.toggle('scanning', step === 'scan');
  const room = $('table-top').getBoundingClientRect();
  if (picture) {
    const img = $('picture-img');
    if (img.dataset.of !== state.photo.length + state.photo.slice(-40)) {
      img.src = state.photo;
      img.dataset.of = state.photo.length + state.photo.slice(-40);
      img.alt = `Your photo${state.title ? ` of ${state.title}` : ''}`;
    }
    if (pixels) {
      const k = Math.min(room.width / pixels.width, room.height / pixels.height);
      img.style.width = `${pixels.width * k}px`;
      img.style.height = `${pixels.height * k}px`;
    }
    drawMarkers();
    $('caption').textContent = step === 'scan' ? 'The big ring is the spot to scan now.' : 'Drag a number, or select it and use the arrow keys.';
  } else {
    shown = layout(state.design, tiles(scan(), spools()), base(), title(), state.loose || PRINTERS[state.printer].slots === 1);
    perPixel = render($('sheet'), shown, { width: room.width, height: room.height }, step === 'result' ? chosen : null);
    const s = scan(), where = state.design === 'cards' ? 'art on top, photo below' : state.design === 'numbers' ? 'art above each diagonal, photo below' : 'art on the left, photo on the right';
    $('sheet').setAttribute('aria-label', `${DESIGNS[state.design].name} of ${title() || 'your art'}: ${s.spots.length} spots, ${where}`);
    const kind = s.example ? 'Example: eight filaments I measured. Their phone side is worked out, not measured' : s.estimated ? 'Guessed from your photo until you scan' : 'Drawn from your scan';
    $('caption').textContent = `${where[0].toUpperCase()}${where.slice(1)}. ${kind}.`;
  }
  for (const b of $('designs').children) {
    b.setAttribute('aria-checked', b.value === state.design);
    b.tabIndex = b.value === state.design ? 0 : -1;
  }
}

function drawMarkers() {
  const box = $('markers'), now = step === 'scan' ? nextTouch() : null;
  if (box.children.length !== state.spots.length) {
    box.replaceChildren(...state.spots.map((_, i) => el('button', { className: 'marker', type: 'button', textContent: i + 1 })));
  }
  state.spots.forEach((s, i) => {
    const m = box.children[i], at = now && now.spot === i + 1;
    m.style.left = `${s.x * 100}%`;
    m.style.top = `${s.y * 100}%`;
    m.classList.toggle('now', !!at);
    m.classList.toggle('done', !!now && !at && !todo().some((t) => t.what === now.what && t.trip === now.trip && t.spot === i + 1 && !state.rows.some((r) => sameTouch(r, t))));
    m.setAttribute('aria-label', `Spot ${i + 1}, color ${s.hex}`);
  });
}

// ------------------------------------------------------------ step 1, the art

function placeSpots(places) {
  state.spots = inOrder(places).map(({ x, y }) => ({ x, y, hex: colorAt(pixels, x, y) }));
  changed();
}

async function usePhoto(file) {
  if (!file) return;
  if (state.rows.length && !confirm('Choosing a new photo clears the scan you have. Save it as a file first if you want to keep it. Go on?')) return;
  try {
    const url = await openPhoto(file);
    pixels = await pixelsOf(url);
    state = { ...FRESH, design: state.design, printer: state.printer, count: state.count, photo: url };
    placeSpots(pickSpots(pixels, state.count));
    go('art');
  } catch (problem) {
    alert(problem.message);
  }
}

function drawArt() {
  $('art-tools').hidden = !state.photo;
  $('drop').hidden = !!state.photo;
  $('restart-row').hidden = !state.photo && !state.rows.length;
  if (document.activeElement !== $('title')) $('title').value = state.title;
  const locked = state.rows.length > 0;
  document.querySelectorAll('[name=count]').forEach((r) => { r.checked = +r.value === state.count; r.disabled = locked; });
  $('pick').disabled = locked;
  $('spot-help').textContent = locked
    ? 'The spots are locked because scanning has started. To move them, start over.'
    : 'Drag the numbers onto the colors you want. Pick flat areas bigger than a coin, because the sensor sees a circle about 14 mm wide.';
  $('to-scan').textContent = finished() ? 'See the result' : locked ? 'Keep scanning' : 'Next: scan';
}

function dragging() {
  let held = null;
  const move = (i, x, y) => {
    x = Math.min(0.99, Math.max(0.01, x));
    y = Math.min(0.99, Math.max(0.01, y));
    state.spots[i] = { x, y, hex: colorAt(pixels, x, y) };
    scanCache = null;
    drawMarkers();
  };
  const free = () => step === 'art' && pixels && !state.rows.length;
  $('markers').addEventListener('pointerdown', (e) => {
    const i = [...$('markers').children].indexOf(e.target);
    if (i < 0 || !free()) return;
    held = i;
    e.target.setPointerCapture(e.pointerId);
  });
  $('markers').addEventListener('pointermove', (e) => {
    if (held === null) return;
    const box = $('picture-img').getBoundingClientRect();
    move(held, (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  });
  const drop = () => {
    if (held === null) return;
    held = null;
    placeSpots(state.spots);
  };
  $('markers').addEventListener('pointerup', drop);
  $('markers').addEventListener('pointercancel', drop);
  $('markers').addEventListener('keydown', (e) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const i = [...$('markers').children].indexOf(e.target);
    if (!by || i < 0 || !free()) return;
    e.preventDefault();
    const s = state.spots[i], k = e.shiftKey ? 0.05 : 0.01;
    move(i, s.x + by[0] * k, s.y + by[1] * k);
    save();
  });
}

// ------------------------------------------------------------ step 2, the scan

const HOW = {
  white: ['White paper', 'Lay three sheets of white printer paper on the table. Set the foot on them and hold it still.'],
  black: ['Black paper', 'Set the foot on the black paper. This tells the sensor what no color looks like.'],
  art: ['Spot {n} on your art', 'Set the foot over spot {n} so the color fills the opening. Lift it and set it down again between touches.'],
  'phone black': ['Your phone, screen off', 'Turn the phone screen off and set the foot on the glass.'],
  photo: ['Spot {n} on your phone', 'Open the photo on your phone at full brightness, with night mode and eye comfort off. Zoom in until spot {n} fills the opening, then set the foot down gently.'],
};

function noteScan(words, bad = false) {
  $('scan-note').textContent = words;
  $('scan-note').classList.toggle('bad', bad);
}

function drawScan() {
  const now = nextTouch(), on = !!sensor?.connected, all = todo();
  $('connect').hidden = on || !now;
  $('touch').hidden = !on || !now;
  $('touch').disabled = busy;
  $('undo').hidden = !state.rows.length;
  $('undo').disabled = busy;
  $('save-scan').hidden = !state.rows.length;
  const fill = (s) => s.replaceAll('{n}', now.spot);
  if (!now) {
    $('scan-now').textContent = 'The scan is done';
    $('scan-how').textContent = `All ${all.length} touches are in. Save the scan as a file so you have a copy, then look at the result.`;
  } else if (!on && !state.rows.length) {
    $('scan-now').textContent = 'Connect the sensor';
    $('scan-how').textContent = `Plug the Pico into this computer. The scan is ${all.length} touches: white and black paper, two trips around your art, then the photo on your phone.`;
  } else {
    const [name, how] = HOW[now.what], trip = now.what === 'art' ? (now.trip === 2 ? ', second trip' : ', first trip') : '';
    $('scan-now').textContent = `${fill(name)}${trip}`;
    $('scan-how').textContent = `${fill(how)} This is touch ${now.touch} of 3.`;
  }
  const parts = [['White paper', 'white', 0], ['Black paper', 'black', 0], ['Art, first trip', 'art', 1], ['Art, second trip', 'art', 2], ['Phone, screen off', 'phone black', 0], ['Phone photo', 'photo', 1]];
  $('progress').replaceChildren(...parts.map(([name, what, trip]) => {
    const dots = el('span', { className: 'dots' }), groups = new Map();
    for (const t of all.filter((a) => a.what === what && a.trip === trip)) {
      if (!groups.has(t.spot)) groups.set(t.spot, el('span'));
      const done = state.rows.some((r) => sameTouch(r, t));
      groups.get(t.spot).append(el('i', { className: done ? 'on' : now && sameTouch(now, t) ? 'now' : '' }));
    }
    dots.append(...groups.values());
    return el('div', {}, el('span', { textContent: name }), dots);
  }));
  const last = state.rows.at(-1);
  $('live').hidden = !last;
  if (last) {
    const top = Math.max(...last.counts, 1);
    $('live').replaceChildren(...last.counts.map((c, i) => {
      const bar = el('b');
      bar.style.height = `${Math.max(0, (c / top) * 100)}%`;
      bar.style.background = BAND_COLORS[i];
      return el('div', {}, bar, el('span', { textContent: NM[i] }));
    }));
  }
}

const strength = (rows) => rows.reduce((sum, r) => sum + r.counts.reduce((a, b) => a + b, 0) / r.gain, 0) / Math.max(1, rows.length);

// Is this touch worth keeping? Returns a reason to redo it, or nothing.
function objection(now, reply) {
  if (reply.full || Math.max(...reply.counts) >= FULL_SCALE) return 'That was too bright for the sensor. Turn off the lamp above you and try again.';
  if (reply.moved) return 'The light changed while I was reading. Hold the foot still and try again.';
  if (now.what !== 'black' && reply.room > 0.4) return 'Room light is leaking in under the foot. Press it flat or shade it, then try again.';
  const now1 = strength([{ counts: reply.counts, gain: reply.gain }]), white = state.rows.filter((r) => r.what === 'white');
  if (now.what === 'black' && now1 > 0.5 * strength(white)) return 'That reads almost as bright as the white paper. Is the foot on the black paper?';
  if (now.what === 'phone black' && white.length && now1 > 0.2 * strength(white)) return 'The phone is giving off light. Turn its screen off and try again.';
  const dark = state.rows.filter((r) => r.what === 'phone black');
  if (now.what === 'photo' && now1 < 1.5 * strength(dark) + 0.01) return 'No light from the phone. Is the screen on and at full brightness?';
  return '';
}

async function touch() {
  const now = nextTouch();
  if (busy || !now || !sensor?.connected) return;
  busy = true;
  noteScan('Reading. Hold still.');
  drawScan();
  try {
    const reply = await sensor.read(['white', 'black', 'art'].includes(now.what));
    const problem = objection(now, reply);
    if (problem) throw new Problem(problem);
    state.rows.push({ ...now, counts: reply.counts, gain: reply.gain });
    scanCache = null;
    save();
    noteScan(remark(now) || (saveFailed ? "Got it, but this browser won't let the page save. Keep it open and save the scan as a file when you finish." : 'Got it.'));
  } catch (problem) {
    noteScan(problem.message, true);
  }
  busy = false;
  changed();
}

// After the third touch, point out one that doesn't fit the other two.
function remark(now) {
  if (now.touch !== 3 || !['art', 'photo'].includes(now.what)) return '';
  const three = state.rows.filter((r) => r.what === now.what && r.trip === now.trip && r.spot === now.spot).map((r) => shares(r.counts));
  const apart = Math.max(gap(three[0], three[1]), gap(three[1], three[2]), gap(three[0], three[2]));
  return apart > 12 ? `Got it. The three touches of spot ${now.spot} differ by ${apart.toFixed(0)}, which is a lot. The middle one counts, but you can undo and redo them.` : '';
}

async function connect() {
  if (!canConnect()) {
    noteScan("This browser can't talk to USB. Open the page in Chrome or Edge on a computer.", true);
    return;
  }
  $('connect').disabled = true;
  noteScan('Looking for the sensor.');
  sensor ??= new Sensor({ onDrop: () => { noteScan('The Pico was unplugged. Plug it in and connect again. Your touches are saved.', true); drawScan(); } });
  try {
    await sensor.connect();
    noteScan('Connected.');
  } catch (problem) {
    noteScan(problem.message, true);
  }
  $('connect').disabled = false;
  drawScan();
}

async function openScan(file) {
  if (!file) return;
  try {
    const rows = fromCSV(await file.text(), file.name), spots = Math.max(...rows.map((r) => r.spot));
    read(rows);     // complains if something is missing
    state.count = spots <= 4 ? 4 : 8;
    state.rows = rows;
    if (state.spots.length !== state.count) { state.spots = []; state.photo = null; pixels = null; }
    changed();
    if (finished()) go('result');
    else noteScan(`Opened ${file.name}. ${todo().length - rows.length} touches are still missing.`);
  } catch (problem) {
    noteScan(problem.message, true);
  }
}

// ------------------------------------------------------------ step 3, the result

function drawResult() {
  const s = scan(), v = verdict(s), n = s.spots.length, points = (x) => (x === null ? '' : x < 10 ? x.toFixed(1) : x.toFixed(0));
  const [head, how] = {
    different: [`The photo was clearly off on ${v.clear} of ${n} spots`, `Going around the art a second time moved a spot by ${points(v.again)} points. The photo was ${points(v.photo)} away.`],
    mixed: [`The photo was clearly off on ${v.clear} of ${n} spots`, `That's fewer than three out of four, so call it mixed. A second trip moved a spot by ${points(v.again)} points and the photo was ${points(v.photo)} away.`],
    same: ["The photo was no further off than a second scan", `Going around the art again moved a spot by ${points(v.again)} points, and the photo was only ${points(v.photo)} away. On this piece the sensor can't tell them apart.`],
    unchecked: s.example ? ['Eight filaments and their colors on a phone', `The filament side was measured. The phone side is worked out from a typical screen, which puts the two ${points(v.photo)} points apart.`]
      : ['A guess, until you scan', `These readings are worked out from the colors in your photo. In them, the art and the photo are ${points(v.photo)} points apart.`],
  }[v.result];
  $('verdict').textContent = head;
  $('verdict-how').textContent = `${how} 0 means the same color and 100 means nothing in common.${s.lost ? ` ${s.lost} touches were too bright and were left out.` : ''}`;
  if (!s.spots.includes(chosen)) chosen = s.spots[0];
  const colors = spools(), top = Math.max(40, ...v.spots.map((p) => p.photo));
  $('spot-list').replaceChildren(...v.spots.map((p) => {
    const track = el('span', { className: 'track' }), bar = el('b');
    bar.style.width = `${(p.photo / top) * 100}%`;
    track.append(bar);
    if (p.again !== null) { const mark = el('i'); mark.style.left = `${Math.min(100, (p.again / top) * 100)}%`; track.append(mark); }
    const b = el('button', { type: 'button' }, el('span', { textContent: p.spot }), chip(state.spots[p.spot - 1]?.hex && !s.example ? state.spots[p.spot - 1].hex : colors[p.spot].hex), track, el('span', { textContent: p.photo.toFixed(0) }));
    b.setAttribute('aria-pressed', p.spot === chosen);
    b.setAttribute('aria-label', `Spot ${p.spot}: photo ${p.photo.toFixed(0)} points from the art${p.again === null ? '' : `, second trip ${p.again.toFixed(0)}`}`);
    b.onclick = () => { chosen = p.spot; refresh(); };
    return b;
  }));
  if (v.again !== null) $('spot-list').append(el('p', { className: 'small', textContent: 'Black bar: how far the photo is from the art. Red line: how far a second trip was.' }));
  drawChart(s);
  drawTable(s, v);
}

function drawChart(s) {
  const art = s.art[chosen], photo = s.photo[chosen], top = Math.max(...art, ...photo);
  const key = (color, name) => { const i = el('i'); i.style.background = color; return el('span', {}, i, name); };
  const bars = el('div', { className: 'bars' });
  NM.forEach((nm, i) => {
    const bar = (v, color) => { const b = el('b'); b.style.height = `${(v / top) * 100}%`; b.style.background = color; return b; };
    const col = el('div', { tabIndex: 0 },
      el('span', { className: 'pair' }, bar(art[i], 'var(--art)'), bar(photo[i], 'var(--photo)')),
      el('small', {}, `${nm}`),
      el('span', { className: 'tip' }, `${BAND_NAMES[i]}, ${nm} nm`, el('br'), `art ${(art[i] * 100).toFixed(1)}%, photo ${(photo[i] * 100).toFixed(1)}%`));
    col.setAttribute('aria-label', `${BAND_NAMES[i]}, ${nm} nanometers: art ${(art[i] * 100).toFixed(1)} percent, photo ${(photo[i] * 100).toFixed(1)} percent`);
    bars.append(col);
  });
  const again = el('button', { className: 'link', type: 'button', textContent: `Scan spot ${chosen} again`, hidden: s.estimated });
  again.onclick = () => {
    if (!confirm(`This throws away the touches of spot ${chosen} on the art and the photo, so you can redo them. Go on?`)) return;
    state.rows = state.rows.filter((r) => r.spot !== chosen);
    changed();
    go('scan');
  };
  $('chart').replaceChildren(el('div', { className: 'chart-head' }, el('h3', { textContent: `Light from spot ${chosen}` }), el('span', { className: 'legend' }, key('var(--art)', 'art'), key('var(--photo)', 'photo'))), bars, el('p', { className: 'small', textContent: 'Each pair is one color of light, in nanometers. Taller means a bigger share of the light.' }), again);
}

function drawTable(s, v) {
  const row = (tag, cells) => el('tr', {}, ...cells.map((c) => el(tag, { textContent: c })));
  const body = v.spots.flatMap((p) => ['art', 'photo'].map((side) => row('td', [p.spot, side, ...s[side][p.spot].map((r) => `${(r * 100).toFixed(1)}%`), side === 'photo' ? p.photo.toFixed(1) : p.again === null ? '' : p.again.toFixed(1)])));
  $('table').replaceChildren(el('table', {}, el('thead', {}, row('th', ['Spot', 'Side', ...NM, 'Gap'])), el('tbody', {}, ...body)),
    el('p', { className: 'small', textContent: 'On the art lines the gap is between the two trips. On the photo lines it is between the photo and the art.' }));
}

// ------------------------------------------------------------ step 4, the print

function drawPrint() {
  const d = DESIGNS[state.design], single = PRINTERS[state.printer].slots === 1;
  $('print-name').textContent = d.name;
  $('print-what').textContent = d.what;
  $('printer').value = state.printer;
  document.querySelectorAll('[name=match]').forEach((r) => { r.checked = r.value === state.match; });
  document.querySelectorAll('[name=base]').forEach((r) => { r.checked = r.value === state.base; });
  $('match-choice').hidden = single;
  $('loose-row').hidden = state.design !== 'stamps' || single;
  $('loose').checked = state.loose;
  const now = spools(), s = scan();
  $('picks').replaceChildren(...s.spots.map((spot) => {
    const pick = el('select', {}, ...SPOOLS.map((p) => el('option', { value: p.id, textContent: plasticFor(p), selected: p.id === now[spot].id })));
    pick.onchange = () => { state.picks = { ...state.picks, [spot]: pick.value }; changed(); };
    return el('label', {}, `Spot ${spot}`, chip(now[spot].hex), pick);
  }));
  if (Object.keys(state.picks).length) {
    const back = el('button', { className: 'link', type: 'button', textContent: 'Go back to the closest colors' });
    back.onclick = () => { state.picks = {}; changed(); };
    $('picks').append(back);
  }
  let made;
  try {
    made = plates();
  } catch (problem) {
    $('plates-title').hidden = true;
    $('plates').replaceChildren(el('li', { textContent: problem.message }));
    return;
  }
  $('plates-title').hidden = false;
  $('plates').replaceChildren(...made.map((p) => {
    const load = el('ul', { className: 'load' }, ...p.load.map((f, i) => el('li', {}, chip(f.hex), single ? `${i ? 'then' : 'first'} ${plasticFor(f)}` : `${i + 1}. ${plasticFor(f)}`)));
    const get = el('button', { className: 'button', type: 'button', textContent: single ? 'Get the STL' : 'Get the 3MF' });
    get.onclick = () => download(p, get);
    const buttons = el('div', { className: 'row' }, get);
    if (!single) {
      const parts = el('button', { className: 'link', type: 'button', textContent: 'STL parts' });
      parts.onclick = () => download({ ...p, asStl: true }, parts);
      buttons.append(parts);
    }
    if (!s.estimated || state.photo) {
      const small = sample(p);
      if (small) {
        const one = el('button', { className: 'link', type: 'button', textContent: small.label });
        one.onclick = () => download(small, one);
        buttons.append(one);
      }
    }
    const name = made.length > 1 ? `Print ${p.number} of ${made.length}` : 'One print';
    return el('li', {}, el('strong', { textContent: single ? name : `${name}, ${time(p)}` }), load, buttons);
  }));
  const plain = s.spots.filter((spot) => now[spot].id === base().id);
  if (plain.length) {
    $('plates').append(el('li', { className: 'small', textContent: `${plain.length > 1 ? `Spots ${list(plain)} print` : `Spot ${plain[0]} prints`} in the same filament as the base, so ${plain.length > 1 ? 'they show' : 'it shows'} up only as raised lines. A black base or another color makes ${plain.length > 1 ? 'them' : 'it'} stand out.` }));
  }
  $('plates').append(el('li', { className: 'small', textContent: single
    ? 'Use 0.2 mm layers. Print the first 1.0 mm in the base color, then add a color change at 1.2 mm, where the color starts.'
    : 'Use 0.2 mm layers and no supports. In the slicer\'s Others tab, set the prime tower to 60 mm wide with a Rectangle wall, then drag it to the middle of the back edge. The usual square tower doesn\'t fit behind an 8 inch sheet.' }));
}

// OrcaSlicer's Snapmaker U1 estimates come to 18 to 21 minutes a pattern, whatever the design.
function time(p) {
  const hours = Math.max(0.5, Math.round((p.tiles.length * 19.5) / 30) / 2);
  return `about ${hours === 0.5 ? 'half an hour' : hours === 1 ? 'an hour' : `${Math.floor(hours)}${hours % 1 ? '\u00bd' : ''} hours`} on a U1`;
}

// The smallest piece of a print worth trying first.
function sample(p) {
  if (p.items) return p.items.length > 1 ? { ...p, items: p.items.slice(0, 1), tiles: p.items[0], file: `try-one-${p.design}`, label: p.design === 'cards' ? 'Try one card first' : 'Try one stamp first', load: p.load } : null;
  if (p.to - p.from < 2) return null;
  const spot = new Set(p.tiles.map((t) => t.spot)), first = [...spot][0];
  const row = p.design === 'numbers' ? p.tiles.filter((t) => t.spot === first) : p.tiles.filter((t) => t.row === p.from);
  return { ...p, to: p.from + 1, tiles: row, file: `try-one-row-${p.design}`, label: 'Try one row first' };
}

const startWorker = () => (globalThis.ART_SPECTRUM ? globalThis.ART_SPECTRUM.worker() : new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }));
function make(plate) {
  return new Promise((done, fail) => {
    const worker = startWorker();
    worker.onmessage = ({ data }) => {
      if (data.say) $('print-note').textContent = `${data.say}.`;
      else {
        worker.terminate();
        data.file ? done(data.file) : fail(new Problem(data.problem));
      }
    };
    worker.onerror = () => { worker.terminate(); fail(new Problem("The file builder couldn't start. Reload the page and try again.")); };
    worker.postMessage({ plate, bed: PRINTERS[state.printer].bed, wasm: globalThis.ART_SPECTRUM?.wasm });
  });
}

function give(name, bytes, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const slug = () => (title() || 'my-art').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-art';
async function download(plate, button) {
  if (document.querySelector('.plates button:disabled')) return;
  const name = button.textContent, all = document.querySelectorAll('.plates button');
  all.forEach((b) => { b.disabled = true; });
  button.textContent = 'Making it';
  $('print-note').classList.remove('bad');
  try {
    const file = await make({ ...plate, file: `${slug()}-${plate.file}` });
    give(file.name, file.bytes);
    $('print-note').textContent = `Saved ${file.name} (${(file.bytes.length / 1e6).toFixed(1)} MB). Open it in your slicer.`;
  } catch (problem) {
    $('print-note').textContent = problem.message;
    $('print-note').classList.add('bad');
  }
  button.textContent = name;
  all.forEach((b) => { b.disabled = false; });
}

// ------------------------------------------------------------ play and build

const levels = shares([...EXAMPLE[3].light]);
function drawPlay() {
  const canvas = $('play-canvas'), side = canvas.clientWidth, ratio = Math.min(2, devicePixelRatio || 1);
  if (!side) return;
  canvas.width = canvas.height = side * ratio;
  const total = levels.reduce((a, b) => a + b, 0) || 1, now = levels.map((v) => v / total);
  const color = SPOOLS.find((s) => s.id === $('preset').value)?.hex || '#6d7a80';
  drawPattern(canvas.getContext('2d'), now.map((v) => v * v).map((v, _, a) => v / a.reduce((x, y) => x + y, 0)), color, canvas.width / 2, canvas.width / 2, canvas.width);
  [...$('sliders').children].forEach((row, i) => { row.querySelector('input').value = levels[i]; row.querySelector('output').textContent = `${Math.round(now[i] * 100)}%`; });
}

function setUpPlay() {
  $('sliders').append(...NM.map((nm, i) => {
    const dot = el('i'), range = el('input', { type: 'range', min: 0, max: 0.6, step: 0.005 });
    dot.style.background = BAND_COLORS[i];
    range.setAttribute('aria-label', `${BAND_NAMES[i]}, ${nm} nanometers`);
    range.oninput = () => {
      levels[i] = +range.value;
      if (!levels.some((v) => v > 0)) levels[i] = 0.005;
      drawPlay();
    };
    return el('label', {}, dot, el('span', { textContent: `${nm} ${BAND_NAMES[i]}` }), range, el('output'));
  }));
  $('preset').append(...SPOOLS.map((s) => el('option', { value: s.id, textContent: plasticFor(s), selected: s === EXAMPLE[3] })));
  $('preset').onchange = () => { shares([...SPOOLS.find((s) => s.id === $('preset').value).light]).forEach((v, i) => { levels[i] = v; }); drawPlay(); };
}

const PICO = ['code.py', 'lib/adafruit_as7341.mpy', 'lib/adafruit_bus_device/__init__.py', 'lib/adafruit_bus_device/i2c_device.mpy', 'lib/adafruit_register/__init__.mpy', 'lib/adafruit_register/i2c_bit.mpy', 'lib/adafruit_register/i2c_bits.mpy', 'lib/adafruit_register/i2c_struct.mpy'];
async function picoFiles() {
  if (globalThis.ART_SPECTRUM) return globalThis.ART_SPECTRUM.pico;
  return Promise.all(PICO.map(async (path) => {
    const got = await fetch(`pico/${path}`);
    if (!got.ok) throw new Problem("Couldn't fetch the program. Check your internet and try again.");
    return [path, new Uint8Array(await got.arrayBuffer())];
  }));
}

const PICO_ZIP = "I saved pico.zip. Unzip it and drag what's inside onto CIRCUITPY.";
async function install(justZip) {
  const say = (words, bad) => { $('install-note').textContent = words; $('install-note').classList.toggle('bad', !!bad); };
  try {
    const files = await picoFiles();
    if (justZip || !window.showDirectoryPicker) {
      give('pico.zip', await zip(files), 'application/zip');
      say(justZip ? PICO_ZIP : `This browser can't write to the drive itself. ${PICO_ZIP}`);
      return;
    }
    let drive;
    try { drive = await window.showDirectoryPicker({ id: 'circuitpy', mode: 'readwrite' }); } catch { return; }
    const names = [];
    for await (const name of drive.keys()) names.push(name);
    if (!names.includes('boot_out.txt')) throw new Problem("That isn't the CIRCUITPY drive. Pick the drive called CIRCUITPY, which has a file named boot_out.txt.");
    if (names.includes('code.py') && !confirm('This replaces code.py on the Pico. The old one is kept beside it as code-before.txt. Go on?')) return;
    if (names.includes('code.py')) {
      const old = await (await drive.getFileHandle('code.py')).getFile(), copy = await (await drive.getFileHandle('code-before.txt', { create: true })).createWritable();
      await copy.write(await old.arrayBuffer());
      await copy.close();
    }
    // The program goes last, so the Pico never starts it before its libraries are there.
    for (const [path, bytes] of [...files.slice(1), files[0]]) {
      say(`Copying ${path}`);
      let folder = drive;
      const way = path.split('/');
      for (const name of way.slice(0, -1)) folder = await folder.getDirectoryHandle(name, { create: true });
      const out = await (await folder.getFileHandle(way.at(-1), { create: true })).createWritable();
      await out.write(bytes);
      await out.close();
    }
    say('Done. Go to Scan and connect the sensor.');
  } catch (problem) {
    say(problem instanceof Problem ? problem.message : `The drive wouldn't take the files (${problem.message}). Download them instead and drag them over.`, true);
  }
}

// ------------------------------------------------------------ putting it together

function refresh() {
  ({ art: drawArt, scan: drawScan, result: drawResult, print: drawPrint })[step]();
  drawStage();
}
function changed() {
  scanCache = null;
  save();
  refresh();
}
function go(to) {
  step = to;
  for (const tab of document.querySelectorAll('[role=tab]')) {
    const on = tab.id === `tab-${to}`;
    tab.setAttribute('aria-selected', on);
    tab.tabIndex = on ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !on;
  }
  refresh();
}

function arrows(box, items, act) {
  box.addEventListener('keydown', (e) => {
    const all = [...items()], i = all.indexOf(document.activeElement), by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by || i < 0) return;
    e.preventDefault();
    const to = all[(i + by + all.length) % all.length];
    act(to);
    to.focus();
  });
}

function setUp() {
  document.querySelectorAll('[role=tab]').forEach((t) => { t.onclick = () => go(t.id.slice(4)); });
  arrows(document.querySelector('.tabs'), () => document.querySelectorAll('[role=tab]'), (t) => go(t.id.slice(4)));
  $('designs').append(...Object.entries(DESIGNS).map(([id, d]) => {
    const b = el('button', { type: 'button', value: id, textContent: d.name });
    b.setAttribute('role', 'radio');
    b.onclick = () => { state.design = id; changed(); };
    return b;
  }));
  arrows($('designs'), () => $('designs').children, (b) => b.click());
  $('lights').append(...BAND_COLORS.map((c) => { const i = el('i'); i.style.background = c; return i; }));
  $('printer').append(...Object.entries(PRINTERS).map(([id, p]) => el('option', { value: id, textContent: p.name })));

  $('photo').onchange = (e) => { usePhoto(e.target.files[0]); e.target.value = ''; };
  $('stage').addEventListener('dragover', (e) => e.preventDefault());
  $('drop').addEventListener('dragover', (e) => { e.preventDefault(); $('drop').classList.add('over'); });
  $('drop').addEventListener('dragleave', () => $('drop').classList.remove('over'));
  for (const id of ['drop', 'stage']) $(id).addEventListener('drop', (e) => { e.preventDefault(); $('drop').classList.remove('over'); usePhoto(e.dataTransfer.files[0]); });
  $('title').oninput = (e) => { state.title = e.target.value; save(); };
  document.querySelectorAll('[name=count]').forEach((r) => { r.onchange = () => { state.count = +r.value; state.picks = {}; placeSpots(pickSpots(pixels, state.count)); }; });
  $('pick').onclick = () => placeSpots(pickSpots(pixels, state.count));
  $('to-scan').onclick = () => go(finished() ? 'result' : 'scan');
  $('restart').onclick = () => {
    if (!confirm('This clears the photo, the spots and the scan from this browser. Save the scan as a file first if you want to keep it. Go on?')) return;
    state = { ...FRESH };
    pixels = null;
    changed();
    go('art');
  };
  dragging();

  $('connect').onclick = connect;
  $('touch').onclick = touch;
  $('undo').onclick = () => { state.rows.pop(); noteScan('Took back the last touch.'); changed(); };
  $('save-scan').onclick = () => give(`${slug()}-scan.csv`, toCSV(state.rows), 'text/csv');
  $('open-scan').onchange = (e) => { openScan(e.target.files[0]); e.target.value = ''; };
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || step !== 'scan' || e.repeat || e.target.closest('button, input, select, a, summary, label')) return;
    e.preventDefault();
    touch();
  });

  $('sheet').onclick = (e) => {
    const x = e.offsetX * perPixel, y = e.offsetY * perPixel;
    const hit = shown?.spots.find((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
    if (hit) { chosen = hit.tile.spot; go('result'); }
  };
  $('printer').onchange = (e) => { state.printer = e.target.value; changed(); };
  document.querySelectorAll('[name=match]').forEach((r) => { r.onchange = () => { state.match = r.value; state.picks = {}; changed(); }; });
  document.querySelectorAll('[name=base]').forEach((r) => { r.onchange = () => { state.base = r.value; changed(); }; });
  $('loose').onchange = (e) => { state.loose = e.target.checked; changed(); };
  $('install').onclick = () => install(false);
  $('install-zip').onclick = () => install(true);
  setUpPlay();
  new ResizeObserver(() => requestAnimationFrame(() => { drawStage(); drawPlay(); })).observe(document.body);
}

load();
setUp();
if (state.photo) {
  try { pixels = await pixelsOf(state.photo); } catch { state = { ...state, photo: null, spots: [] }; }
}
await document.fonts.ready;
try {
  go(finished() ? 'result' : state.rows.length ? 'scan' : 'art');
} catch (problem) {
  // A saved scan that can't be read shouldn't lock anyone out of the page.
  state.rows = [];
  go('scan');
  noteScan(`The saved scan has a problem, so I set it aside. ${problem.message}`, true);
}
drawPlay();
