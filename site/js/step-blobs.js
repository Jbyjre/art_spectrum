// Step 2: the shapes the page found, and changing them right on the photo.

import { $, make, say, swatch } from './page.js';
import { nameColor } from './names.js';
import { at, brushed, joined, NONE, pack, placed, ROOM, split, tidy } from './shapemap.js';
import { freshColor } from './store.js';

const TOOLS = { pick: 'Pick', add: 'Add', draw: 'Draw', erase: 'Erase', split: 'Split', join: 'Join' };
let tool = 'pick', chosen = null, wide = 0.02;

export const forget = () => { tool = 'pick'; chosen = null; };
// What the photo has to know to draw the shapes and the stroke being made.
export const blobStage = () => ({ tool, chosen, wide });

// Saves an edited map. Shapes with nothing left go, and new ones come at the end.
function keep(app, map, colors = app.work.colors) {
  const { map: neat, order } = tidy(map);
  app.work.map = pack(neat);
  app.work.colors = order.map((i) => colors[i] || { ...freshColor(), mine: true });
  app.work.found = 'by hand';
  chosen = order.includes(chosen) ? order.indexOf(chosen) : null;
  app.changed();
}

const full = (app) => { if (app.work.colors.length < ROOM) return false; say($('blobs-note'), `That's ${ROOM} shapes, the most there can be. Join two first.`, true); return true; };

export function setUpBlobs(app) {
  $('find-again').onclick = () => { forget(); app.findBlobs(true); };
  $('clear-colors').onclick = () => {
    const { width, height } = app.derived.map;
    forget();
    tool = 'add';
    keep(app, { width, height, labels: new Uint8Array(width * height).fill(NONE) });
  };
  $('most').oninput = (e) => { $('out-most').textContent = e.target.value; };
  $('most').onchange = (e) => { app.work.set.blobs = +e.target.value; forget(); app.findBlobs(true); };
  $('brush').oninput = (e) => { wide = +e.target.value; app.drawStage(); };
  $('shape-name').oninput = (e) => {
    const c = app.work.colors[chosen];
    if (!c) return;
    c.name = e.target.value.trim().slice(0, 30) || undefined;
    app.changed('name');
  };
  $('leave-out').onclick = () => { const { map } = app.derived; if (chosen !== null) keep(app, joined(map, chosen, NONE)); };
  // Closing the tools puts them away, so the next click only picks a shape.
  $('fix').ontoggle = () => { if (!$('fix').open && tool !== 'pick') { tool = 'pick'; app.draw(); } };
  $('to-rub').onclick = () => app.go('rub');
}

// The shape at a spot. Thin shapes print wider than they are in the photo, so the
// printed outline counts too.
function shapeUnder(app, p) {
  const v = at(app.derived.map, p);
  if (v !== NONE) return v;
  const inside = (ring) => ring.reduce((odd, [x, y], i) => { const [a, b] = ring[(i + 1) % ring.length]; return (y > p.y) !== (b > p.y) && p.x < ((a - x) * (p.y - y)) / (b - y) + x ? !odd : odd; }, false);
  return app.fitting?.areas.find((area) => area.outline.reduce((odd, ring) => odd !== inside(ring), false))?.color ?? NONE;
}

// Someone tapped the photo or drew a line on it. Places go from 0 to 1 across the crop.
export async function edited(app, line) {
  const { map, picture } = app.derived, fresh = app.work.colors.length, tap = line.length < 3 && Math.hypot(line.at(-1).x - line[0].x, line.at(-1).y - line[0].y) < 0.012;
  if (!map || app.finding) return;
  say($('blobs-note'), '');
  const under = shapeUnder(app, line[0]);
  if (tool === 'pick' || (tool === 'join' && chosen === null)) {
    chosen = under === NONE || (tool === 'pick' && under === chosen) ? null : under;
    app.draw();
  } else if (tool === 'join') {
    if (under === NONE || under === chosen) return;
    const into = chosen;
    keep(app, joined(map, under, into));
  } else if (tool === 'add') {
    if (full(app)) return;
    let next = tap ? null : brushed(map, line, wide, fresh);
    if (tap) {
      const { width, height, data } = picture, { runs } = await app.look('grow', { picture: { width, height, data }, at: line[0] });
      if (app.derived.map !== map) return;
      next = placed(map, runs, fresh);
    }
    chosen = fresh;
    keep(app, next);
  } else if (tool === 'draw') {
    if (chosen === null && under === NONE && full(app)) return;
    if (chosen === null) chosen = under === NONE ? fresh : under;
    keep(app, brushed(map, line, wide, chosen));
  } else if (tool === 'erase') keep(app, brushed(map, line, wide, NONE));
  else if (tool === 'split') {
    if (full(app)) return;
    const count = new Map();
    line.forEach((p, i) => { const q = line[Math.max(0, i - 1)]; for (const t of [0, 0.25, 0.5, 0.75]) { const v = at(map, { x: q.x + (p.x - q.x) * t, y: q.y + (p.y - q.y) * t }); if (v !== NONE) count.set(v, (count.get(v) || 0) + 1); } });
    const [most] = [...count].sort((a, b) => b[1] - a[1])[0] || [], cut = most === undefined ? null : split(map, most, line, fresh);
    if (!cut) { say($('blobs-note'), "That line doesn't cut a shape in two. Start and end it outside the shape.", true); return; }
    chosen = fresh;
    keep(app, cut);
  }
}

