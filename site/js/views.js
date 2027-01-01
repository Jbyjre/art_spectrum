// Several photos of the same art. The shapes come from one of them. The others show which
// one that should be, and which colors it nearly lost.

import { hexToLab, toHex, toLinear } from './color.js';
import { colorUnder } from './derive.js';
import { nameColor } from './names.js';
import { $, make, say } from './page.js';
import { NONE, pack, placed, ROOM, unpack } from './shapemap.js';
import { photoStage } from './step-photo.js';
import { fresh, touched, viewOf } from './store.js';

const SEARCH = 'Looking through your photos for the best one';
let better = null;        // a photo that would do better, when someone is already past step 1

// Every photo of a piece, always in the order they came in.
export const photosOf = (work) => [viewOf(work), ...work.views].sort((a, b) => (a.piece < b.piece ? -1 : 1));
const numberOf = (work, piece) => 1 + photosOf(work).findIndex((v) => v.piece === piece);

// Every photo has its own light. They all show the same art, so on average it has to come out
// the same. This turns the colors of one photo into what they would be in the light of another.
const mean = (looks) => { const all = looks.reduce((n, l) => n + l.share, 0) || 1; return [0, 1, 2].map((c) => Math.max(0.002, looks.reduce((n, l) => n + l.share * toLinear(l.hex)[c], 0) / all)); };
const bright = (rgb) => 0.21 * rgb[0] + 0.72 * rgb[1] + 0.07 * rgb[2];
export function inLightOf(looks, other) {
  const from = mean(looks), to = mean(other), all = bright(to) / bright(from), gains = from.map((v, c) => all * Math.sqrt(to[c] / v / all));
  return looks.map((l) => ({ ...l, hex: toHex(toLinear(l.hex).map((v, c) => v * gains[c])) }));
}
// How bright a color is still counts for less than which color it is.
const apart = (a, b) => { const [p, q] = [hexToLab(a), hexToLab(b)]; return Math.hypot(0.5 * (p[0] - q[0]), p[1] - q[1], p[2] - q[2]); };
const SAME = 15, upper = (words) => words[0].toUpperCase() + words.slice(1);
const closest = (hex, list) => list.reduce((best, h, i) => { const d = apart(hex, h); return d < best.d ? { i, d } : best; }, { i: -1, d: SAME });
// Which colors of one photo are which colors of another. Both have to agree.
export function pairs(from, to) {
  return from.map((hex, i) => [i, closest(hex, to).i]).filter(([i, j]) => j >= 0 && closest(to[j], from).i === i);
}

// Art that runs off the edge of the photo is only partly in it.
function cutOff({ map: packed, crop }) {
  const map = unpack(packed);
  if (!map) return false;
  const { width: w, height: h, labels } = map, much = (long, at) => { let n = 0; for (let i = 0; i < long; i++) if (labels[at(i)] !== NONE) n++; return n / long > 0.15; };
  return (crop.left < 0.01 && much(h, (y) => y * w)) || (crop.right > 0.99 && much(h, (y) => y * w + w - 1)) || (crop.top < 0.01 && much(w, (x) => x)) || (crop.bottom > 0.99 && much(w, (x) => (h - 1) * w + x));
}
const sizeOf = ({ map: packed, crop }) => { const map = unpack(packed); return map ? (map.labels.reduce((n, v) => n + (v !== NONE), 0) / map.labels.length) * (crop.right - crop.left) * (crop.bottom - crop.top) : 0; };

