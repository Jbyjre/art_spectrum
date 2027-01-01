// Adding photos, as many as someone likes, and going from one piece to the next.

import { Problem } from './bands.js';
import { Stopped } from './crew.js';
import { $, make, say } from './page.js';
import { openPhoto, pictureFrom, stampOf } from './photo.js';
import { seek } from './seek.js';
import { fresh, touched } from './store.js';
import { unzip } from './unzip.js';
import { settle, together } from './views.js';

const queue = { files: [], now: null, total: 0, done: 0, added: [], bad: [], twice: [], running: false, stopped: false };
const ahead = { running: new Set(), taken: new Set() };
let question = null, drawn = '', shown = '';     // what the newest photos show, what the row shows now, and which piece it went to

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const few = (list) => (list.length > 4 ? [...list.slice(0, 3), `${list.length - 3} more`] : list);
const both = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

// One after the other, so twenty big photos never fill the memory. The first one opens right
// away and the rest come in while someone is already working. `instead` means the new photo
// takes the place of this one, unless there is work in it.
export async function addFiles(app, files, { instead = false } = {}) {
  const list = [...(files || [])].map((file, i) => ({ file, show: i === 0 }));
  if (!list.length) return;
  if (queue.running) {
    // Two times one photo, quickly: the first one was a mistake.
    if (instead && queue.total === 1 && !queue.added.length) queue.now.wrong = true; else queue.total += list.length;
    queue.files.push(...list);
    drawPieces(app);
    return;
  }
  Object.assign(queue, { files: list, total: list.length, done: 0, added: [], bad: [], twice: [], running: true, stopped: false });
  const before = app.work.photo ? app.steps.id : null, old = before && instead && !touched(app.work) ? before : null;
  question = null;
  try {
    while (queue.files.length) {
      const one = queue.files.shift();
      queue.now = one;
      say($('photo-note'), queue.total > 1 ? `Opening photo ${queue.done + 1} of ${queue.total}.` : /\.json$/i.test(one.file.name) ? 'Opening the project.' : 'Opening the photo.');
      drawPieces(app);
      try { await addOne(app, one); } catch (problem) { if (!one.wrong) queue.bad.push({ name: one.file.name, problem }); }
      if (queue.stopped) break;
      if (!one.wrong) queue.done++;
    }
  } finally { queue.running = false; }
  const { added } = queue;
  // Asks the browser not to clear this when the disk gets full. Firefox would show a question for that.
  if (added.length && !/Firefox/.test(navigator.userAgent)) navigator.storage?.persist?.().catch(() => {});
  if (old && added.length) await app.shelf.take([old]);
  if (added.length) {
    app.moved({
      back: async () => { question = null; await app.shelf.bring(old ? [old] : []); if (added.includes(app.steps.id)) await app.openPiece(old || before); await app.shelf.take(added); },
      again: async () => { await app.shelf.bring(added); await app.openPiece(added[0]); await app.shelf.take(old ? [old] : []); },
    });
    if ((before && !old) || added.length > 1) question = { ids: added, before: old ? null : before };
  }
  report(app);
  app.draw();
  lookAhead(app);
}

