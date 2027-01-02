// Step 5: plates, the download and how it goes together.

import { $, give, make, swatch } from './page.js';
import { numberMap, opening, startOrder, steps, tipping } from './parts-list.js';
import { clock, PRINTERS } from './plates.js';
import { nameOf, namePlates, tally } from './print-set.js';
import { fullName } from './spools.js';
import { drawRolls, setUpRolls } from './step-rolls.js';
import { scanned } from './step-rub.js';
import { toFile } from './store.js';

let making = false;     // one download at a time

export function setUpPrint(app) {
  setUpRolls(app);
  $('printer').append(...Object.entries(PRINTERS).map(([id, p]) => make('option', { value: id, textContent: p.bed ? `${p.name}, ${p.bed.join(' × ')} mm` : p.name })));
  $('printer').onchange = (e) => { app.work.printer = e.target.value; app.changed(); };
  $('base-roll').onchange = (e) => { app.work.baseRoll = e.target.value; app.changed(); };
  $('use-stand').onclick = () => { app.work.baseRoll = $('use-stand').value; app.changed(); };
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
  const { work, derived, made } = app, stand = work.set.shape === 'hills' ? 'tray and pins' : 'plate, base and pins';
  drawRolls(app);
  $('printer').value = work.printer;
  $('pins').value = work.set.pin.diameter;
  $('one-color').checked = work.oneColor;
  $('base-words').textContent = work.oneColor ? 'Filament' : `Filament for the ${stand}`;
  $('base-roll').replaceChildren(...derived.every.map((r) => make('option', { value: r.id, textContent: fullName(r), selected: r === derived.baseRoll })));
  $('download').disabled = making || !made;
  $('stand-tip').hidden = true;
  drawScanned(app);
  if (!made) { $('plates').replaceChildren(); $('total').textContent = 'Making the 3D shape...'; return; }

  const rollOf = (p) => (p.color < 0 ? derived.baseRoll : derived.colors[p.color]?.roll), printed = work.set.pin.diameter > 2;
  const items = made.parts.filter(rollOf).map((p) => ({ ...p, name: nameOf(p), roll: rollOf(p) }));
  for (let i = 0; printed && made.pins.count && i < made.pins.count + 2; i++) items.push({ ...made.pins, name: 'pin', roll: derived.baseRoll });
  // The plates are worked out by a helper, once the shape has all its detail.
  const key = JSON.stringify([work.printer, work.set.shape, work.set.pattern, items.map((i) => [i.name, i.roll.id])]), plan = made.sharp && made.plan?.key === key ? made.plan : null;
  if (made.sharp && !plan && made.asking !== key) {
    made.asking = key;
    const stale = () => app.made !== made || made.asking !== key, same = { printer: work.printer, items: items.map(({ name, box, foot, walls, flats, loops, volume, side, color, roll }) => ({ name, box, foot, walls, flats, loops, volume, late: side === 'back', stand: !(color >= 0), roll: roll.id })) };
    const show = (plan) => { made.plan = plan; if (app.step === 'print') drawPrintStep(app); };
    app.slow.ask('plates', same, { stale }).then(async (got) => {
      if (!got || stale()) return;
      show({ ...got, key });
      // Another color for the stand may save a plate or a roll change. That takes a few more plans, so it comes after.
      const tip = await app.slow.ask('stand', { ...same, now: { done: got.done, tooBig: got.tooBig.map(() => 1), plates: got.plates.map(({ heads }) => ({ heads })) } }, { stale }).catch(() => null);
      if (tip && !stale()) show({ ...got, key, tip });
    }).catch((problem) => { console.error(problem); made.asking = ''; });
  }
  const real = (id) => derived.every.find((r) => r.id === id) || items.find((i) => i.roll.id === id)?.roll, tooBig = plan?.tooBig || [];
  const plates = plan ? namePlates(plan.plates.map((p) => ({ ...p, roll: real(p.roll), rolls: p.rolls.map(real), heads: p.heads.map((id) => id && real(id)), items: p.items.map((i) => ({ ...i, roll: real(i.roll) })) })), fullName) : [];
  $('plates').replaceChildren(...plates.map((plate) => make('li', { title: `${plate.rolls.map(fullName).join(', ')}: ${tally(plate.items)}` }, make('b', {}, ...plate.rolls.map((r) => swatch(r.hex)), plate.title), make('span', { textContent: `about ${clock(plate.minutes)}` }))));
  $('print-words').textContent = `No supports needed. You see your filament colors now.${work.printer === 'other' ? ' The files have no print settings in them, so use your own.' : ''}`;
  $('start-order').replaceChildren(...(plates.length ? [...startOrder(plates, fullName), opening(work.printer), tipping(work.printer)].filter(Boolean) : []).map((words) => make('li', { textContent: words })));
  if (plan?.tip) {
    const { roll, plates: n, fewer, swaps, front } = plan.tip, name = fullName(real(roll));
    $('stand-tip').hidden = false;
    $('stand-words').textContent = `With the ${stand} in ${name}, ${fewer ? `it all fits on ${n > 1 ? `${n} plates` : 'one plate'}` : swaps ? 'you change fewer rolls' : `you don't have to change a roll${front ? ', and the whole front is done after the first plate' : ''}`}.`;
    Object.assign($('use-stand'), { value: roll, textContent: `Use ${name}` });
  }
  const grams = plates.reduce((n, p) => n + p.grams, 0);
  $('total').textContent = plan ? `${plates.length === 1 ? 'One plate' : `${plates.length} plates`}, ${PRINTERS[work.printer].uses ? 'done in ' : ''}about ${clock(plan.done)}, ${Math.round(grams / 5) * 5} g.` : 'Working out the plates...';
  $('too-big').hidden = !tooBig.length;
  $('too-big').textContent = `${tooBig.map((t) => t.name).join(', ')} won't fit on this printer. Make the sculpture smaller in step 4.`;
  $('download').disabled = making || !!tooBig.length;
  $('number-map').innerHTML = numberMap(made.parts, (p) => rollOf(p)?.hex || '#888888');
  $('assembly').replaceChildren(...steps({ shape: work.set.shape, backs: work.set.backs, pins: made.pins }).map((s) => make('li', { textContent: s })));
  $('own-base').hidden = !made.slot;
  if (made.slot) $('slot').textContent = `${made.slot.wide.toFixed(1)} mm wide, ${made.slot.thick.toFixed(1)} mm thick and at least ${made.slot.deep.toFixed(1)} mm deep`;
}

// Whether the surface of the art is in there yet, so nobody prints the one from before the scan.
function drawScanned(app) {
  const { all, done, painted } = scanned(app), left = all - done, word = painted ? 'scanned or painted' : 'scanned';
  $('scan-state').hidden = !all;
  $('scan-state').textContent = !done ? 'Nothing is scanned yet, so the pattern goes everywhere.' : left ? `${done} of ${all} parts are ${word}. The other ${left > 1 ? `${left} get` : 'one gets'} the pattern everywhere.` : `All ${all} parts are ${word}.`;
  $('scan-state').classList.toggle('warn', left > 0 && done > 0);
}
