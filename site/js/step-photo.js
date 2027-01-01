// Step 1: open a photo and crop it.

import { fromTaps } from './derive.js';
import { $, say } from './page.js';
import { cut, openPhoto, pictureFrom, shrink } from './photo.js';
import { fresh } from './store.js';

const SIDES = ['left', 'top', 'right', 'bottom'], ALL = { left: 0, top: 0, right: 1, bottom: 1 };
let circling = false;
export const photoStage = () => ({ circling });

export function setUpPhoto(app) {
  const open = async (file) => {
    if (!file) return;
    say($('photo-note'), 'Opening the photo');
    try {
      let about = '';
      const opened = await app.start(openPhoto(file).then(({ photo, note }) => {
        const { printer, baseRoll, paper } = app.work;
        about = note;
        return { ...fresh(), photo, printer, baseRoll, paper };
      }));
      if (!opened) return;
      circling = false;
      if (app.step !== 'photo') app.go('photo');
      say($('photo-note'), about);
      app.findBlobs();
    } catch (problem) {
      app.explain($('photo-note'), problem);
    }
  };
  $('photo').onchange = (e) => { open(e.target.files[0]); e.target.value = ''; };
  const drop = $('stage');
  drop.addEventListener('dragover', (e) => e.preventDefault());
  drop.addEventListener('drop', (e) => { e.preventDefault(); open(e.dataTransfer.files[0]); });
  $('try-example').onclick = async () => {
    try {
      if (await app.start(exampleWork())) app.go('blobs');
    } catch (problem) {
      app.explain($('photo-note'), problem);
    }
  };
  $('title').oninput = (e) => { app.work.title = e.target.value; app.changed('title'); };
  // What goes in: just the piece, everything, or what someone circles.
  // A crop the page made by itself goes away again with the choice it was for.
  const choose = (how) => { circling = false; Object.assign(app.work, { how, ring: null, ...(app.work.near ? { crop: ALL, near: false } : {}) }); app.draw(); app.findBlobs(true, how === 'piece'); };
  $('take-piece').onclick = () => choose('piece');
  $('take-whole').onclick = () => choose('whole');
  $('take-ring').onclick = () => { circling = !circling; app.draw(); };
  $('whole').onclick = () => { const old = app.work.crop; circling = false; Object.assign(app.work, { crop: ALL, ring: null, near: false, how: app.work.near ? '' : app.work.how }); app.recropped(old); };
  let before = null;
  for (const side of SIDES) {
    $(`crop-${side}`).oninput = (e) => {
      const crop = { ...app.work.crop, [side]: e.target.value / 100 };
      if (crop.right - crop.left < 0.08 || crop.bottom - crop.top < 0.08) return;
      before ||= app.work.crop;
      app.work.crop = crop;
      app.drawStage();
    };
    $(`crop-${side}`).onchange = () => { if (before) { app.work.near = false; app.recropped(before); } before = null; };
  }
  $('to-blobs').onclick = () => app.go('blobs');
}

// Someone drew a line around their piece. The photo is cropped to it, so the piece
// gets all the detail there is, and the page finds its edge inside the line.
export function circled(app, line) {
  circling = false;
  const xs = line.map((p) => p.x), ys = line.map((p) => p.y), edge = (list, pick, way) => Math.min(1, Math.max(0, pick(...list) + way * 0.03));
  const crop = { left: edge(xs, Math.min, -1), top: edge(ys, Math.min, -1), right: edge(xs, Math.max, 1), bottom: edge(ys, Math.max, 1) };
  if (Math.max(...xs) - Math.min(...xs) < 0.05 || Math.max(...ys) - Math.min(...ys) < 0.05) { say($('photo-note'), 'Draw all the way around your art, in one line.', true); app.draw(); return; }
  Object.assign(app.work, { crop, how: '', ring: line, near: false });
  app.draw();
  app.findBlobs(true);
}

export function drawPhotoStep({ work, finding }) {
  for (const id of ['photo-tools', 'photo-next']) $(id).hidden = !work.photo;
  for (const id of ['photo-intro', 'photo-private', 'try-example']) $(id).hidden = !!work.photo;
  $('photo-label').textContent = work.photo ? 'Choose a different photo' : 'Choose a photo';
  $('photo-label').classList.toggle('quiet', !!work.photo);
  if (document.activeElement !== $('title')) $('title').value = work.title;
  for (const side of SIDES) $(`crop-${side}`).value = Math.round(100 * work.crop[side]);
  for (const [id, on] of [['piece', work.kept === 'piece'], ['whole', work.kept === 'whole'], ['ring', work.kept === 'ring']]) $(`take-${id}`).ariaPressed = String(circling ? id === 'ring' : !finding && on);
  $('take-now').textContent = circling ? 'Draw a line around your art on the photo.' : finding ? 'Looking for the art.'
    : !work.map || !work.kept ? '' : work.sure ? 'The faded part is left out. If that looks wrong, pick another button.' : "I'm not sure about this photo. If the faded part looks wrong, pick another button.";
}

// A drawing made for this page, with its shapes already found.
export async function exampleWork() {
  const picture = await pictureFrom('example.svg'), tap = (x, y) => ({ x, y }), color = (...taps) => ({ taps, roll: null });
  const taps = {
    ...fresh(), example: true, title: 'Example', photo: shrink(picture, picture.naturalWidth, picture.naturalHeight), smooth: 1.5,
    colors: [color(tap(0.4, 0.38), tap(0.63, 0.44)), color(tap(0.8, 0.2)), color(tap(0.5, 0.6), tap(0.2, 0.56), tap(0.87, 0.58)), color(tap(0.25, 0.72), tap(0.7, 0.88)), color(tap(0.78, 0.71)), color(tap(0.2, 0.9))],
    outs: [tap(0.1, 0.1), tap(0.5, 0.08), tap(0.93, 0.4)],
  };
  return { ...taps, ...fromTaps(taps, cut(picture, taps.crop)) };
}
