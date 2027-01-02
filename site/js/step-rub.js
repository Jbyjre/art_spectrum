// Step 3: find out where the art is bumpy and where it dips. With the sensor,
// with a crayon rubbing, or by painting it on.

import { Problem } from './bands.js';
import { connectBox } from './connect.js';
import { apart, shares } from './match.js';
import { levelOf } from './derive.js';
import { $, drawLace, give, lightLine, make, say, swatch } from './page.js';
import { openPhoto, pictureFrom } from './photo.js';
import { slideOf, toCsv } from './readings.js';
import { handFrom, judge, soFar, swapped, Watcher } from './rub.js';
import { readRubbing, SIZE } from './rubbing.js';
import { play, sounds } from './sounds.js';
import { keepHand } from './store.js';

const TOOLS = { slide: 'Sensor', rubbing: 'Crayon rubbing', paint: 'Paint it' };
// `paper` is what the next slide is for when it isn't the art: 'table', 'white' or 'black'.
let link = null, tool = 'slide', chosen = 0, row = 0, paper = null, skipped = false, usual = 3, stay = false, shownHow = false, brush = { deep: true, size: 0.03 };
let levels = [], drawnAt = 0;
// Another photo has other parts.
export const forgetRub = () => { chosen = -1; row = 0; levels = []; if (paper !== 'table') paper = null; };
// After Start over it's like the first visit: how to hold the sensor, and the table before anything else.
export const firstRub = () => { forgetRub(); keepHand(null); paper = null; tool = 'slide'; usual = 3; skipped = stay = shownHow = false; };

// Points inside one of a blob's rings, by the even-odd rule.
const within = (rings, [x, y]) => rings.reduce((odd, ring) => ring.reduce((o, [ax, ay], i) => { const [bx, by] = ring[(i + 1) % ring.length]; return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !o : o; }, odd), false);
const areas = (app) => app.fitting?.areas || [];
const blobAt = (app, point) => areas(app).findIndex((a) => within(a.outline, point));
const whole = ({ work: { crop } }, [u, v]) => [crop.left + u * (crop.right - crop.left), crop.top + v * (crop.bottom - crop.top)].map((n) => +n.toFixed(4));

// Which blob a mark is on, going by where it lies now.
function blobOf(app, mark) {
  if (mark.kind === 'paint') return blobAt(app, mark.points[mark.points.length >> 1]);
  if (mark.at) return blobAt(app, mark.at);
  const count = {};
  for (let i = 0; i <= 12; i++) { const b = blobAt(app, mark.from.map((v, c) => v + ((mark.to[c] - v) * i) / 12)); if (b >= 0) count[b] = (count[b] || 0) + 1; }
  const best = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  return best !== undefined && count[best] > 3 ? +best : -1;
}
const placed = (app) => app.derived.marks.map((mark, i) => ({ mark, saved: app.work.marks[i], blob: blobOf(app, mark) }));

// How many parts of the art have been scanned or painted, for step 5.
export function scanned(app) {
  const marks = placed(app).filter((p) => p.blob >= 0);
  return { all: areas(app).length, done: new Set(marks.map((p) => p.blob)).size, painted: marks.some((p) => p.mark.kind === 'paint') };
}

// "gray", or "green, top left" when there is more than one green blob.
export function blobNames(app) {
  const list = areas(app), names = list.map((a) => {
    const name = app.derived.colors[a.color]?.name || 'shape', [x, y] = a.middle;
    if (list.filter((b) => b.color === a.color).length < 2) return name;
    const up = y < 0.36 ? 'top' : y > 0.64 ? 'bottom' : '', side = x < 0.36 ? 'left' : x > 0.64 ? 'right' : '';
    return `${name}, ${[up, side].filter(Boolean).join(' ') || 'middle'}`;
  });
  return names.map((n, i) => {
    const same = list.filter((_, k) => names[k] === n), at = same.indexOf(list[i]), other = same[1 - at];
    if (same.length === 2 && /, (left|right|middle)$/.test(n) && Math.abs(list[i].middle[1] - other.middle[1]) > 0.04) return n.replace(', ', list[i].middle[1] < other.middle[1] ? ', upper ' : ', lower ');
    return at ? `${n} ${at + 1}` : n;
  });
}

const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;
const sameRow = (mark, r) => mark.kind === 'slide' && near(mark.from, r.from) && near(mark.to, r.to);
const sizeOf = ({ outline }) => outline.reduce((sum, ring) => sum + Math.abs(ring.reduce((s, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return s + x * v - u * y; }, 0)), 0);

