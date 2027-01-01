// Ties the page together: what is being worked on, which step shows, and the
// worker that shapes the sculpture.

import { Problem } from './bands.js';
import { Derived, fromTaps } from './derive.js';
import { $, give, say } from './page.js';
import { cut, mapHeight, pictureFrom } from './photo.js';
import { Readings } from './readings.js';
import { PhotoStage } from './stage-photo.js';
import { moved, pack, unpack } from './shapemap.js';
import { blobStage, drawBlobsStep, edited, forget, setUpBlobs } from './step-blobs.js';
import { circled, drawPhotoStep, exampleWork, photoStage, setUpPhoto } from './step-photo.js';
import { drawPrintStep, setUpPrint } from './step-print.js';
import { drawRubStep, painted, pickedOnPhoto, restSensor, rubStage, setUpRub } from './step-rub.js';
import { drawShapeStep, setUpShape } from './step-shape.js';
import { fresh, freshColor, fromFile, History, loadRolls, saveRolls, toFile } from './store.js';
import { View } from './view3d.js';

const STEPS = { photo: drawPhotoStep, blobs: drawBlobsStep, rub: drawRubStep, shape: drawShapeStep, print: drawPrintStep };
const newWorker = (name) => new Worker('js/worker.js', { type: 'module', name });
const derive = new Derived(), worker = newWorker('finder'), waiting = new Map(), history = new History();
// A second one adds the fine detail, so it never holds up the next change.
const sharpener = navigator.hardwareConcurrency >= 4 ? newWorker('detail') : null;
let image = null, turns = 0, shaping = '', wanted = '', asked = 0, timer = 0, sharpening = false, looking = false, later = null, wish = null, touching = false;

