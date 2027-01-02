// Ties the page together: what is being worked on, which step shows, and the
// helpers that shape the sculpture.

import { Problem } from './bands.js';
import { Helper, Stopped } from './crew.js';
import { Derived, fromTaps } from './derive.js';
import { $, give, say } from './page.js';
import { cut, mapHeight, pictureFrom, shrink, SMALL } from './photo.js';
import { addFiles, drawPieces, lookAhead, setUpPieces, takeOff } from './pieces.js';
import { newId, Readings } from './readings.js';
import { PhotoStage } from './stage-photo.js';
import { seek, seeking } from './seek.js';
import { moved, pack, unpack } from './shapemap.js';
import { Shelf } from './shelf.js';
import { blobStage, drawBlobsStep, edited, forget, setUpBlobs } from './step-blobs.js';
import { circled, drawPhotoStep, exampleWork, photoStage, setUpPhoto } from './step-photo.js';
import { drawPrintStep, setUpPrint } from './step-print.js';
import { drawRubStep, firstRub, forgetRub, painted, pickedOnPhoto, restSensor, rubStage, setUpRub } from './step-rub.js';
import { drawShapeStep, setUpShape } from './step-shape.js';
import { allToFile, fromFile, handNow, History, loadRolls, saveRolls } from './store.js';
import { drawViews, setUpViews } from './views.js';
import { View } from './view3d.js';

const STEPS = { photo: drawPhotoStep, blobs: drawBlobsStep, rub: drawRubStep, shape: drawShapeStep, print: drawPrintStep };
const derive = new Derived(), shelf = new Shelf();
// One helper shapes the sculpture, and on a good computer another one adds the fine detail, so
// that never holds up the next change. Finders look for the art in photos. Those need a lot
// of memory, so they go away when there is nothing left to look at.
const cores = navigator.hardwareConcurrency || 2, strong = cores >= 4 && !(navigator.deviceMemory < 4), REST = 15000;
const shaper = new Helper('shaper', { fresh: () => { shaping = ''; } }), spare = strong ? new Helper('detail') : null;
const finders = [new Helper('finder', { rest: REST }), ...(strong && cores >= 8 && !(navigator.deviceMemory < 8) ? [new Helper('finder 2', { rest: REST, late: true })] : [])];
let image = null, turns = 0, shaping = '', wanted = '', timer = 0, sharpening = false, looking = false, later = null, wish = null, touching = false, flatYet = false, puffed = false, going = Promise.resolve(), opening = Promise.resolve(), switching = false, held = null;