// Everything that got dropped, also what is in a folder.
async function dropped({ items, files }) {
  const parts = [...(items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean), plain = [...files], all = [];
  if (!parts.some((p) => p.isDirectory)) return plain;
  const walk = async (part) => {
    if (part.isFile) { if (!/^(\.|thumbs\.db|desktop\.ini)/i.test(part.name)) all.push(await new Promise((done, fail) => part.file(done, fail))); return; }
    for (const reader = part.createReader(); ;) {
      const some = await new Promise((done, fail) => reader.readEntries(done, fail));
      if (!some.length) return;
      for (const one of some) await walk(one);
    }
  };
  for (const part of parts) await walk(part);
  return all;
}

async function addOne(app, one) {
  const { show } = one, file = one.file.open ? await one.file.open() : one.file;        // or one out of a .zip
  if (/\.zip$/i.test(file.name)) { const all = (await unzip(file)).map((f, i) => ({ file: f, show: show && i === 0 })); queue.files.unshift(...all); queue.total += all.length - 1; queue.done--; return; }
  if (/\.json$/i.test(file.name)) { await app.openProject(file); return; }
  if (/\.(stl|3mf|obj)$/i.test(file.name)) { await app.ownPattern(file); return; }
  const stamp = await stampOf(file), twin = app.shelf.has(stamp);
  if (twin) { if (!one.wrong) queue.twice.push({ name: file.name, id: twin.id }); return; }
  const { photo, thumb, note } = await openPhoto(file);
  if (queue.stopped || one.wrong) return;
  const { printer, baseRoll, paper } = app.work, id = await app.shelf.add({ ...fresh(), photo, thumb, stamp, hint: note, printer, baseRoll, paper });
  queue.added.push(id);
  if (show || queue.added.length === 1) await app.openPiece(id, 'photo');
}

// What came of it, in a sentence or two.
function report(app) {
  const { added, bad, twice, total, done, stopped } = queue, note = $('photo-note');
  if (bad.length && app.step !== 'photo') app.go('photo');         // what went wrong is written there
  if (bad.length === 1 && total === 1) { app.explain(note, bad[0].problem); return; }
  if (twice.length === 1 && total === 1) { say(note, 'That photo is already here.'); app.openPiece(twice[0].id, 'photo'); return; }
  const names = (list) => both(few(list.map((one) => one.name))), words = [
    stopped ? `Stopped. ${added.length} of ${total} photos are open.` : total > 1 && added.length ? `${count(added.length, 'photo')} opened.` : '',
    twice.length ? `${names(twice)} ${twice.length === 1 ? 'was' : 'were'} already here.` : '',
    bad.length === 1 ? `${bad[0].name}: ${bad[0].problem instanceof Problem ? bad[0].problem.message : "it didn't open. Try it again, or save it as a JPG."}` : bad.length ? `These didn't open: ${names(bad)}. They may be damaged, or no pictures at all. JPG and PNG always work.` : '',
  ].filter(Boolean);
  if (done || stopped) say(note, words.join(' '), bad.length > 0);
}

// Taking a piece off can be undone.
export async function takeOff(app, ids) {
  const list = app.shelf.list().map((c) => c.id), open = app.steps.id, next = list.find((id, i) => !ids.includes(id) && i > list.indexOf(open)) || list.filter((id) => !ids.includes(id)).at(-1);
  const name = app.shelf.nameOf(ids[0]), go = async () => { if (ids.includes(app.steps.id)) await app.openPiece(next || null); await app.shelf.take(ids); };
  await go();
  app.moved({ back: async () => { await app.shelf.bring(ids); await app.openPiece(ids.includes(open) ? open : app.steps.id); }, again: go });
  say($('photo-note'), `${ids.length > 1 ? `${ids.length} pieces are` : `${name} is`} off the page. Undo brings ${ids.length > 1 ? 'them' : 'it'} back.`);
  app.draw();
}

// While nothing else goes on, the page looks at photos nobody opened yet. First the other
// photos of the open piece, because someone is waiting for those. Weak computers stop there.
const waitingFor = (app) => (app.work.found || app.failed.has(app.work.piece) ? app.work.views.filter((v) => !v.found && !app.failed.has(v.piece)) : []);
const quiet = (app, who) => new Promise((done) => {
  const look = () => (queue.running || app.sliding || who.busy || (!waitingFor(app).length && performance.now() - app.touchedAt < 800) ? setTimeout(look, 250) : done());
  look();
});
function nextLook(app) {
  const view = waitingFor(app).find((v) => !ahead.taken.has(v.piece));
  if (view) return { key: view.piece, id: app.steps.id, photo: view };
  const card = app.strong && app.shelf.list().find((c) => (!c.looked || c.rest) && c.id !== app.steps.id && !app.failed.has(c.id) && !ahead.taken.has(c.id));
  return card ? { key: card.id, id: card.id, photo: null } : null;
}
export const lookAhead = (app) => app.finders.forEach((who) => { if (!ahead.running.has(who)) lookWith(app, who); });
async function lookWith(app, who) {
  // Only photos nobody has looked at get the answer, and only when it's still about that photo.
  const into = (work, photo, found) => {
    const fits = (v) => v.photo === photo && !v.found;
    return fits(work) ? { ...work, ...found } : work.views.some(fits) ? { ...work, views: work.views.map((v) => (fits(v) ? { ...v, ...found } : v)) } : null;
  };
  ahead.running.add(who);
  for (;;) {
    await quiet(app, who);
    const next = nextLook(app);
    if (!next) break;
    ahead.taken.add(next.key);
    try {
      const work = next.photo ? app.work : (await app.shelf.open(next.id)).work, view = next.photo || [work, ...work.views].find((v) => !v.found);
      if (!view) throw new Error('nothing to look at');
      const found = await seek({ ...view, set: work.set }, await pictureFrom(view.photo), (job, plan, how) => who.ask(job, plan, how));
      if (next.id !== app.steps.id) await app.shelf.change(next.id, (now) => into(now, view.photo, found));
      else {
        const now = into(app.work, view.photo, found);
        if (now) { app.work = now; app.changed('found', true); }
      }
    } catch (problem) { if (!(problem instanceof Stopped)) { app.failed.add(next.key); console.error(problem); } }
    ahead.taken.delete(next.key);
    if (next.id === app.steps.id) await settle(app, true);
    drawPieces(app);
  }
  ahead.running.delete(who);
  await settle(app);
}

export function setUpPieces(app) {
  app.adding = () => queue.running;
  const take = (how) => (e) => { addFiles(app, e.target.files, how); e.target.value = ''; };
  $('photo').onchange = take({ instead: true });
  $('more-photos').onchange = take();
  $('stop-adding').onclick = () => { queue.stopped = true; queue.files = []; drawPieces(app); };
  // A file dropped beside the page's own spot would open instead of the page.
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', async (e) => { e.preventDefault(); try { addFiles(app, await dropped(e.dataTransfer)); } catch { say($('photo-note'), "That folder can't be read. Choose the photos in it instead.", true); } });
  document.addEventListener('paste', (e) => { if (e.clipboardData?.files.length) { e.preventDefault(); addFiles(app, e.clipboardData.files); } });
  $('copy-piece').onclick = async () => {
    const before = app.steps.id, id = await app.shelf.add({ ...(await app.ownReadings(structuredClone(app.work), await app.slidesOf(app.work))), title: `${app.shelf.nameOf(before)} copy`.slice(0, 60) });
    await app.openPiece(id);
    app.moved({ back: async () => { await app.openPiece(before); await app.shelf.take([id]); }, again: async () => { await app.shelf.bring([id]); await app.openPiece(id); } });
    app.draw();
  };
}

export function drawPieces(app) {
  const list = app.shelf.list(), many = list.length > 1 || (queue.running && queue.total > 1);
  $('work').classList.toggle('many', many);
  $('shelf').hidden = !many;
  $('how-many').textContent = `Your art (${list.length})`;
  $('adding').textContent = queue.running ? `Opening photo ${Math.min(queue.total, queue.done + 1)} of ${queue.total}` : '';
  $('stop-adding').hidden = !queue.running || queue.total < 2;
  const key = JSON.stringify([app.steps.id, many, list.map((c) => [c.id, c.title, c.number, c.shapes, c.looked, c.photos, c.thumb.length])]);
  if (key !== drawn) {
    drawn = key;
    $('pieces').replaceChildren(...(many ? list.map((card) => chip(app, card)) : []));
  }
  if (many && app.steps.id !== shown) {
    // Only the row moves, never the page under someone's finger.
    const box = $('pieces'), open = box.querySelector('[aria-pressed=true]')?.parentElement, a = box.getBoundingClientRect(), b = open?.getBoundingClientRect();
    if (b && (b.left < a.left || b.right > a.right)) box.scrollLeft += b.left - a.left - 8;
    if (b && (b.top < a.top || b.bottom > a.bottom)) box.scrollTop += b.top - a.top - 3;
    shown = app.steps.id;
  }
  drawQuestion(app);
  const gone = app.shelf.gone();
  $('gone').hidden = !gone.length;
  $('gone-rows').replaceChildren(...gone.slice(0, 20).map((c) => make('button', { type: 'button', className: 'link', textContent: app.shelf.nameOf(c.id), onclick: async () => { await app.shelf.bring([c.id]); await app.openPiece(c.id); } })));
}

function chip(app, card) {
  const name = app.shelf.nameOf(card.id), open = card.id === app.steps.id;
  return make('li', {},
    make('button', { type: 'button', className: 'piece', ariaPressed: String(open), title: name, onclick: () => app.openPiece(card.id) },
      make('img', { src: card.thumb || 'icon.svg', alt: '' }),
      make('span', {}, make('b', { textContent: name }), make('small', { textContent: [card.photos > 1 ? `${card.photos} photos` : '', card.looked ? count(card.shapes, 'shape') : ''].filter(Boolean).join(', ') }))),
    make('button', { type: 'button', className: 'off', ariaLabel: `Take off ${name}`, title: 'Take off', textContent: '×', onclick: () => takeOff(app, [card.id]) }));
}

// Only the person knows if a few photos show one piece or several.
function drawQuestion(app) {
  $('same-art').hidden = !question;
  if (!question) return;
  const here = (id) => app.shelf.cards.get(id) && !app.shelf.cards.get(id).gone, ids = question.ids.filter(here), before = here(question.before) ? question.before : null, n = ids.length;
  if (n + (before ? 1 : 0) < 2) { $('same-art').hidden = true; return; }      // Undo can bring the others back
  const answer = (words, job) => make('button', { type: 'button', className: 'button quiet', textContent: words, onclick: () => { question = null; job(); app.draw(); } });
  $('same-words').textContent = before ? (n === 1 ? 'What does the new photo show?' : `What do the ${n} new photos show?`) : `Do these ${n} photos show the same art?`;
  $('same-answers').replaceChildren(...[
    before ? answer(`The same art as ${app.shelf.nameOf(before)}`, () => together(app, [before, ...ids])) : null,
    n > 1 ? answer(before ? 'One new piece' : 'Yes, one piece', () => together(app, ids)) : null,
    answer(before ? (n > 1 ? 'Different pieces' : 'A new piece') : 'No, different pieces', () => {}),
  ].filter(Boolean));
}
