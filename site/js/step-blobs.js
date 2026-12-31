// Step 2: the blobs the page found, and tapping to change them.

import { $, make, say, swatch } from './page.js';
import { freshColor } from './store.js';

let holding = 'new';            // 'new', 'out' or the number of a color

export function setUpBlobs(app) {
  $('find-again').onclick = () => { holding = 'new'; app.findBlobs(true); };
  $('clear-colors').onclick = () => {
    app.work.colors = [];
    app.work.outs = [];
    app.work.found = 'by hand';
    holding = 'new';
    app.changed();
  };
  $('smooth').oninput = (e) => { app.work.smooth = +e.target.value; app.changed('smooth'); };
  $('most').oninput = (e) => { app.work.set.blobs = +e.target.value; app.changed('most'); };
  $('to-rub').onclick = () => app.go('rub');
}

export function tapped(app, at, known) {
  const { work } = app;
  say($('blobs-note'), '');
  work.found = 'by hand';
  if (known) {
    // Tapping a dot takes it away, and a color with no dots goes with it.
    work.outs = work.outs.filter((t) => t !== at);
    work.colors = work.colors.map((c) => ({ ...c, taps: c.taps.filter((t) => t !== at) })).filter((c) => c.taps.length);
    if (typeof holding === 'number' && holding >= work.colors.length) holding = 'new';
  } else if (holding === 'out') work.outs = [...work.outs, at];
  else if (holding === 'new') work.colors = [...work.colors, { ...freshColor(at), mine: true }];
  else work.colors = work.colors.map((c, i) => (i === holding ? { ...c, mine: true, taps: [...c.taps, at] } : c));
  app.changed();
}

export function drawBlobsStep({ work, derived, fitting: made, finding, draw }) {
  const chip = (value, ...inside) => make('button', { type: 'button', className: 'chip', ariaPressed: String(holding === value), onclick: () => { holding = value; draw(); } }, ...inside);
  $('chips').replaceChildren(
    chip('new', make('b', { textContent: '+' }), 'New blob'),
    ...derived.colors.map((c, i) => chip(i, swatch(c.hex), c.name)),
    chip('out', make('b', { textContent: '×' }), 'Not the art'),
  );
  const now = derived.colors[holding], count = made?.areas.length || 0;
  $('blob-count').textContent = finding ? 'Looking for the shapes in your photo.' : !work.colors.length ? 'No blobs yet.' : count ? `${count} ${count === 1 ? 'blob' : 'blobs'}.${count < 5 ? ' Five to eight look best.' : ''}${made.share < 0.2 ? ' Most of the photo is left out. If that is not just table or wall, tap what is missing, or crop closer to the art in step 1.' : ''}` : '';
  $('holding').textContent = holding === 'out' ? 'Tap the table, wall or paper around the art, and it is left out.'
    : now ? `Tap places the ${now.name} should cover but doesn't.`
      : work.colors.length ? 'If one is missing, tap it on the photo. Tap a dot to take it away.' : 'Tap each main color in the art once.';
  $('smooth').value = work.smooth;
  $('most').value = work.set.blobs;
  $('out-most').textContent = work.set.blobs;
  $('clear-colors').hidden = !work.colors.length && !work.outs.length;
  $('to-rub').disabled = !work.colors.length;
}
