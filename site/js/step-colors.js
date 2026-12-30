// Step 2: tap each main color.

import { $, make, say, swatch } from './page.js';
import { freshColor } from './store.js';
import { suggest } from './suggest.js';

let holding = 'new';            // 'new', 'out' or the number of a color

export function setUpColors(app) {
  $('find-colors').onclick = () => {
    if (app.work.colors.some((c) => c.touches.length) && !confirm('This clears the colors and their readings. Go on?')) return;
    const { left, top, right, bottom } = app.work.crop, whole = ({ x, y }) => ({ x: left + x * (right - left), y: top + y * (bottom - top) });
    const found = suggest(app.derived.picture);
    app.work.colors = found.colors.map((places) => ({ ...freshColor(null), taps: places.map(whole) }));
    app.work.outs = found.outs.map(whole);
    holding = 'new';
    app.changed();
    say($('colors-note'), `Found ${found.colors.length} colors. Fix what's off by tapping.`);
  };
  $('clear-colors').onclick = () => {
    if (app.work.colors.length > 1 && !confirm('Clear every tap and reading?')) return;
    app.work.colors = [];
    app.work.outs = [];
    holding = 'new';
    app.changed();
  };
  $('smooth').oninput = (e) => { app.work.smooth = +e.target.value; app.changed(); };
  $('to-filament').onclick = () => app.go('filament');
}

export function tapped(app, at, known) {
  const { work } = app;
  say($('colors-note'), '');
  if (known) {
    // Tapping a dot takes it away, and a color with no dots goes with it.
    work.outs = work.outs.filter((t) => t !== at);
    work.colors.forEach((c) => { c.taps = c.taps.filter((t) => t !== at); });
    work.colors = work.colors.filter((c) => c.taps.length);
    if (typeof holding === 'number' && holding >= work.colors.length) holding = 'new';
  } else if (holding === 'out') work.outs.push(at);
  else if (holding === 'new') work.colors.push(freshColor(at));
  else work.colors[holding].taps.push(at);
  app.changed();
}

export function drawColorsStep({ work, derived, draw }) {
  const chip = (value, ...inside) => make('button', { type: 'button', className: 'chip', ariaPressed: String(holding === value), onclick: () => { holding = value; draw(); } }, ...inside);
  $('chips').replaceChildren(
    chip('new', make('b', { textContent: '+' }), 'New color'),
    ...derived.colors.map((c, i) => chip(i, swatch(c.hex), c.name)),
    chip('out', make('b', { textContent: '×' }), 'Not the art'),
  );
  const now = derived.colors[holding];
  $('holding').textContent = holding === 'out' ? 'Tap the table, wall or paper around the art. It turns pale and is left out.'
    : now ? `Tap places the ${now.name} should cover but doesn't.`
      : work.colors.length ? 'Tap a color that is still missing. Tap a dot to take it away.' : 'Tap each main color in the art once.';
  $('smooth').value = work.smooth;
  $('clear-colors').hidden = !work.colors.length && !work.outs.length;
  $('to-filament').disabled = !work.colors.length;
}
