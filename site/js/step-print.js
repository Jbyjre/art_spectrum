// Step 5: plates, the download and how it goes together.

import { $, give, make, swatch } from './page.js';
import { numberMap, steps } from './parts-list.js';
import { clock, estimate, layPlates, PRINTERS } from './plates.js';
import { nameOf, tally } from './print-set.js';
import { fullName } from './spools.js';
import { drawRolls, setUpRolls } from './step-rolls.js';
import { toFile } from './store.js';

let making = false;     // one download at a time

export function setUpPrint(app) {
  setUpRolls(app);
  $('printer').append(...Object.entries(PRINTERS).map(([id, p]) => make('option', { value: id, textContent: `${p.name}, ${p.bed.join(' × ')} mm` })));
  $('printer').onchange = (e) => { app.work.printer = e.target.value; app.changed(); };
  $('base-roll').onchange = (e) => { app.work.baseRoll = e.target.value; app.changed(); };
  $('one-color').onchange = (e) => { app.work.oneColor = e.target.checked; app.changed(); };
  $('pins').onchange = (e) => { app.work.set.pin = { ...app.work.set.pin, diameter: +e.target.value }; app.changed(); };

  const download = async (button, job) => {
    if (making) return;
    const words = button.textContent;
    making = true;
    $('download').disabled = $('download-practice').disabled = true;
    button.textContent = 'Making the parts';
    $('stop-files').hidden = false;
    $('print-note').textContent = '';
    try {
      const { name, bytes } = await job((now) => { button.textContent = now; });
      give(name, bytes, 'application/zip');
      app.tell($('print-note'), `Saved ${name}. Unzip it and open parts-list.html first.`);
    } catch (problem) {
      app.explain($('print-note'), problem);
    }
    making = $('download-practice').disabled = false;
    $('stop-files').hidden = true;
    button.textContent = words;
    app.draw();
  };
  const plan = () => {
    const { work, derived } = app;
    return { ...app.plan(), printer: work.printer, rolls: derived.colors.map((c) => c.roll), baseRoll: derived.baseRoll, names: derived.colors.map((c) => c.name), guessed: derived.colors.filter((c) => c.guessed).map((c) => c.name) };
  };
  $('stop-files').onclick = () => app.slow.stop('Stopped. No files were saved.');
  // Everything about the piece is taken down first, so someone can go on to the next one meanwhile.
  $('download').onclick = () => download($('download'), async (now) => { const all = { ...plan(), title: app.label(), picture: app.portrait() }, { work, rolls } = app; return app.slow.ask('files', { ...all, project: toFile(work, rolls, await app.slidesOf(work)) }, { now }); });
  $('download-practice').onclick = () => download($('download-practice'), (now) => {
    // One round blob of the first color, on a small base of its own.
    const n = 60, labels = Uint8Array.from({ length: n * n }, (_, k) => (Math.hypot((k % n) - 29.5, Math.floor(k / n) - 29.5) < 26 ? 0 : 255));
    const all = plan(), one = (list) => list.slice(0, 1);
    return app.slow.ask('files', { ...all, map: { width: n, height: n, labels }, marks: [], must: [], readings: one(all.readings), rolls: one(all.rolls), names: one(all.names), guessed: one(all.names).filter((x) => all.guessed.includes(x)), set: { ...all.set, shape: 'puffy', size: 52, puff: 1.7, title: '', step: 0 }, title: 'practice blob', picture: null, project: null }, { now });
  });
}

export function drawPrintStep(app) {
  const { work, derived, made } = app;
  drawRolls(app);
  $('printer').value = work.printer;
  $('pins').value = work.set.pin.diameter;
  $('one-color').checked = work.oneColor;
  $('base-words').textContent = work.oneColor ? 'Filament' : 'Filament for the plate, base and pins';
  $('base-roll').replaceChildren(...derived.every.map((r) => make('option', { value: r.id, textContent: fullName(r), selected: r === derived.baseRoll })));
  $('download').disabled = making || !made;
  if (!made) { $('plates').replaceChildren(); $('total').textContent = 'Making the 3D shape...'; return; }

  const rollOf = (p) => (p.color < 0 ? derived.baseRoll : derived.colors[p.color]?.roll), printed = work.set.pin.diameter > 2;
  const items = made.parts.filter(rollOf).map((p) => ({ ...p, name: nameOf(p), roll: rollOf(p) }));
  for (let i = 0; printed && made.pins.count && i < made.pins.count + 2; i++) items.push({ ...made.pins, name: 'pin', roll: derived.baseRoll });
  const { plates, tooBig } = layPlates(items, PRINTERS[work.printer]);
  let minutes = 0, grams = 0;
  $('plates').replaceChildren(...plates.map((plate) => {
    const about = estimate(plate.items, work.printer, work.set);
    minutes += about.minutes;
    grams += about.grams;
    return make('li', {}, make('b', {}, swatch(plate.roll.hex), fullName(plate.roll)), make('span', { textContent: made.sharp ? `about ${clock(about.minutes)}, ${Math.round(about.grams)} g` : 'adding up the time' }),
      make('small', { textContent: tally(plate.items) }));
  }));
  $('total').textContent = `${plates.length === 1 ? 'One plate' : `${plates.length} plates, one filament each`}, no supports.${made.sharp ? ` About ${clock(minutes)} in all and ${Math.round(grams / 5) * 5} g.` : ''}`;
  $('too-big').hidden = !tooBig.length;
  $('too-big').textContent = `${tooBig.map((t) => t.name).join(', ')} won't fit on this printer. Make the sculpture smaller in step 4.`;
  $('download').disabled = making || !!tooBig.length;
  $('number-map').innerHTML = numberMap(made.parts, (p) => rollOf(p)?.hex || '#888888');
  $('assembly').replaceChildren(...steps({ shape: work.set.shape, backs: work.set.backs, pins: made.pins }).map((s) => make('li', { textContent: s })));
  $('own-base').hidden = !made.slot;
  if (made.slot) $('slot').textContent = `${made.slot.wide.toFixed(1)} mm wide, ${made.slot.thick.toFixed(1)} mm thick and at least ${made.slot.deep.toFixed(1)} mm deep`;
}