// The first row of a blob nobody has slid over yet, or -1.
function openRow(app, blob) {
  const mine = placed(app).filter((p) => p.blob === blob).map((p) => p.mark);
  return (areas(app)[blob]?.rows || []).findIndex((r) => !mine.some((m) => sameRow(m, r)));
}
const hasRoom = (app, blob) => openRow(app, blob) >= 0, freeRow = (app, blob) => Math.max(0, openRow(app, blob));
// Big blobs show the most, so they come first.
function nextBlob(app, after = -1) {
  const has = new Set(placed(app).map((p) => p.blob)), open = areas(app).map((a, i) => ({ i, size: sizeOf(a) })).filter(({ i }) => !has.has(i) && i !== after).sort((a, b) => b.size - a.size);
  return open.length ? open[0].i : -1;
}
function pick(app, blob, next = freeRow(app, blob)) {
  if (blob < 0) return;
  chosen = blob;
  row = next;
}

export function rubStage(app) {
  if (!areas(app).length) return {};
  const all = placed(app), done = [...new Set(all.map((p) => p.blob).filter((b) => b >= 0))], down = watcher.down && !paper;
  return {
    areas: areas(app), chosen: tool === 'paint' ? undefined : chosen, done, marks: app.derived.marks, row: tool === 'slide' && !paper ? areas(app)[chosen]?.rows[row] : null,
    progress: down ? levels.length / (usual * 80) : 0, brush: tool === 'paint' ? { deep: brush.deep, r: brush.size } : null,
  };
}

const watcher = new Watcher();