// How well each photo shows the whole piece: nothing wrong with it, nothing cut off, every
// color there, no shadows taken for a color, and the piece big in it. What at least half of
// the photos have is a color of the art.
export function rate(views) {
  const kinds = [], seen = views.map((v) => (v.looks.length ? inLightOf(v.looks, views[0].looks.length ? views[0].looks : v.looks) : []).filter((l) => l.share > 0.015).map((l) => l.hex));
  seen.forEach((list, n) => list.forEach((hex) => { const at = closest(hex, kinds.map((k) => k.hex)).i; if (at < 0) kinds.push({ hex, seen: new Set([n]) }); else kinds[at].seen.add(n); }));
  const often = kinds.filter((k) => k.seen.size >= views.length / 2), real = often.length ? often : kinds, things = views.some((v) => v.kept === 'piece' && !cutOff(v));
  return views.map((v, n) => {
    const has = real.filter((k) => k.seen.has(n)).length, odd = kinds.filter((k) => k.seen.has(n) && !real.includes(k)).length;
    return (v.advice ? -2 : 0) + (v.sure ? 0.5 : 0) + 3 * (has / Math.max(1, real.length)) - 0.2 * odd - (things && (v.kept !== 'piece' || cutOff(v)) ? 1.5 : 0) + Math.min(1, 1.5 * sizeOf(v));
  });
}

// What somebody did with this one photo. The page never goes to another one by itself then.
const worked = (v) => !!(v.marks.length || v.ring || v.found === 'by hand' || (!v.near && (v.how || v.crop.left || v.crop.top || v.crop.right < 1 || v.crop.bottom < 1)) || v.colors.some((c) => c.roll || c.name || c.mine));
const choosing = ({ work }) => work.views.length > 0 && !work.picked && !worked(work) && !photoStage().circling;
// Photos nobody has looked at yet. One that can't be looked at never holds up the others.
const toLook = (app) => photosOf(app.work).filter((v) => !v.found && !app.failed.has(v.piece)).length;

// Once every photo has been looked at, the page goes on with the best one. Past step 1 it
// only says so. `looked` means that a photo of this piece was looked at just now.
export async function settle(app, looked = false) {
  const { work } = app, seen = photosOf(work).filter((v) => v.found), choose = choosing(app);
  if (!work.views.length || !seen.length) return;
  if (toLook(app)) { app.draw(); return; }
  if (choose) {
    const rates = rate(seen), now = seen.findIndex((v) => v.piece === work.piece), best = rates.indexOf(Math.max(...rates)), { piece } = seen[best], other = now < 0 || rates[best] - rates[now] > 0.25;
    if (other && app.step === 'photo') {
      if (!(await app.start({ ...swapped(work, piece), picked: 'page' }, true, true).catch((problem) => console.error(problem)))) return;
      say($('photo-note'), `Photo ${numberOf(work, piece)} shows your art best, so the shapes come from that one.`);
    } else {
      if (other) better = { id: app.steps.id, piece }; else say($('photo-note'), `Photo ${numberOf(work, work.piece)} shows your art best.`);
      app.work.picked = 'page';
      app.changed('found', true);
    }
  }
  if ((choose || looked) && app.work.found !== 'by hand') bringBack(app);
  app.draw();
}