const app = {
  work: history.work, rolls: loadRolls(), readings: new Readings(), step: 'photo', derived: null, made: null, sliding: false, finding: false, view: new View($('view')),

  tell: (el, words) => say(el, words),
  // The shape on screen, unless it was made for another crop, photo or set of taps.
  get fitting() { return app.made?.ground === ground(app.work) ? app.made : null; },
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
    return { map: derived.map, readings: derived.colors.map((c) => c.shares), marks: derived.marks, set: work.set, must: work.colors.map((_, i) => i), mine: work.set.pattern === 'mine' ? work.mine.tile : null };
  },

  // `coming` is a project or the promise of one. Only the newest counts, so a big
  // photo that opens slowly never lands on top of the one picked after it.
  async start(coming, noted = true) {
    const turn = ++turns;
    try {
      const work = await coming, same = work.photo === app.work.photo, picture = !work.photo ? null : same && image ? image : await pictureFrom(work.photo);
      if (turn !== turns) return false;
      if (!same) { app.made = null; forget(); }
      image = picture;
      if (work.photo && !work.map && work.colors.length) Object.assign(work, fromTaps(work, cut(image, work.crop)));
      app.work = work;
    } catch (problem) {
      if (turn !== turns) return false;
      throw problem;
    }
    if (noted) app.changed(); else app.draw();
    return true;
  },
  // `kind` names a slider or a text box, so dragging it is one step to undo.
  changed(kind, join) {
    history.note(app.work, kind, join);
    saveRolls(app.rolls);
    app.draw();
  },
  async travel(work) {
    if (!work) return;
    try { await app.start(work, false); } catch (problem) { console.error(problem); }
    if (!app.allowed(app.step)) app.step = work.photo ? 'blobs' : 'photo';
    app.draw();
  },
  go(step) {
    app.step = app.allowed(step) ? step : app.work.photo && step !== 'photo' ? 'blobs' : 'photo';
    if (app.step !== 'photo') app.findBlobs();
    if (app.step !== 'rub') restSensor();
    app.draw();
    $('panel').scrollTop = 0;
    if (window.matchMedia('(max-width: 56rem)').matches) $('work').scrollIntoView();
  },
  allowed: (step) => step === 'photo' || (!!app.work.photo && (step === 'blobs' || (app.work.colors.length > 0 && !!app.derived?.map))),

  // Finds the shapes in a new photo, and again after a new crop, but never over
  // changes someone made. `again` is for the buttons. `zoom` lets the page crop to the piece by itself.
  async findBlobs(again = false, zoom = !app.work.found) {
    const { photo } = app.work;
    let key = seeking(app.work), search = key + photo?.length;
    if (!photo || (!again && (app.work.found === 'by hand' || app.work.found === key || app.finding === search))) return;
    app.finding = search;
    app.draw();
    try {
      const look = (more) => {
        const { width, height, data } = app.derived.picture, { how, ring, set, crop: { left, top, right, bottom } } = app.work;
        return app.ask('find', { picture: { width, height, data }, how, ring: ring && ring.map(({ x, y }) => ({ x: (x - left) / (right - left), y: (y - top) / (bottom - top) })), most: set.blobs, ...more });
      };
      const stale = () => photo !== app.work.photo || key !== seeking(app.work);
      let found = await look({ zoom });
      if (stale()) return;
      const { closer, sure = found.sure } = found;
      if (closer) {
        const { left, top, right, bottom } = app.work.crop, x = (v) => left + v * (right - left), y = (v) => top + v * (bottom - top);
        Object.assign(app.work, { crop: { left: x(closer.left), top: y(closer.top), right: x(closer.right), bottom: y(closer.bottom) }, how: 'piece', near: true });
        key = seeking(app.work);
        app.finding = search = key + photo.length;
        app.draw();
        found = await look();
        if (stale()) return;
      }
      Object.assign(app.work, { map: pack(found), colors: found.shapes.map(() => freshColor()), lost: found.lost, found: key, kept: found.how, sure });
      app.finding = false;
      app.changed('found', !again);
      const words = found.blind ? "The part that spots the art didn't load, so the page used everything in the photo. Draw around your art in step 1, or check the internet and press Find them again in step 2." : found.trouble;
      for (const id of ['blobs-note', 'photo-note']) say($(id), words, !!words);
    } catch (problem) {
      app.explain($('blobs-note'), problem);
    } finally {
      if (app.finding === search) app.finding = false;
    }
    app.draw();
  },
  // After a new crop. Shapes someone changed by hand move along with it.
  recropped(old) {
    const { work } = app, map = work.found === 'by hand' && unpack(work.map);
    if (map) { work.map = pack(moved(map, old, work.crop, mapHeight(image, work.crop))); work.lost = []; }
    app.changed();
    if (!map) app.findBlobs();
  },

  draw() {
    app.derived = derive.from(app.work, app.rolls, image);
    for (const tab of document.querySelectorAll('[role=tab]')) {
      const step = tab.dataset.step, on = step === app.step;
      tab.setAttribute('aria-selected', on);
      tab.tabIndex = on ? 0 : -1;
      tab.disabled = !app.allowed(step);
      $(`step-${step}`).hidden = !on;
    }
    $('undo').disabled = !history.past.length;
    $('redo').disabled = !history.next.length;
    STEPS[app.step](app);
    app.drawStage();
    app.shape();
  },

  drawStage() {
    const { work, derived, step } = app, photo = !!work.photo && ['photo', 'blobs', 'rub'].includes(step), solid = !work.photo || ['rub', 'shape', 'print'].includes(step);
    $('stage').classList.toggle('both', photo && solid);
    $('photo-view').hidden = !photo;
    $('solid').hidden = !solid;
    $('look').hidden = !work.photo;
    $('welcome').hidden = !!work.photo;
    $('glance').hidden = !work.photo || photo;
    if (derived.picture && !photo) {
      const { picture } = derived, thumb = $('thumb');
      thumb.width = picture.width;
      thumb.height = picture.height;
      thumb.getContext('2d').putImageData(picture, 0, 0);
      drawFlat($('flat'), picture, app.fitting, derived.colors);
    }
    if (solid) app.view.draw();
    if (photo) stage.show(image, work, derived, { photo: 'crop', blobs: 'tap', rub: 'rub' }[step], step === 'rub' ? rubStage(app) : step === 'photo' ? { ...photoStage(), finding: app.finding } : { ...blobStage(), areas: shaping === wanted && !app.finding ? app.fitting?.areas : null });
  },

  // Shape it again when something that matters has changed, a moment after the
  // last change. One at a time, and only the newest change waits its turn. While someone is sliding, one
  // blob at a time is redone instead, and this waits for a pause.
  shape() {
    if (!app.derived.map || app.step === 'photo') return;
    const plan = app.plan(), under = ground(app.work), key = JSON.stringify([derive.seen.map.uses.slice(1), app.work.crop, app.work.photo.length, plan.readings, plan.marks, plan.set, plan.must, plan.mine]);
    if (key === wanted && key !== shaping) return;
    clearTimeout(timer);
    wanted = key;
    if (key === shaping) {
      $('shaping').hidden = true;
      app.paint();
      if (!app.made?.sharp) setTimeout(app.sharpen, 500);
      return;
    }
    if (app.made) app.made.sharp = false;       // its print times are for the old shape
    const calm = app.step === 'rub' && !!app.fitting;
    $('shaping').hidden = calm;
    const work = async () => {
      if (key !== wanted) return;
      if (app.sliding && app.fitting) { timer = setTimeout(work, 700); return; }
      if (looking) { later = work; return; }
      looking = true;
      try {
        const made = await app.ask('look', plan);
        if (key === wanted) {
          shaping = key;
          app.use({ ...made, ground: under });
          setTimeout(app.sharpen, calm ? 2500 : 500);
        }
      } catch (problem) {
        if (key === wanted) {
          app.made = null;
          app.explain($('shape-note'), problem);
          app.draw();
        }
      }
      looking = false;
      if (key === wanted) $('shaping').hidden = true;
      const next = later;
      later = null;
      next?.();
    };
    timer = setTimeout(work, calm ? 1300 : 180);
  },
  use(made) {
    app.made = made;
    app.view.show(app.colored(made));
    const left = app.derived.colors.filter((_, i) => !made.parts.some((part) => part.color === i)).map((c) => c.name);
    say($('shape-note'), left.length && app.step !== 'rub' ? `No room at this width for ${left.join(', ')}. Make the sculpture wider in step 4, or draw it bigger in step 2.` : '');
    STEPS[app.step](app);
    app.drawStage();
  },
  // Once things are quiet, swap in the shape at full detail. A small part can
  // show up only there, so the plates on the page follow it too.
  async sharpen() {
    // With few cores there is one worker for everything, so it waits until someone wants to print.
    if ((!sharpener && app.step !== 'print') || sharpening || shaping !== wanted || !app.made || app.step === 'blobs' || app.step === 'rub') return;
    const key = shaping, under = ground(app.work);
    sharpening = true;
    try {
      const made = await app.ask('look', { ...app.plan(), sharp: true }, sharpener || worker);
      if (key === shaping && key === wanted && app.step !== 'rub') app.use({ ...made, ground: under, sharp: true });
    } catch (problem) {
      console.error(problem);       // the quick shape stays up
      if (key === shaping) app.use({ ...app.made, sharp: true });
    }
    sharpening = false;
    if (key !== shaping) app.sharpen();
  },
  // One blob with the marks so far and maybe one more that is still being made.
  // Only the newest wish counts, so this keeps up with any hand.
  async touch(area, live = null) {
    wish = { area, live };
    if (touching) return;
    touching = true;
    while (wish) {
      const { area: which, live: extra } = wish, start = performance.now();
      wish = null;
      try {
        const { mesh } = await app.ask('blob', { area: which, live: extra, marks: app.derived.marks }), at = app.made?.areas[which]?.part;
        app.view.rough = !!extra && (app.view.rough || performance.now() - start > 110);
        if (mesh && at !== undefined) app.view.swap(at, mesh);
      } catch (problem) {
        console.error(problem);
      }
    }
    touching = false;
  },
  // The sculpture has the colors of the art, next to the photo of it. In step 5 it has the colors it will print in.
  hexOf(p) {
    const { baseRoll, colors } = app.derived, c = colors[p.color];
    return !c ? baseRoll.hex : app.step === 'print' || app.work.oneColor ? c.roll.hex : c.shown;
  },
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