export function setUpRub(app) {
  const note = $('rub-note'), rowNow = () => areas(app)[chosen]?.rows[row];
  let aimed = false;          // the arrow was on screen when the sensor came down

  // Someone who waits for it to start gets told how, after a while.
  let since = performance.now();
  setInterval(() => {
    if (!link?.streaming || app.step !== 'rub' || watcher.down || document.hidden) since = performance.now();
    $('no-start').hidden = performance.now() - since < 20000;
  }, 1000);

  watcher.landed = () => {
    since = performance.now();
    $('no-start').hidden = true;
    levels = [];
    aimed = !paper && !!rowNow();
    app.sliding = true;
    play('down');
    say(note, paper ? `Reading the ${paper === 'table' ? 'table' : 'paper'}.` : aimed ? 'Reading. Lift at the arrow.' : 'The shapes are not ready yet. Lift, and wait for the arrow.');
    app.draw();
  };
  watcher.lifted = (samples) => {
    app.sliding = false;
    if (paper === 'table') readTable(samples);
    else if (paper) readPaper(samples);
    else if (aimed && rowNow()) keepSlide(samples);
    else {
      remember(samples, { ok: false, words: 'There was no arrow yet.' }, { name: '' });
      say(note, 'There was no arrow yet, so that slide was not used. Slide again when the arrow shows.', true);
    }
    app.draw();
  };

  watcher.cut = (samples) => {
    app.sliding = false;
    remember(samples, { ok: false, words: 'It got cut off.' }, { name: paper === 'table' ? 'table' : paper ? `${paper} paper` : blobNames(app)[chosen] || '' });
    say(note, 'That slide got cut off, so it was not used. Nothing else changed. Slide there again.', true);
    if (!paper) app.touch(chosen);
    app.draw();
  };

  // Good or bad, every slide is remembered. Its id goes with the mark it made.
  function remember(samples, said, about) {
    const slide = slideOf(samples, said, link, { piece: app.work.piece, ...about });
    app.readings.add(slide).then(() => countReadings(app));
    play(said.ok ? 'kept' : 'again');
    return slide.id;
  }

  // The light a smooth table sends back changes only because the hand moves. How
  // much that is tells where rough begins for this hand, also for earlier slides.
  function readTable(samples) {
    const said = judge(samples), hand = handFrom(said);
    remember(samples, said, { name: 'table' });
    if (!said.ok) return say(note, said.words, true);
    if (!hand) return say(note, 'The light jumped a lot on that table. Stand the sensor up more, like a pencil, and use something smooth and hard, like a desk or a book cover. Then slide again.', true);
    paper = null;
    app.work.hand = keepHand(hand);
    $('hold-how').open = false;
    say(note, `Got it. On something smooth, your hand changes the light by ${Math.max(1, Math.round(100 * hand))}%. Only more than that counts as rough.`);
    app.changed();
  }

  function readPaper(samples) {
    const said = judge(samples, { bands: true }), { work } = app, both = { ...work.paper, [paper]: said.light };
    remember(samples, said, { name: `${paper} paper` });
    if (!said.ok) return say(note, said.words, true);
    const turned = swapped(both);
    work.paper = turned ? { white: both.black, black: both.white } : both;
    say(note, turned ? 'Got both papers. They came the other way around, so the page switched them.' : `Got the ${paper} paper.`);
    paper = paper === 'white' && !both.black ? 'black' : null;
    app.changed();
  }

  function keepSlide(samples) {
    const { work, derived } = app, said = judge(samples, { hand: work.hand }), r = rowNow(), blob = chosen, name = blobNames(app)[blob], from = whole(app, r.from), to = whole(app, r.to), readings = remember(samples, said, { name, from, to });
    if (!said.ok) {
      say(note, `${said.words} Nothing was changed.`, true);
      app.touch(blob);
      return;
    }
    usual = Math.min(8, Math.max(1.5, said.long));
    const before = derived.marks.findIndex((m) => sameRow(m, r)), light = said.light.map((v) => +v.toPrecision(5));
    const mark = { kind: 'slide', name, readings, from, to, dips: said.dips, rough: said.rough, light, swing: +said.swing.toFixed(3) };
    if (!work.marks.some((m) => m.kind === 'slide')) $('hold-how').open = false;
    work.marks = [...work.marks.filter((_, i) => i !== before), mark];
    const other = looksLike(app, light, areas(app)[blob].color);
    app.changed();
    app.touch(blob);
    if (stay) pick(app, blob);
    else { const next = nextBlob(app); if (next >= 0) pick(app, next); else pick(app, blob); }
    say(note, `Kept, on the ${name}. ${said.words}${other ? ` The paint looked more like the ${other}. If you were on that one, open All parts and move the slide there.` : ''}`);
  }

  function live() {
    const r = aimed && rowNow(), said = r && soFar(watcher.slide, usual, app.work.set.sense, app.work.hand);
    if (!said) return;
    app.touch(chosen, { kind: 'slide', from: r.from, to: r.to, dips: said.dips.map((d) => d ?? 0) });
    app.drawStage();
  }

  link = connectBox($('sensor-box'), {
    sample: (s) => {
      watcher.hear(s);
      if (!watcher.down || !s.lit) return;
      levels.push(watcher.level);
      const time = performance.now();
      if (time - drawnAt < 60) return;
      drawnAt = time;
      lightLine($('light'), levels, usual * 80);
      if (!paper) live();
    },
    changed: (now) => { if (!now.ready && watcher.down) watcher.drop(); else app.draw(); },
  });
  $('hold').onclick = () => { watcher.hold(!watcher.byHand); app.draw(); };
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || app.step !== 'rub' || !link.ready || /^(INPUT|SELECT|TEXTAREA|BUTTON|SUMMARY)$/.test(e.target.tagName)) return;
    e.preventDefault();
    if (!e.repeat) { watcher.hold(!watcher.byHand); app.draw(); }
  });
  $('skip').onclick = () => { const next = nextBlob(app, chosen); if (next >= 0) pick(app, next); else pick(app, (chosen + 1) % areas(app).length); say(note, ''); app.draw(); };
  $('stay').onchange = (e) => { stay = e.target.checked; if (stay) pick(app, chosen); app.draw(); };
  $('tools').append(...Object.entries(TOOLS).map(([id, words]) => make('button', { type: 'button', className: 'chip', data: { tool: id }, textContent: words, onclick: () => { tool = id; paper = null; say(note, ''); app.draw(); } })));

  $('table').onclick = $('table-again').onclick = () => { paper = paper === 'table' ? null : 'table'; skipped ||= !paper; say(note, ''); app.draw(); };
  for (const which of ['white', 'black']) $(`paper-${which}`).onclick = () => { paper = paper === which ? null : which; say(note, ''); app.draw(); };
  $('paper-forget').onclick = () => { app.work.paper = { white: null, black: null }; app.changed(); };

  $('brush-lace').onclick = () => { brush.deep = true; app.draw(); };
  $('brush-smooth').onclick = () => { brush.deep = false; app.draw(); };
  $('brush-size').oninput = (e) => { brush.size = +e.target.value; app.draw(); };

  $('rubbing').onchange = async ({ target }) => {
    const [file] = target.files, blob = chosen, area = areas(app)[blob], { map } = app.derived;
    target.value = '';
    if (!file || !area) return;
    say(note, 'Reading the rubbing');
    try {
      const picture = await pictureFrom((await openPhoto(file)).photo), canvas = document.createElement('canvas');
      canvas.width = 420;
      canvas.height = Math.round((420 * picture.naturalHeight) / picture.naturalWidth);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const dips = readRubbing(ctx.getImageData(0, 0, canvas.width, canvas.height)), xs = area.outline.flat().map((p) => p[0]), ys = area.outline.flat().map((p) => p[1]), name = blobNames(app)[blob];
      if (app.derived.map !== map) return;        // somebody went on to another piece
      const others = placed(app).filter((p) => p.blob !== blob || p.mark.kind !== 'rubbing').map((p) => p.saved);
      app.work.marks = [...others, { kind: 'rubbing', name, size: SIZE, dips, at: whole(app, area.middle), from: whole(app, [Math.min(...xs), Math.min(...ys)]), to: whole(app, [Math.max(...xs), Math.max(...ys)]) }];
      app.changed();
      app.touch(blob);
      const next = nextBlob(app);
      if (next >= 0) pick(app, next);
      say(note, `Put the rubbing on the ${name}.`);
      app.draw();
    } catch (problem) {
      app.explain(note, problem instanceof Problem ? problem : new Problem('That rubbing could not be read. Try another photo of it.'));
    }
  };
  // Every slide so far is read again with this, so nothing has to be done over.
  $('sense').oninput = (e) => { app.work.set.sense = +(3 ** -e.target.value).toFixed(3); app.changed('sense'); if (areas(app)[chosen]) app.touch(chosen); };
  $('sounds').onchange = (e) => { sounds.on = e.target.checked; };
  $('kept-readings').ontoggle = () => countReadings(app);
  $('csv').onclick = async () => give(`${app.label()} readings.csv`, toCsv(await app.slidesOf(app.work)), 'text/csv');
  $('to-shape').onclick = () => app.go('shape');
}