// A color can be so pale in one photo that it went into the shape around it, and clear in
// another. Then it comes back: the patch has to lie at the same spot of the art, be about as
// big, and lean toward the clear color. Photos with other colors or worse ones don't count.
function bringBack(app) {
  const { work } = app, map = unpack(work.map), rates = rate([viewOf(work), ...work.views]);
  if (!map || work.helped || !work.lost.length || !work.looks.length) return;
  const mine = work.looks.map((l) => l.hex), proof = work.views.flatMap((v, n) => {
    const list = inLightOf(v.looks, work.looks), other = pairs(mine, list.map((l) => l.hex)), taken = new Set(other.map(([, j]) => j)), theirs = unpack(v.map);
    if (!theirs || rates[n + 1] < rates[0] - 1 || other.length < 0.5 * mine.length) return [];
    return [list.map((l, j) => ({ ...l, at: spotOf(theirs, j), free: !taken.has(j) && l.share > 0.015 })).filter((l) => l.free && l.at)];
  });
  const names = [], left = [];
  let now = map, colors = work.colors, looks = work.looks;
  for (const l of work.lost) {
    const more = !l.back && proof.length && colors.length < ROOM ? placed(now, l.runs, colors.length) : null, at = more && spotOf(more, colors.length);
    const host = at && work.looks[map.labels[more.labels.indexOf(colors.length)]], clear = host && proof.map((list) => list.find((o) => Math.hypot(o.at.x - at.x, o.at.y - at.y) < 0.15 && o.at.part / at.part < 3 && at.part / o.at.part < 3 && leans(host.hex, l.hex, o.hex))).filter(Boolean);
    if (!clear || clear.length < proof.length / 2 || !clear.length) { left.push(l); continue; }
    now = more;
    colors = [...colors, { roll: null }];
    looks = [...looks, { hex: l.hex, share: at.part }];
    names.push(nameColor(clear[0].hex));
  }
  if (!names.length) return;
  Object.assign(work, { map: pack(now), colors, lost: left, helped: true, looks });
  app.changed('found', true);
  say($('blobs-note'), `${upper([...new Set(names)].join(' and '))} is pale in this photo but clear in another one, so the page added it.`);
}
// The middle of a shape inside the whole piece, from 0 to 1, and how much of the piece it is.
function spotOf({ width, labels }, label) {
  let [left, top, right, bottom, x, y, n, all] = [Infinity, Infinity, 0, 0, 0, 0, 0, 0];
  labels.forEach((v, k) => { if (v === NONE) return; const u = k % width, w = Math.floor(k / width); all++; left = Math.min(left, u); right = Math.max(right, u); top = Math.min(top, w); bottom = Math.max(bottom, w); if (v === label) { x += u; y += w; n++; } });
  return n ? { x: (x / n - left) / Math.max(1, right - left), y: (y / n - top) / Math.max(1, bottom - top), part: n / all } : null;
}
// Is this pale color on the way from the color around it to the clear one?
function leans(around, pale, clear) {
  const [a, p, c] = [around, pale, clear].map((h) => { const [l, u, v] = hexToLab(h); return [0.5 * l, u, v]; }), d = p.map((v, i) => v - a[i]), e = c.map((v, i) => v - a[i]), long = Math.hypot(...d), far = Math.hypot(...e);
  return long > 4 && far > 15 && d.reduce((sum, v, i) => sum + v * e[i], 0) / (long * far) > 0.7;
}

const swapped = (work, piece) => ({ ...work, ...work.views.find((v) => v.piece === piece), views: work.views.map((v) => (v.piece === piece ? viewOf(work) : v)) });

// Someone picks another photo for the shapes. Scans, rolls and names go along.
export async function usePhoto(app, piece) {
  const { work, derived } = app;
  better = null;
  if (piece === work.piece || !work.views.some((v) => v.piece === piece)) return;
  const left = { map: derived.map, marks: derived.marks, colors: derived.colors.map((c, i) => ({ ...work.colors[i], hex: c.hex })) };
  if (!(await app.start({ ...swapped(work, piece), picked: 'hand' }))) return;
  if (!app.work.found) await app.findBlobs();
  if (app.work.piece !== piece || !app.derived.map) return;
  if (app.work.found !== 'by hand' && app.work.views.every((v) => v.found)) bringBack(app);
  const many = carry(app, left);
  say($('photo-note'), `The shapes come from photo ${numberOf(app.work, piece)} now.${many ? ` ${many === 1 ? 'One scan' : `${many} scans`} moved along to the same colors.` : ''}`);
  app.draw();
}