// What a shape has to have in common with the work for its blobs to mean the same colors.
const ground = ({ photo, crop, map }) => JSON.stringify([photo?.length, crop, map?.runs]);
// What the search for shapes depends on.
const seeking = ({ crop, how, ring, set }) => JSON.stringify([crop, how, ring, set.blobs]);

// The blobs as flat colored shapes, between the photo and the sculpture.
function drawFlat(canvas, { width, height }, made, colors) {
  const ctx = canvas.getContext('2d');
  canvas.width = width;
  canvas.height = height;
  made?.areas.forEach((area) => {
    ctx.beginPath();
    area.outline.forEach((ring) => { ring.forEach(([u, v], i) => ctx[i ? 'lineTo' : 'moveTo'](u * width, v * height)); ctx.closePath(); });
    ctx.fillStyle = colors[area.color]?.hex || '#888888';
    ctx.fill('evenodd');
  });
}

const stage = new PhotoStage($('photo-view'), {
  edit: (line) => edited(app, line), circled: (line) => circled(app, line), cropped: (old) => { app.work.near = false; app.recropped(old); }, pick: (u, v) => pickedOnPhoto(app, u, v), paint: (points, done) => painted(app, points, done),
});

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
setUpBlobs(app);
setUpRub(app);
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

for (const back of document.querySelectorAll('[data-go]')) back.onclick = () => app.go(back.dataset.go);

