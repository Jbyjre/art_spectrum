// Step 1: open a photo and crop it.

import { $, say } from './page.js';
import { openPhoto, pictureFrom, shrink } from './photo.js';
import { fresh } from './store.js';

const SIDES = ['left', 'top', 'right', 'bottom'];

export function setUpPhoto(app) {
  const open = async (file) => {
    if (!file) return;
    if (app.work.colors.some((c) => c.touches.length) && !confirm('This starts a new piece. Save the project first if you want to keep the readings. Go on?')) return;
    say($('photo-note'), 'Opening the photo');
    try {
      const photo = await openPhoto(file);
      await app.start({ ...fresh(), photo, title: '', printer: app.work.printer, baseRoll: app.work.baseRoll, paper: app.work.paper });
      say($('photo-note'), '');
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
      await app.start(await exampleWork());
      app.go('colors');
    } catch (problem) {
      app.explain($('photo-note'), problem);
    }
  };
  $('title').oninput = (e) => { app.work.title = e.target.value; app.changed(); };
  $('whole').onclick = () => { app.work.crop = { left: 0, top: 0, right: 1, bottom: 1 }; app.changed(); };
  for (const side of SIDES) {
    $(`crop-${side}`).oninput = (e) => {
      const crop = { ...app.work.crop, [side]: e.target.value / 100 };
      if (crop.right - crop.left < 0.08 || crop.bottom - crop.top < 0.08) return;
      app.work.crop = crop;
      app.changed();
    };
  }
  $('to-colors').onclick = () => app.go('colors');
}

export function drawPhotoStep({ work }) {
  $('photo-tools').hidden = !work.photo;
  $('photo-label').textContent = work.photo ? 'Choose a different photo' : 'Choose a photo';
  $('photo-label').classList.toggle('quiet', !!work.photo);
  if (document.activeElement !== $('title')) $('title').value = work.title;
  for (const side of SIDES) $(`crop-${side}`).value = Math.round(100 * work.crop[side]);
}

// A drawing made for this page, with its colors already tapped.
export async function exampleWork() {
  const picture = await pictureFrom('example.svg'), tap = (x, y) => ({ x, y }), color = (...taps) => ({ taps, roll: null, touches: [] });
  return {
    ...fresh(), example: true, title: 'Example', photo: shrink(picture, picture.naturalWidth, picture.naturalHeight), smooth: 1.5,
    colors: [color(tap(0.4, 0.38), tap(0.63, 0.44)), color(tap(0.8, 0.2)), color(tap(0.5, 0.6), tap(0.2, 0.56), tap(0.87, 0.58)), color(tap(0.25, 0.72), tap(0.7, 0.88)), color(tap(0.78, 0.71)), color(tap(0.2, 0.9))],
    outs: [tap(0.1, 0.1), tap(0.5, 0.08), tap(0.93, 0.4)],
  };
}