// Both photos show the same real thing, so what the sensor said about a color still counts.
// Colors that already have scans in this photo keep those.
function carry(app, left) {
  const { work, derived } = app, here = new Set(derived.marks.map((m) => underMark(derived.map, m)));
  const more = [];
  let changed = false;
  if (!left.map) return 0;
  const now = looksOf(derived.map, derived.colors);
  for (const [i, j] of pairs(inLightOf(looksOf(left.map, left.colors), now).map((l) => l.hex), now.map((l) => l.hex))) {
    const was = left.colors[i], color = work.colors[j];
    for (const key of ['roll', 'name', 'mine', 'reads']) if (was[key] && !color[key]) { color[key] = was[key]; changed = true; }
    if (here.has(j)) continue;
    const from = boxOf(left.map, i), to = boxOf(derived.map, j);
    for (const mark of left.marks) if (underMark(left.map, mark) === i) { const put = place(derived.map, j, mark, from, to); if (put) more.push(onPhoto(put, work.crop)); }
  }
  if (more.length) work.marks = [...work.marks, ...more];
  if (more.length || changed) app.changed('found', true);
  return more.length;
}
// The colors as they are now, also after somebody changed the shapes.
function looksOf({ labels }, colors) {
  const count = colors.map(() => 0);
  labels.forEach((v) => { if (v !== NONE) count[v]++; });
  return colors.map(({ hex }, i) => ({ hex, share: count[i] / labels.length }));
}
const middleOf = (m) => m.at || (m.points ? m.points[m.points.length >> 1] : null);
const underMark = (map, m) => { const at = middleOf(m); return colorUnder(map, at ? { from: at, to: at } : m); };
function boxOf({ width, height, labels }, label) {
  let [left, top, right, bottom] = [width, height, 0, 0];
  labels.forEach((v, k) => { if (v === label) { const x = k % width, y = Math.floor(k / width); left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1); } });
  return { x: left / width, y: top / height, w: Math.max(1, right - left) / width, h: Math.max(1, bottom - top) / height };
}
// Puts a mark at the same spot of the same shape. Another angle can push it off the shape.
// Then it moves to the nearest spot where it fits, and gets shorter when it has to.
function place(map, label, mark, from, to) {
  const move = ([x, y]) => [to.x + ((x - from.x) / from.w) * to.w, to.y + ((y - from.y) / from.h) * to.h], all = (m, job) => (m.points ? { ...m, points: m.points.map(job) } : { ...m, from: job(m.from), to: job(m.to), ...(m.at ? { at: job(m.at) } : {}) });
  const first = all(mark, move), mid = middleOf(first) || [(first.from[0] + first.to[0]) / 2, (first.from[1] + first.to[1]) / 2], { width, height, labels } = map;
  if (underMark(map, first) === label) return first;
  const spots = [];
  for (let k = 0; k < labels.length; k += 3) if (labels[k] === label) { const x = ((k % width) + 0.5) / width, y = (Math.floor(k / width) + 0.5) / height; spots.push([x, y, Math.hypot(x - mid[0], y - mid[1])]); }
  spots.sort((a, b) => a[2] - b[2]);
  for (const size of [1, 0.6, 0.3]) for (let n = 0; n < spots.length; n += Math.max(1, Math.floor(spots.length / 60))) {
    const [x, y] = spots[n], put = all(first, ([u, v]) => [x + (u - mid[0]) * size, y + (v - mid[1]) * size]);
    if (underMark(map, put) === label) return put;
  }
  return null;
}
function onPhoto(m, { left, top, right, bottom }) {
  const point = ([u, v]) => [left + u * (right - left), top + v * (bottom - top)].map((n) => +n.toFixed(4));
  return m.points ? { ...m, r: m.r * (right - left), points: m.points.map(point) } : { ...m, from: point(m.from), to: point(m.to), ...(m.at ? { at: point(m.at) } : {}) };
}

// Undo goes one step back in the piece when nothing else happened to it since. Otherwise
// only the photos move, and everything done later stays.
async function takeBack(app, at, other) {
  if (app.steps.now.at === at && app.steps.past.length) await app.travel(app.steps.back()); else await app.start(other(app.work), true, true);
}
async function doAgain(app, at, other) {
  if (app.steps.next.at(-1)?.at === at) await app.travel(app.steps.forward()); else await app.start(other(app.work));
}
// The piece without some of its photos.
function without(work, gone) {
  const views = work.views.filter((v) => !gone.has(v.piece));
  if (!gone.has(work.piece)) return { ...work, views };
  return views.length ? { ...work, ...views[0], views: views.slice(1) } : work;
}
const withThem = (work, more) => { const have = new Set([work, ...work.views].map((v) => v.piece)); return { ...work, views: [...work.views, ...more.filter((v) => !have.has(v.piece))] }; };