export function drawBlobsStep(app) {
  const { work, derived, fitting: made, finding, draw } = app, names = derived.colors.map((c) => c.name);
  if (chosen !== null && chosen >= work.colors.length) chosen = null;
  $('edit-tools').replaceChildren(...Object.entries(TOOLS).map(([id, words]) => make('button', { type: 'button', className: 'chip', id: `tool-${id}`, ariaPressed: String(tool === id), textContent: words, onclick: () => { tool = id; draw(); } })));
  $('chips').replaceChildren(...derived.colors.map((c, i) => make('button', {
    type: 'button', className: 'chip', ariaPressed: String(chosen === i),
    onclick: () => { if (tool === 'join' && chosen !== null && chosen !== i) keep(app, joined(derived.map, i, chosen)); else { chosen = chosen === i ? null : i; draw(); } },
  }, swatch(c.hex), c.name)));

  const count = work.colors.length, name = names[chosen];
  $('blob-count').textContent = finding ? 'Looking for the shapes in your photo.' : count ? `${count} ${count === 1 ? 'shape' : 'shapes'} found.` : 'No shapes yet.';
  $('if-right').hidden = !count;
  $('if-right').textContent = count === 1 ? 'If it looks like your art, press Next. To get more shapes, open Fix the shapes.' : 'If they look like your art, press Next. Click a shape to rename it or leave it out.';
  $('fix-words').textContent = `Fix the shapes${!finding && work.lost.length ? ` (${work.lost.length} ${work.lost.length === 1 ? 'color' : 'colors'} left out)` : ''}`;
  if (!count && !finding && work.map) $('fix').open = true;
  $('holding').textContent = {
    pick: count ? 'Pick a tool, then use it on the photo.' : 'Press Add, then click each color you want.',
    add: 'Click a color that is missing, and it gets its own shape. Or draw the shape.',
    draw: name ? `Draw on the photo where ${name} should be.` : 'Draw over a shape to make it bigger, or beside them all to start a new one.',
    erase: "Draw over anything that isn't part of the art.",
    split: 'Draw a line across a shape to cut it in two.',
    join: name ? `Now click the shape that belongs with ${name}.` : 'Click two shapes that belong together.',
  }[tool];
  $('brush-row').hidden = !['add', 'draw', 'erase'].includes(tool);
  $('brush').value = wide;
  $('one-shape').hidden = !name;
  if (name && document.activeElement !== $('shape-name')) $('shape-name').value = name;

  // Every color that went into another shape, one tap away from coming back.
  $('lost').hidden = finding || !work.lost.length;
  $('lost-chips').replaceChildren(...work.lost.map((l, i) => make('button', {
    type: 'button', className: 'chip',
    onclick: () => {
      if (full(app)) return;
      const map = placed(derived.map, l.runs, work.colors.length);
      work.lost = work.lost.filter((_, j) => j !== i);
      chosen = work.colors.length;
      if (map) keep(app, map);
    },
  }, make('b', { textContent: '+' }), swatch(l.hex), l.back ? `${nameColor(l.hex)} background` : nameColor(l.hex))));
  $('most').value = work.set.blobs;
  $('out-most').textContent = work.set.blobs;
  $('clear-colors').hidden = !count;
  $('to-rub').disabled = !count;
}
