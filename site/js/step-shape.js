// Step 4: turn the color map into a sculpture and adjust it.

import { $ } from './page.js';
import { START } from './sculpture.js';

// Each slider with what it says beside it.
const mm = (v) => `${v} mm`, percent = (v) => `${Math.round(100 * v)}%`;
const SLIDERS = { size: mm, puff: percent, soft: percent, laceSize: percent, laceDepth: (v) => (v ? mm(v) : 'none'), step: (v) => (v ? mm(v) : 'none'), rise: percent, fit: mm };
export const FULL = { puffy: 170, hills: 150 }, SMALL = 100;

export function setUpShape(app) {
  const { view } = app;
  for (const radio of document.querySelectorAll('[name=shape]')) {
    radio.onchange = () => {
      const { set } = app.work;
      if (Object.values(FULL).includes(set.size)) set.size = FULL[radio.value];
      set.shape = radio.value;
      app.changed();
    };
  }
  for (const key of Object.keys(SLIDERS)) $(`set-${key}`).oninput = (e) => { app.work.set[key] = +e.target.value; app.changed(); };
  $('set-backs').onchange = (e) => { app.work.set.backs = e.target.checked; app.changed(); };
  $('set-title').oninput = (e) => { app.work.set.title = e.target.value; app.changed(); };
  // Fronts only and in one color, so all of it goes on one plate.
  $('size-small').onclick = () => { Object.assign(app.work.set, { size: SMALL, backs: false }); app.work.oneColor = true; app.changed(); };
  $('size-full').onclick = () => { Object.assign(app.work.set, { size: FULL[app.work.set.shape], backs: true }); app.work.oneColor = false; app.changed(); };
  $('start-values').onclick = () => { const { shape, title } = app.work.set; app.work.set = { ...START, shape, title, size: FULL[shape] }; app.changed(); };
  $('to-print').onclick = () => app.go('print');

  $('pull').oninput = (e) => view.pull(+e.target.value);
  $('look-front').onclick = () => view.look(0, 0.08);
  $('look-side').onclick = () => view.look(0.9, 0.25);
  $('look-back').onclick = () => view.look(Math.PI, 0.08);
  $('look-top').onclick = () => view.look(0, 1.45);
}

export function drawShapeStep({ work: { set } }) {
  document.querySelector(`[name=shape][value=${set.shape}]`).checked = true;
  for (const [key, words] of Object.entries(SLIDERS)) {
    $(`set-${key}`).value = set[key];
    $(`out-${key}`).textContent = words(set[key]);
  }
  $('set-backs').checked = set.backs;
  if (document.activeElement !== $('set-title')) $('set-title').value = set.title;
  $('only-puffy').hidden = set.shape !== 'puffy';
  $('only-hills').hidden = set.shape !== 'hills';
}