// Makes one piece out of several. The one someone worked on stays, and the rest join it.
export async function together(app, ids) {
  const there = ids.filter((id) => app.shelf.cards.get(id) && !app.shelf.cards.get(id).gone), all = [];
  await app.shelf.write(app.steps);
  for (const id of there) all.push({ id, work: id === app.steps.id ? app.work : (await app.shelf.open(id)).work });
  if (all.length < 2) return;
  const main = all.find(({ work }) => touched({ ...work, views: [] })) || all[0], others = all.filter((one) => one !== main), more = others.flatMap(({ work }) => [viewOf(work), ...work.views]), gone = others.map((o) => o.id);
  if (!(await app.openPiece(main.id, app.step === 'photo' ? 'photo' : app.step))) return;
  // With more photos there can be a better one than the page picked before.
  await app.start({ ...withThem(app.work, more), picked: app.work.picked === 'hand' ? 'hand' : '' });
  const { at } = app.steps.now, own = new Set(more.map((v) => v.piece));
  await app.shelf.take(gone);
  app.moved({
    back: async () => { await app.openPiece(main.id); await takeBack(app, at, (work) => without(work, own)); await app.shelf.bring(gone); },
    again: async () => { await app.openPiece(main.id); await doAgain(app, at, (work) => withThem(work, more)); await app.shelf.take(gone); },
  });
  say($('photo-note'), '');
  if (toLook(app)) app.draw(); else await settle(app, true);
  app.lookAhead();
}

// The photo in use becomes a piece of its own, with its shapes and its scans.
export async function onItsOwn(app) {
  const { work } = app, from = app.steps.id, own = new Set([work.piece]), view = viewOf(work);
  if (!work.views.length) return;
  const { set, mine, paper, hand, printer, baseRoll } = work, id = await app.shelf.add({ ...fresh(), ...view, set: { ...set }, mine, paper, hand, printer, baseRoll });
  await app.start(without(work, own));
  const { at } = app.steps.now;
  app.moved({
    back: async () => { await app.openPiece(from); await takeBack(app, at, (now) => withThem(now, [view])); await app.shelf.take([id]); },
    again: async () => { await app.openPiece(from); await app.shelf.bring([id]); await doAgain(app, at, (now) => without(now, own)); },
  });
  say($('photo-note'), `That photo is ${app.shelf.nameOf(id)} now.`);
  app.draw();
}

export function setUpViews(app) {
  $('own-piece').onclick = () => onItsOwn(app);
  $('drop-photo').onclick = async () => {
    const { work } = app;
    if (!work.views.length) return;
    await app.start({ ...without(work, new Set([work.piece])), picked: 'hand' });
    say($('photo-note'), 'That photo is off. Undo brings it back.');
    app.findBlobs();
  };
  $('use-better').onclick = () => usePhoto(app, better?.piece);
}

export function drawViews(app) {
  const { work } = app, all = photosOf(work), now = all.findIndex((v) => v.piece === work.piece), left = toLook(app), note = $('photo-note'), busy = note.textContent.startsWith(SEARCH);
  if (left && choosing(app)) { if (busy || !note.textContent) say(note, `${SEARCH}: ${all.length - left + 1} of ${all.length}.`); } else if (busy) say(note, '');
  if (better && (better.id !== app.steps.id || better.piece === work.piece || worked(work))) better = null;
  $('better').hidden = !better;
  if (better) { const n = numberOf(work, better.piece); $('better-words').textContent = `Photo ${n} shows your art better than this one.`; $('use-better').textContent = `Use photo ${n}`; }
  $('photos-of').hidden = !work.views.length;
  if (!work.views.length || app.step !== 'photo') return;
  $('photos-said').textContent = `The shapes come from photo ${now + 1}. Click another one to use that.`;
  $('photo-row').replaceChildren(...all.map((v, i) => make('button', { type: 'button', className: 'shot', ariaPressed: String(i === now), ariaLabel: `Photo ${i + 1}`, title: `Photo ${i + 1}`, onclick: () => usePhoto(app, v.piece) }, make('img', { src: v.thumb || v.photo, alt: '' }), String(i + 1))));
}