const app = {
  steps: new History(), rolls: loadRolls(), readings: new Readings(), step: 'photo', derived: null, made: null, sliding: false, finding: false, view: new View($('view'), { onTouch: () => $('tip').classList.add('seen') }),
  shelf, finders, strong, moves: { done: [], undone: [] }, touchedAt: 0,
  failed: new Set(),            // photos that can't be looked at
  get work() { return app.steps.work; },
  set work(work) { app.steps.work = work; },

  tell: (el, words) => say(el, words),
  // The shape on screen, unless it was made for another crop, photo or set of taps.
  get fitting() { return app.made?.ground === ground(app.work) ? app.made : null; },
  label: () => app.work.title || (shelf.list().length > 1 ? shelf.nameOf(app.steps.id) : 'sculpture'),
  explain(el, problem) {
    if (problem instanceof Stopped) { say(el, problem.message); return; }
    say(el, problem instanceof Problem ? problem.message : `Something went wrong: ${problem.message}. Reload the page and try again. Your work is saved.`, true);
    if (!(problem instanceof Problem)) console.error(problem);
  },

  ask: (job, plan, how) => shaper.ask(job, plan, how),
  look: (job, plan, how) => (finders.find((f) => !f.busy) || finders[0]).ask(job, plan, { ...how, first: true }),
  lookAhead: () => lookAhead(app),
  slow: spare || shaper,        // for long jobs, so the page can go on
  plan() {
    const { work, derived } = app;
    return { map: derived.map, readings: derived.colors.map((c) => c.shares), marks: derived.marks, set: work.set, must: work.colors.map((_, i) => i), mine: work.set.pattern === 'mine' ? work.mine.tile : null };
  },

  // Puts other work on the page, for the same piece. Only the newest counts, so a photo that
  // opens slowly never lands on top of a later one. With another piece on its way it's too late.
  async start(work, noted = true, join = false) {
    if (switching) return false;
    const turn = ++turns, same = work.photo === app.work.photo;
    let picture = null;
    hold(!same);
    try { picture = !work.photo ? null : same && image ? image : await pictureFrom(work.photo); } finally { if (turn === turns) hold(false); }
    if (turn !== turns) return false;
    if (!same) clean();
    image = picture;
    app.work = ready(work);
    if (noted) app.changed('', join); else { shelf.keep(app.steps); app.draw(); }
    return true;
  },
  // Goes to another piece, or to an empty page without an `id`. What was open is saved first.
  openPiece(id, step = app.step) {
    const job = app.switchTo(id, step);
    opening = job.catch(() => {});
    return job;
  },
  async switchTo(id, step) {
    const turn = ++turns, leaving = app.steps;
    hold(id !== leaving.id);
    shelf.opened(id || '');       // also when somebody clicks right back to the one that is still on the page
    switching = id !== leaving.id;
    if (!switching) { app.go(step); return true; }
    restSensor();
    try {
      if (leaving.work.photo) await shelf.write(leaving);
      const steps = (id && await shelf.open(id)) || new History(), picture = steps.work.photo ? await pictureFrom(steps.work.photo) : null;
      if (turn !== turns) return false;
      Object.assign(app, { steps, finding: false });
      image = picture;
      clean();
      ready(app.work);
      app.derived = derive.from(app.work, app.rolls, image);       // says which steps are open
    } catch (problem) {
      if (turn !== turns) return false;
      shelf.opened(leaving.id);
      throw new Problem(`The photo of ${shelf.nameOf(id)} can't be read any more. Add that photo again. The other pieces are fine.`, { cause: problem });
    } finally { if (turn === turns) switching = hold(false); }
    for (const note of ['photo-note', 'blobs-note', 'rub-note', 'shape-note']) say($(note), '');
    app.go(step);
    app.findBlobs();
    if (!app.work.photo) showExample().catch((problem) => app.explain($('photo-note'), problem));
    return true;
  },
  // `kind` names a slider or a text box, so dragging it is one step to undo.
  changed(kind, join) {
    if (app.steps.note(app.work, kind, join) && !join) app.moves.undone = [];
    if (app.work.photo) shelf.keep(app.steps);
    saveRolls(app.rolls);
    app.draw();
  },
  async travel(work) {
    if (!work) return;
    try { await app.start(work, false); } catch (problem) { console.error(problem); }
    if (!app.allowed(app.step)) app.step = work.photo ? 'blobs' : 'photo';
    app.draw();
    app.findBlobs();
  },
  // Adding pieces and taking them off can be undone too. What came last goes back first.
  moved(move) { app.moves.done.push({ ...move, at: Date.now() }); app.moves.undone = []; },
  get canUndo() { return app.steps.past.length > 0 || app.moves.done.length > 0; },
  get canRedo() { return app.steps.next.length > 0 || app.moves.undone.length > 0; },
  undo: () => inLine(async () => {
    const { done, undone } = app.moves, move = done.at(-1);
    if (!move || (app.steps.past.length && app.steps.now.at > move.at)) return app.travel(app.steps.back());
    undone.push(done.pop());
    await move.back();
    app.draw();
  }),
  redo: () => inLine(async () => {
    const { done, undone } = app.moves, move = undone.at(-1);
    if (!move || (app.steps.next.length && app.steps.next.at(-1).at < move.at)) return app.travel(app.steps.forward());
    done.push(undone.pop());
    await move.again();
    app.draw();
  }),
  // The browser's Back button goes through the steps too, and a reload stays on the same one.
  go(step, back = false) {
    app.step = app.allowed(step) ? step : app.work.photo && step !== 'photo' ? 'blobs' : 'photo';
    if (!back && history.state?.step !== app.step) history[history.state?.step ? 'pushState' : 'replaceState']({ step: app.step }, '');
    if (app.step !== 'photo') app.findBlobs();
    if (app.step !== 'rub') restSensor();
    app.draw();
    $('panel').scrollTop = 0;
    if (window.matchMedia('(max-width: 56rem)').matches) $('work').scrollIntoView(); else if (window.scrollY) window.scrollTo(0, 0);
  },
  allowed: (step) => step === 'photo' || (!!app.work.photo && (step === 'blobs' || (app.work.colors.length > 0 && !!app.derived?.map))),

  // Finds the shapes in a new photo, and again after a new crop, but never over
  // changes someone made. `again` is for the buttons. `zoom` lets the page crop to the piece by itself.
  async findBlobs(again = false, zoom = !app.work.found) {
    const { photo } = app.work, { id } = app.steps;
    let key = seeking(app.work), search = id + key;
    if (!photo || (!again && app.finding === search)) return;
    if (!again && ['by hand', key].includes(app.work.found)) { lookAhead(app); return; }
    app.finding = search;
    app.draw();
    const stale = () => id !== app.steps.id || photo !== app.work.photo || key !== seeking(app.work);
    try {
      const closer = (near) => {
        Object.assign(app.work, near);
        key = seeking(app.work);
        app.finding = search = id + key;
        app.draw();
      };
      const found = await seek(app.work, image, app.look, { zoom, closer, stale });
      if (!found || stale()) return;
      Object.assign(app.work, found);
      app.failed.delete(app.work.piece);
      app.finding = false;
      app.changed('found', !again);
      say($('blobs-note'), '');
    } catch (problem) {
      if (!stale()) { app.failed.add(app.work.piece); app.explain($('blobs-note'), problem); }
    } finally {
      if (app.finding === search) app.finding = false;
    }
    app.draw();
    lookAhead(app);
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
    $('undo').disabled = !app.canUndo;
    $('redo').disabled = !app.canRedo;
    drawPieces(app);
    drawViews(app);
    for (const where of ['photo', 'blobs']) say($(`${where}-advice`), app.finding ? '' : app.work.advice || app.work.hint, !!app.work.advice);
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
    $('still-flat').hidden = !!work.photo || puffed;
    $('glance').hidden = $('tip').hidden = !work.photo || photo;
    if (derived.picture && !photo) {
      const { picture } = derived, thumb = $('thumb');
      thumb.width = picture.width;
      thumb.height = picture.height;
      thumb.getContext('2d').putImageData(picture, 0, 0);
      drawFlat($('flat'), picture, app.fitting, derived.colors);
    }
    if (solid) app.view.draw();
    // Coming from the flat shapes, they puff up once.
    if (step !== 'shape') flatYet = step !== 'print'; else if (flatYet && app.made && shaping === wanted) { flatYet = false; app.view.inflate((round) => { $('puffed').value = round; }); }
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
        const made = await app.ask('look', plan, { stale: () => key !== wanted });
        if (made && key === wanted) {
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
  async sharpen(now = false) {
    // With few cores there is one helper for everything, so it waits until someone wants to print or to keep a picture.
    if ((!spare && app.step !== 'print' && !now) || sharpening || shaping !== wanted || !app.made || app.step === 'blobs' || app.step === 'rub') return;
    const key = shaping, under = ground(app.work);
    sharpening = true;
    try {
      const made = await (spare || shaper).ask('look', { ...app.plan(), sharp: true }, { stale: () => key !== shaping || key !== wanted });
      if (made && key === shaping && key === wanted && app.step !== 'rub') app.use({ ...made, ground: under, sharp: true });
    } catch (problem) {
      console.error(problem);       // the quick shape stays up
      if (key === shaping) app.use({ ...app.made, sharp: true });
    }
    sharpening = false;
    if (key !== shaping) app.sharpen();
  },
  // Before a picture is taken: wait for the sculpture that was asked for, sharp and done puffing up.
  // In step 3 it changes with every slide, so there the quick one is right. False when there is
  // nothing to show: it couldn't be made (the note says why), or someone went back to step 1 or 2.
  async settled() {
    for (let tries = 0; tries < 480; tries++) {
      if (app.step === 'photo' || app.step === 'blobs' || (!app.made && shaping !== wanted && $('shaping').hidden)) return false;
      if (app.made && (app.step === 'rub' || (app.made.sharp && shaping === wanted && !app.view.blowing))) return true;
      if (tries % 8 === 0) app.sharpen(true);
      await new Promise((done) => setTimeout(done, 250));
    }
    return !!app.made;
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
// Another photo is on the page, so nothing that was made for the one before it may show up any more.
function clean() {
  clearTimeout(timer);
  shaping = wanted = '';
  later = wish = app.made = null;
  $('shaping').hidden = true;
  app.view.show([]);
  forget();
  forgetRub();
}
// What someone did once for another piece counts here too. Pieces from before have no little picture.
function ready(work) {
  work.hand ??= handNow();
  if (!work.map && image && work.colors.some((c) => c.taps)) Object.assign(work, fromTaps(work, cut(image, work.crop)));       // an old project
  if (!work.thumb && image) work.thumb = shrink(image, image.naturalWidth, image.naturalHeight, SMALL);
  return work;
}
// Two quick clicks on Undo wait for each other, and for a piece that is still opening.
const inLine = (job) => { going = going.then(() => opening).then(job).catch((problem) => console.error(problem)); return going; };

// While another piece or photo opens, the page still shows the old one, and a quick click would
// change that. So clicks don't count for that moment.
function hold(on) {
  clearTimeout(held);
  held = on ? setTimeout(hold, 4000, false) : null;       // never for good, whatever happens
  for (const el of document.querySelectorAll('#work > .tabs, #panel, #stage')) el.inert = on;
  return on;
}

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

setUpPhoto(app);
setUpPieces(app);
setUpViews(app);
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

// A project file has every piece in it, with its photos, its scans and what the sensor sent.
const slidesOf = async (work) => (await Promise.all([work, ...work.views].map((v) => app.readings.of(v.piece)))).flat();
app.slidesOf = slidesOf;
// Every piece has its own readings. A copy, or a project opened twice, gets new ones with the same slides.
app.ownReadings = async (work, slides) => {
  const views = [work, ...work.views], names = new Map(views.map((v) => [v.piece, shelf.owned(v.piece) ? newId() : v.piece])), named = (v) => ({ ...v, piece: names.get(v.piece) });
  await app.readings.add(...slides.map((s) => { const piece = names.get(s?.piece) || names.get(work.piece); return { ...s, piece, ...(piece === s?.piece ? {} : { id: newId() }) }; }));
  return { ...named(work), views: work.views.map(named) };
};
$('save').onclick = async () => {
  const list = shelf.list(), pieces = [];
  for (const { id } of list.length ? list : [{ id: app.steps.id }]) {
    const work = id === app.steps.id ? app.work : (await shelf.open(id))?.work;
    if (work) pieces.push({ work, slides: await slidesOf(work) });
  }
  give(`${list.length > 1 ? `art spectrum, ${list.length} pieces` : app.label()}.json`, allToFile(pieces, app.rolls), 'application/json');
};
app.openProject = async (file) => {
  const { pieces, left, rolls } = fromFile(await file.text(), file.name), before = app.work.photo ? app.steps.id : null, ids = [];
  app.rolls.mine = [...app.rolls.mine, ...rolls.filter((r) => !app.rolls.mine.some((m) => m.id === r.id))];
  for (const { work, slides } of pieces) {
    ids.push(await shelf.add(await app.ownReadings(work, slides)));
  }
  await app.openPiece(ids[0], 'shape');
  app.moved({ back: async () => { await app.openPiece(before); await shelf.take(ids); }, again: async () => { await shelf.bring(ids); await app.openPiece(ids[0], 'shape'); } });
  app.go('shape');
  if (left) throw new Problem(`${left} of ${left + pieces.length} pieces in ${file.name} are damaged, so they were left out. The others are open.`);
};
app.ownPattern = async (file) => {
  if (!app.allowed('shape')) throw new Problem('That looks like a pattern. Open a photo first. Then pick My own in step 4 and choose the file there.');
  app.go('shape');
  await app.readOwn(file);
};
$('open').onchange = ({ target }) => { addFiles(app, target.files); target.value = ''; };       // a photo or a pattern works here too
$('start-over').onclick = async () => {
  const ids = shelf.list().map((c) => c.id);
  firstRub();
  if (ids.length) await takeOff(app, ids); else await app.openPiece(null);
  app.go('photo');
};

window.addEventListener('popstate', ({ state }) => { if (state?.step) app.go(state.step, true); });
$('undo').onclick = app.undo;
$('redo').onclick = app.redo;
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type === 'text') return;
  e.preventDefault();
  if (e.shiftKey) app.redo(); else app.undo();
});
for (const how of ['pointerdown', 'keydown']) document.addEventListener(how, () => { app.touchedAt = performance.now(); }, { passive: true, capture: true });

shelf.told = (ok, full) => {
  $('not-saved').hidden = ok;
  $('not-saved').textContent = full ? 'There is no room left in this browser to keep all your work. Take off pieces you don\'t need, or press Save project before you close the page.' : "This browser won't let the page keep your work. Use Save project before you close it.";
  drawPieces(app);
};
shelf.parted = () => { say($('photo-note'), 'This piece was changed in another tab too. Both are kept, and this tab has its own copy now.'); drawPieces(app); };
// Another tab changed something. The piece shown here follows, unless someone is busy with it.
const follow = async () => {
  const card = shelf.cards.get(app.steps.id);
  if (!document.hidden && card && !card.gone && card.turn > app.steps.turn && !app.steps.dirty && !app.sliding) {
    const steps = await shelf.open(card.id);
    if (steps && card.id === app.steps.id && !app.steps.dirty && steps.turn > app.steps.turn) { const { work } = steps; Object.assign(steps, { work: app.work }); app.steps = steps; await app.start(work, false); }
  }
  drawPieces(app);
};
shelf.heard = follow;
document.addEventListener('visibilitychange', () => { if (document.hidden) shelf.write(app.steps); else follow(); });
window.addEventListener('pagehide', () => { shelf.leave(app.steps); shelf.write(app.steps); });
window.addEventListener('pageshow', (e) => { if (e.persisted) shelf.back(app.steps); });
// Only when something would really get lost does the page ask before it closes.
window.addEventListener('beforeunload', (e) => { if (app.adding() || (app.work.photo && !$('not-saved').hidden)) e.preventDefault(); });

// Until someone picks a photo, the stage shows what the example turns into.
async function showExample() {
  const work = await exampleWork(), made = new Derived().from(work, { mine: [], off: [] }, await pictureFrom(work.photo));
  const plan = { map: made.map, readings: made.colors.map((c) => c.shares), marks: [], must: [], set: work.set };
  for (const who of [shaper, spare].filter(Boolean)) {
    const { parts } = await who.ask('look', { ...plan, sharp: who === spare });
    if (app.work.photo) return;
    $('welcome').textContent = 'The example as puffy blobs. Drag to turn it, press a blob to squish it.';
    app.view.show(parts.map((p) => ({ ...p, hex: p.color < 0 ? made.baseRoll.hex : made.colors[p.color].shown })));
    if (!puffed) app.view.inflate((round) => { $('puffed').value = round; });
    puffed = app.view.works;
    $('still-flat').hidden = puffed;
  }
}

if (!app.view.works) { $('no-3d').hidden = false; $('save-picture').hidden = true; }
await shelf.begin();
app.draw();
try {
  const id = shelf.first(), { scans = 0, shapes = 0 } = shelf.cards.get(id) || {};
  await app.openPiece(id, history.state?.step || (scans ? 'rub' : shapes ? 'shape' : 'blobs'));
} catch (problem) {
  await app.openPiece(null, 'photo');
  app.explain($('photo-note'), problem);
}
lookAhead(app);
// From now on the page also opens without the internet.
if (!navigator.connection?.saveData) navigator.serviceWorker?.register('sw.js').catch(() => {});