async function countReadings(app) {
  if (!$('kept-readings').open) return;
  const slides = await app.slidesOf(app.work), count = slides.reduce((n, s) => n + s.lines.split('\n').length, 0);
  $('reading-count').textContent = slides.length ? `${count} readings from ${slides.length} ${slides.length > 1 ? 'slides' : 'slide'}, also the ones that were not used.` : 'None yet. Every slide you make is kept.';
  $('csv').hidden = !slides.length;
}

// The name of another color the slide fits much better than its own, or ''.
function looksLike(app, light, color) {
  const { colors, white } = app.derived, { paper: { white: sheet, black } } = app.work;
  if (!sheet && placed(app).filter((p) => p.mark.kind === 'slide').length < 3) return '';
  const mine = shares(levelOf(light, white, black)), off = colors.map((c) => apart(mine, c.photo)), best = off.indexOf(Math.min(...off));
  return best !== color && off[color] - off[best] > 14 ? colors[best].name : '';
}

// Taps and brush strokes on the photo while this step shows.
export function pickedOnPhoto(app, u, v) {
  const blob = blobAt(app, [u, v]);
  if (blob < 0) return;
  // Tapping the same blob again goes to its next row.
  if (blob === chosen) row = (row + 1) % areas(app)[blob].rows.length; else pick(app, blob);
  app.draw();
}
export function painted(app, points, done) {
  const { left, right, top, bottom } = app.work.crop, inside = ([x, y]) => [(x - left) / (right - left), (y - top) / (bottom - top)];
  const blob = blobAt(app, inside(points.at(-1))) >= 0 ? blobAt(app, inside(points.at(-1))) : blobAt(app, inside(points[0]));
  if (!done) {
    if (blob >= 0) app.touch(blob, { kind: 'paint', deep: brush.deep, r: brush.size, points: points.map(inside) });
    return;
  }
  if (!points.some((p) => blobAt(app, inside(p)) >= 0)) { app.draw(); return; }
  app.work.marks = [...app.work.marks, { kind: 'paint', deep: brush.deep, r: +(brush.size * (right - left)).toFixed(4), points: points.map((p) => p.map((v) => +v.toFixed(4))) }];
  app.changed();
  if (blob >= 0) app.touch(blob);
}

