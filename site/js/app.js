// Ties the page together: what is being worked on, which step shows, and the
// worker that shapes the sculpture.

import { Problem } from './bands.js';
import { Derived } from './derive.js';
import { $, give, say } from './page.js';
import { pictureFrom } from './photo.js';
import { install } from './pico.js';
import { PhotoStage } from './stage-photo.js';
import { drawColorsStep, setUpColors, tapped } from './step-colors.js';
import { drawFilamentStep, placesFor, setUpFilament } from './step-filament.js';
import { drawPhotoStep, exampleWork, setUpPhoto } from './step-photo.js';
import { drawPrintStep, setUpPrint } from './step-print.js';
import { drawShapeStep, setUpShape } from './step-shape.js';
import { fresh, fromFile, loadRolls, loadWork, saveRolls, saveWork, toFile } from './store.js';
import { View } from './view3d.js';

const STEPS = { photo: drawPhotoStep, colors: drawColorsStep, filament: drawFilamentStep, shape: drawShapeStep, print: drawPrintStep };
const newWorker = () => new Worker('js/worker.js', { type: 'module' });
const derive = new Derived(), worker = newWorker(), waiting = new Map();
// A second one adds the fine detail, so it never holds up the next change.
const sharpener = navigator.hardwareConcurrency >= 4 ? newWorker() : null;
let image = null, shaping = '', wanted = '', asked = 0, timer = 0, sharpening = false;

const app = {
  work: loadWork(), rolls: loadRolls(), step: 'photo', derived: null, made: null, view: new View($('view')),

  tell: (el, words) => say(el, words),
  explain(el, problem) {
    say(el, problem instanceof Problem ? problem.message : `Something went wrong: ${problem.message}. Reload the page and try again. Your work is saved.`, true);
    if (!(problem instanceof Problem)) console.error(problem);
  },

  ask(job, plan, who = worker) {
    const id = ++asked;
    return new Promise((done, fail) => { waiting.set(id, { done, fail }); who.postMessage({ id, job, plan }); });
  },
  plan() {
    const { work, derived } = app;
    return { map: derived.map, readings: derived.colors.map((c) => c.shares), set: work.set };
  },

  async start(work) {
    app.work = work;
    app.made = null;
    image = work.photo ? await pictureFrom(work.photo) : null;
    app.changed();
  },
  changed() {
    const kept = saveWork(app.work) && saveRolls(app.rolls);
    $('not-saved').hidden = kept;
    app.draw();
  },
  go(step) {
    app.step = app.allowed(step) ? step : 'photo';
    app.draw();
    $('panel').scrollTop = 0;
    if (window.matchMedia('(max-width: 56rem)').matches) $('work').scrollIntoView();
  },
  allowed: (step) => step === 'photo' || (!!app.work.photo && (step === 'colors' || app.work.colors.length > 0)),

  draw() {
    app.derived = derive.from(app.work, app.rolls, image);
    for (const tab of document.querySelectorAll('[role=tab]')) {
      const step = tab.dataset.step, on = step === app.step;
      tab.setAttribute('aria-selected', on);
      tab.tabIndex = on ? 0 : -1;
      tab.disabled = !app.allowed(step);
      $(`step-${step}`).hidden = !on;
    }
    STEPS[app.step](app);
    app.drawStage();
    app.shape();
  },

  drawStage() {
    const solid = !app.work.photo || app.step === 'shape' || app.step === 'print';
    $('photo-view').hidden = solid;
    $('solid').hidden = !solid;
    $('look').hidden = !app.work.photo;
    $('welcome').hidden = !!app.work.photo;
    $('thumb').hidden = !app.work.photo;
    if (app.derived.picture) {
      const { picture } = app.derived, thumb = $('thumb');
      thumb.width = picture.width;
      thumb.height = picture.height;
      thumb.getContext('2d').putImageData(picture, 0, 0);
    }
    if (solid) app.view.draw();
    else stage.show(image, app.work, app.derived, { photo: 'crop', colors: 'tap', filament: 'touch' }[app.step], app.step === 'filament' ? placesFor(app) : {});
  },

  // Shape it again when something that matters has changed, a moment after the
  // last change, and only show the newest answer.
  shape() {
    if (!app.derived.map || !['shape', 'print', 'filament'].includes(app.step)) return;
    const plan = app.plan(), key = JSON.stringify([derive.seen.map.uses.slice(1), app.work.crop, app.work.photo.length, plan.readings, plan.set]);
    if (key === wanted && key !== shaping) return;
    clearTimeout(timer);
    wanted = key;
    if (key === shaping) {
      $('shaping').hidden = true;
      app.paint();
      return;
    }
    $('shaping').hidden = false;
    timer = setTimeout(async () => {
      try {
        const made = await app.ask('look', plan);
        if (key !== wanted) return;
        shaping = key;
        app.use(made);
        setTimeout(app.sharpen, 500);
      } catch (problem) {
        if (key !== wanted) return;
        app.made = null;
        app.explain($('shape-note'), problem);
      }
      $('shaping').hidden = true;
    }, 180);
  },
  use(made) {
    app.made = made;
    app.view.show(app.colored(made));
    const left = app.derived.colors.filter((_, i) => !made.parts.some((part) => part.color === i)).map((c) => c.name);
    say($('shape-note'), left.length ? `No part for ${left.join(', ')}: too small, or not touching the rest.` : '');
    if (app.step === 'print') drawPrintStep(app);
  },
  // Once things are quiet, swap in the shape at full detail. A small part can
  // show up only there, so the plates on the page follow it too.
  async sharpen() {
    if (!sharpener || sharpening || shaping !== wanted || !app.made) return;
    const key = shaping;
    sharpening = true;
    try {
      const made = await app.ask('look', { ...app.plan(), sharp: true }, sharpener);
      if (key === shaping && key === wanted) app.use(made);
    } catch (problem) {
      console.error(problem);       // the quick shape stays up
    }
    sharpening = false;
    if (key !== shaping) app.sharpen();
  },
  hexOf: (p) => (p.color < 0 ? app.derived.baseRoll : app.derived.colors[p.color]?.roll || app.derived.baseRoll).hex,
  colored: (made) => made.parts.map((p) => ({ ...p, hex: app.hexOf(p) })),
  paint() {
    if (app.made) app.view.recolor(app.made.parts.map(app.hexOf));
  },
  // A picture of the finished sculpture for the parts list.
  portrait() {
    app.view.paint();
    return app.view.works && app.made ? $('view').toDataURL('image/png') : null;
  },
};