$('save').onclick = async () => { const { work, rolls } = app; give(`${work.title || 'sculpture'}.json`, toFile(work, rolls, await app.readings.of(work.piece)), 'application/json'); };
$('open').onchange = async ({ target }) => {
  const [file] = target.files;
  target.value = '';
  if (!file) return;
  try {
    const opened = await app.start(file.text().then((words) => {
      const { work, rolls, slides } = fromFile(words, file.name);
      app.readings.add(...slides.map((s) => ({ ...s, piece: work.piece })));
      app.rolls.mine = [...app.rolls.mine, ...rolls.filter((r) => !app.rolls.mine.some((m) => m.id === r.id))];
      return work;
    }));
    if (opened) app.go('shape');
  } catch (problem) {
    app.explain($('photo-note'), problem);
    app.go('photo');
  }
};
$('start-over').onclick = async () => {
  if (!(await app.start(fresh()))) return;
  app.go('photo');
  showExample();
};

$('undo').onclick = () => app.travel(history.back());
$('redo').onclick = () => app.travel(history.forward());
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type === 'text') return;
  e.preventDefault();
  app.travel(e.shiftKey ? history.forward() : history.back());
});
history.told = (ok) => { $('not-saved').hidden = ok; };
window.addEventListener('pagehide', () => history.saveNow());

// Until someone picks a photo, the stage shows what the example turns into.
async function showExample() {
  const work = await exampleWork(), made = new Derived().from(work, { mine: [], off: [] }, await pictureFrom(work.photo));
  const plan = { map: made.map, readings: made.colors.map((c) => c.shares), marks: [], must: [], set: work.set };
  for (const who of [worker, sharpener].filter(Boolean)) {
    const { parts } = await app.ask('look', { ...plan, sharp: who === sharpener }, who);
    if (app.work.photo) return;
    $('welcome').textContent = 'This is the example as puffy blobs. Drag to turn it.';
    app.view.show(parts.map((p) => ({ ...p, hex: p.color < 0 ? made.baseRoll.hex : made.colors[p.color].shown })));
  }
}

if (!app.view.works) $('no-3d').hidden = false;
try {
  await app.start(app.work, false);
} catch (problem) {
  await app.start(fresh());     // the saved photo can't be read any more
  console.error(problem);
}
if (app.work.photo) app.go(app.work.marks.length ? 'rub' : app.work.colors.length ? 'shape' : 'blobs');
else showExample().catch((problem) => app.explain($('photo-note'), problem));