// The LEDs go off while another step shows.
export function restSensor() {
  if (watcher.down) watcher.drop();
  if (link?.streaming) link.halt();
}

export function drawRubStep(app) {
  const list = areas(app), { work, derived } = app, names = blobNames(app), all = placed(app), on = link.ready && !link.trouble, has = new Set(all.map((p) => p.blob));
  if (chosen < 0 || chosen >= list.length) { chosen = 0; pick(app, Math.max(0, nextBlob(app))); if (!list.length) chosen = -1; }
  if (!list[chosen]?.rows[row]) row = 0;
  const wants = tool === 'slide', slid = work.marks.some((m) => m.kind === 'slide');
  // The very first slide goes over a table, unless someone would rather not.
  if (on && wants && !paper && !skipped && !work.hand && !slid) paper = 'table';
  if (on && !slid && !shownHow) { shownHow = true; $('hold-how').open = true; }
  if (link.ready && wants !== link.streaming) { if (wants) { watcher.reset(); link.go(); } else link.halt(); }

  document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === tool));
  for (const id of Object.keys(TOOLS)) $(`with-${id}`).hidden = id !== tool;
  const every = list.length > 0 && list.every((_, i) => has.has(i)), rows = list[chosen]?.rows.length || 0;
  const nextRow = () => `the ${names[chosen]}${rows > 1 && row > 0 ? `, row ${row + 1} of ${rows}` : ''}. On your art, slide from the dot to the arrow in about 3 seconds, then lift.`;
  const now = () => {
    if (tool === 'slide' && !on) return 'Plug in the Pico, then press the button.';
    if (paper === 'table') return 'First, slide over a smooth table for about 3 seconds, then lift. This shows the page how steady your hand is.';
    if (!list.length) return app.finding ? 'Looking for the shapes.' : 'One moment. The sculpture is being made.';
    if (tool === 'paint') return 'Paint on the photo where the pattern should go.';
    if (tool === 'rubbing') return `Next: the ${names[chosen]}. Click another part on the photo to change that.`;
    if (paper) return `Rest the sensor on the ${paper} paper for 2 seconds, then lift it.`;
    if (watcher.down) return `Reading the ${names[chosen]}.`;
    if (every) return `Every part is done, so press Next.${hasRoom(app, chosen) ? ` For more detail, slide over the ${names[chosen]} too, from the dot to the arrow.` : ''}`;
    return `Next: ${nextRow()}`;
  };
  $('rub-now').textContent = now();
  $('rub-intro').hidden = on || tool !== 'slide';
  $('while-on').hidden = !on;
  $('first-time').hidden = on;
  $('scans-words').textContent = `All parts (${has.size - has.has(-1)} of ${list.length} done)`;
  // Without a scan this step is only skipped, so the big button belongs to the sensor.
  $('to-shape').textContent = work.marks.length ? 'Next: Sculpture' : 'Skip this step';
  $('to-shape').classList.toggle('quiet', !work.marks.length);
  $('table').hidden = !on || paper !== 'table';
  $('table-again').hidden = !on || paper === 'table';
  $('hold').disabled = !on;
  $('table-again').textContent = work.hand ? 'Slide over the table again' : 'Slide over a table first';
  $('hold').textContent = watcher.byHand ? 'Stop' : 'Start by hand';
  $('stay').checked = stay;
  $('sounds').checked = sounds.on;
  $('skip').hidden = !on || paper === 'table' || list.length < 2;
  for (const which of ['white', 'black']) {
    $(`paper-${which}`).textContent = paper === which ? `Cancel the ${which} paper` : `Read the ${which} paper${work.paper[which] ? ' again' : ''}`;
    $(`paper-${which}`).disabled = !on;
  }
  $('paper-forget').hidden = !work.paper.white && !work.paper.black;
  $('paper-said').textContent = work.paper.white ? `The white${work.paper.black ? ' and black papers are' : ' paper is'} in. Every slide, old and new, now uses ${work.paper.black ? 'them' : 'it'}.` : '';
  $('brush-lace').setAttribute('aria-pressed', brush.deep);
  $('brush-smooth').setAttribute('aria-pressed', !brush.deep);
  $('brush-size').value = brush.size;
  $('sense-row').hidden = !work.marks.some((m) => m.kind === 'slide');
  $('sense').value = -Math.log(work.set.sense) / Math.log(3);

  $('blob-rows').replaceChildren(...list.map((area, i) => blobRow(app, area, i, names, all.filter((p) => p.blob === i))));
  const off = all.filter((p) => p.blob < 0 && p.mark.kind !== 'paint');
  $('off-art').hidden = !off.length;
  $('off-rows').replaceChildren(...off.map((p) => markRow(app, p, names)));
  if (!derived.colors.length) say($('rub-note'), '');
}