const stage = new PhotoStage($('photo-view'), { tap: (at, known) => tapped(app, at, known), cropped: () => app.changed() });

const hear = ({ data: { id, answer, problem, known } }) => {
  const { done, fail } = waiting.get(id);
  waiting.delete(id);
  if (problem) fail(known ? new Problem(problem) : new Error(problem));
  else done(answer);
};
worker.onmessage = hear;
if (sharpener) sharpener.onmessage = hear;
worker.onerror = () => say($('shape-note'), 'The part of the page that makes shapes did not load. Reload the page.', true);

setUpPhoto(app);
setUpColors(app);
setUpFilament(app);
setUpShape(app);
setUpPrint(app);

const tabs = [...document.querySelectorAll('[role=tab]')];
tabs.forEach((tab, i) => {
  tab.onclick = () => app.go(tab.dataset.step);
  tab.onkeydown = (e) => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[e.key], next = move && tabs[i + move];
    if (next && !next.disabled) { app.go(next.dataset.step); next.focus(); }
  };
});

$('save').onclick = () => give(`${app.work.title || 'sculpture'}.json`, toFile(app.work, app.rolls), 'application/json');
$('open').onchange = async ({ target }) => {
  const [file] = target.files;
  target.value = '';
  if (!file) return;
  try {
    const { work, rolls } = fromFile(await file.text(), file.name);
    app.rolls.mine = [...app.rolls.mine, ...rolls.filter((r) => !app.rolls.mine.some((m) => m.id === r.id))];
    await app.start(work);
    app.go('shape');
  } catch (problem) {
    app.explain($('photo-note'), problem);
    app.go('photo');
  }
};
$('start-over').onclick = async () => {
  if (!confirm('Start with an empty page? Save the project first if you want to come back to it.')) return;
  await app.start(fresh());
  app.go('photo');
  showExample();
};

for (const [id, zipped] of [['install', false], ['install-zip', true]]) {
  $(id).onclick = async () => {
    const note = $('install-note');
    try { say(note, await install((words) => say(note, words), zipped)); } catch (problem) { app.explain(note, problem); }
  };
}

// Until someone picks a photo, the stage shows what the example turns into.
async function showExample() {
  const work = await exampleWork(), made = new Derived().from(work, { mine: [], off: [] }, await pictureFrom(work.photo));
  const plan = { map: made.map, readings: made.colors.map((c) => c.shares), set: work.set };
  for (const who of [worker, sharpener].filter(Boolean)) {
    const { parts } = await app.ask('look', { ...plan, sharp: who === sharpener }, who);
    if (app.work.photo) return;
    app.view.show(parts.map((p) => ({ ...p, hex: (p.color < 0 ? made.baseRoll : made.colors[p.color].roll).hex })));
  }
}

if (!app.view.works) $('no-3d').hidden = false;
try {
  await app.start(app.work);
} catch (problem) {
  await app.start(fresh());     // the saved photo can't be read any more
  console.error(problem);
}
if (app.work.photo) app.go(app.work.colors.length ? 'shape' : 'colors');
else showExample().catch((problem) => app.explain($('photo-note'), problem));