function blobRow(app, area, i, names, mine) {
  const color = app.derived.colors[area.color], picture = make('canvas', { className: 'lace', width: 56, height: 56 }), slides = mine.filter((p) => p.mark.kind !== 'paint'), strokes = mine.length - slides.length;
  drawLace(picture, color.shares, color.shown);
  const said = [slides.length ? `${slides.length} ${slides.length > 1 ? 'rows' : 'row'}` : '', strokes ? 'painted' : ''].filter(Boolean).join(', ');
  const wipe = strokes && make('button', { type: 'button', className: 'link', textContent: 'Clear the paint', onclick: () => { const gone = mine.filter((p) => p.mark.kind === 'paint').map((p) => p.saved); app.work.marks = app.work.marks.filter((m) => !gone.includes(m)); app.changed(); app.touch(i); } });
  return make('li', { className: `color-row${i === chosen && tool !== 'paint' ? ' chosen' : ''}` }, picture,
    make('div', { className: 'what' }, make('b', {}, swatch(color.hex), names[i]), make('span', { className: said ? 'tag read' : 'tag', textContent: said || 'not scanned' }),
      tool === 'paint' ? wipe || null : make('button', { type: 'button', className: 'link', textContent: !slides.length ? 'Do this one' : hasRoom(app, i) ? 'Add a row' : 'Do it again', onclick: () => { pick(app, i); app.draw(); } })),
    make('div', { className: 'marks' }, ...slides.map((p) => markRow(app, p, names))));
}

// What a slide felt, from the dot to the arrow: pale is smooth, dark is lace.
function strip(dips) {
  const much = dips.filter((v) => v >= 50).length / dips.length, words = !much ? 'smooth, stays plain' : `pattern on ${Math.max(5, 5 * Math.round(20 * much))}% of the way`;
  return make('span', { className: 'strip', role: 'img', ariaLabel: words, title: words, style: `background:linear-gradient(90deg,${dips.filter((_, i) => i % 2 === 0).map((v) => `rgb(32 48 56 / ${(0.06 + 0.009 * v).toFixed(2)})`).join(',')})` });
}

function markRow(app, { mark, saved, blob }, names) {
  const change = (next) => { app.work.marks = app.work.marks.map((m) => (m === saved ? next : m)).filter(Boolean); app.changed(); if (blob >= 0) app.touch(blob); };
  const move = make('select', { ariaLabel: `Part for ${saved.name}`, onchange: (e) => {
    const to = +e.target.value, area = areas(app)[to], r = area.rows[freeRow(app, to)];
    if (saved.kind === 'slide') change({ ...saved, from: whole(app, r.from), to: whole(app, r.to), name: names.includes(saved.name) ? names[to] : saved.name });
    else { const xs = area.outline.flat().map((q) => q[0]), ys = area.outline.flat().map((q) => q[1]); change({ ...saved, name: names[to], at: whole(app, area.middle), from: whole(app, [Math.min(...xs), Math.min(...ys)]), to: whole(app, [Math.max(...xs), Math.max(...ys)]) }); }
    app.touch(to);
  } }, ...(blob < 0 ? [make('option', { value: '', textContent: 'Put it on' })] : []), ...names.map((n, i) => make('option', { value: i, textContent: n, selected: i === blob })));
  return make('div', { className: 'mark-row' },
    make('input', { type: 'text', className: 'name', value: saved.name || 'slide', maxLength: 30, ariaLabel: 'Name of this row', onchange: (e) => change({ ...saved, name: e.target.value.trim() || saved.name }) }),
    saved.kind === 'slide' ? strip(mark.dips) : make('span', { className: 'small', textContent: 'crayon' }),
    move,
    saved.kind === 'slide' ? make('button', { type: 'button', className: 'link', textContent: 'Flip', title: 'If you slid from the arrow to the dot', onclick: () => change({ ...saved, dips: [...saved.dips].reverse() }) }) : null,
    make('button', { type: 'button', className: 'link', textContent: 'Remove', onclick: () => change(null) }));
}
