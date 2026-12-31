// The page that comes with the print files: every plate, every part and the order.

import { clock, estimate, PRINTERS } from './plates.js';
import { nameOf, tally } from './print-set.js';
import { fullName } from './spools.js';

const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const box = (hex) => `<i style="background:${hex}"></i>`;

export function steps({ shape, backs, pins: { count, slim = 0, long } }) {
  // Small tall parts can tip over while they print, and slicers say so.
  const first = ['Print the plates in any order. Nothing needs supports.', 'If your slicer warns about low bed adhesion, turn on a 4 mm brim for that plate, or 8 mm if it still warns. A brim is a thin flat rim that keeps small parts from tipping over. It peels off by hand.'];
  // Slim shapes have no room for a printed pin, so theirs are bits of filament.
  const bits = slim ? `${slim} ${slim > 1 ? 'pieces' : 'piece'} of 1.75 mm filament, each ${long.toFixed(0)} mm long` : '', pins = count && bits ? `the ${count} printed pins into the wide holes and ${bits}, into the narrow ones` : count ? `${count} pins` : bits, both = !!count && !!bits;
  if (shape === 'hills') {
    return [...first, both ? `Lay the tray flat with its numbers up. Push ${pins}.` : `Lay the tray flat with its numbers up. Push ${pins} into its holes.`,
      'Turn each part over and find its number. Set it on the matching number in the tray, starting at the back.', 'If a part is loose, add a drop of glue to its pins.'];
  }
  return [...first, both ? `Push ${pins}.${backs ? ' Let them stick out the same on both sides of the plate.' : ''}` : `Push ${pins} through the holes in the plate${backs ? ', so they stick out the same on both sides' : ''}.`,
    `Turn each part over and find its number. Press the ${backs ? 'F parts onto the front' : 'parts onto the front'} of the plate, each on its matching number.`,
    ...(backs ? ['Turn the plate around and press the B parts onto the back.'] : []), 'If a part is loose, add a drop of glue to its pins.', "Slide the plate's foot into the slot in the base."];
}

// Outlines with their numbers, drawn from the parts themselves.
export function numberMap(parts, hexOf) {
  const shown = parts.filter((p) => p.outline), points = shown.flatMap((p) => p.outline.flat());
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), left = Math.min(...xs), top = Math.max(...ys), w = Math.max(...xs) - left, h = top - Math.min(...ys);
  const shapes = shown.map((p) => {
    const path = p.outline.map((ring) => 'M' + ring.map(([x, y]) => `${(x - left).toFixed(1)} ${(top - y).toFixed(1)}`).join('L') + 'Z').join('');
    return `<path d="${path}" fill="${hexOf(p)}" fill-rule="evenodd"/>`;
  });
  const words = shown.map((p) => `<text x="${(p.label.x - left).toFixed(1)}" y="${(top - p.label.y).toFixed(1)}">${parseInt(p.id, 10)}</text>`);
  return `<svg viewBox="-2 -2 ${(w + 4).toFixed(1)} ${(h + 4).toFixed(1)}" role="img" aria-label="Where each number goes, seen from the front">${shapes.join('')}${words.join('')}</svg>`;
}

export function partsList({ title, made, plates, names, rolls, baseRoll, printer, picture, set, guessed }) {
  const hexOf = (p) => (p.color < 0 ? baseRoll : rolls[p.color]).hex;
  const parts = made.parts.map((p) => ({ ...p, outline: p.color >= 0 && p.side !== 'back' ? p.solid.slice(1).simplify(0.2).toPolygons() : null }));
  const rows = plates.map((plate) => {
    const { minutes, grams } = estimate(plate.items.map((i) => ({ ...i, volume: i.solid.volume(), area: i.solid.surfaceArea() })), printer);
    return `<tr><td>${safe(plate.file)}</td><td>${box(plate.roll.hex)} ${safe(plate.rollName)}</td><td>${tally(plate.items)}</td><td>${clock(minutes)}</td><td>${Math.round(grams)} g</td></tr>`;
  });
  const what = parts.map((p) => {
    const size = p.solid.boundingBox(), dims = size.max.map((v, k) => (v - size.min[k]).toFixed(0)).join(' × ');
    return `<tr><td>${nameOf(p)}</td><td>${p.color < 0 ? '' : `${safe(names[p.color])}${p.side ? `, ${p.side}` : ''}`}</td><td>${box(hexOf(p))} ${safe(fullName(p.color < 0 ? baseRoll : rolls[p.color]))}</td><td>${dims} mm</td></tr>`;
  });
  const order = steps({ shape: set.shape, backs: set.backs, pins: made.pins });
  const slot = made.slot ? `<p>To make your own base, cut a slot ${made.slot.wide.toFixed(1)} mm wide, ${made.slot.thick.toFixed(1)} mm thick and at least ${made.slot.deep.toFixed(1)} mm deep.</p>` : '';
  const doubt = guessed.length ? `<p>The lace on these comes from the photo's colors, not from the sensor: ${safe(guessed.join(', '))}.</p>` : '<p>Every color was read with the sensor.</p>';
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${safe(title || 'Sculpture')}: parts list</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;color:#1d2529;max-width:60rem;margin:2rem auto;padding:0 1rem}
table{border-collapse:collapse;width:100%;margin:.5rem 0 1.5rem}th,td{text-align:left;padding:.35rem .7rem .35rem 0;border-bottom:1px solid #c9d0d3;vertical-align:top}
i{display:inline-block;width:.9em;height:.9em;border-radius:50%;border:1px solid #6b767b;vertical-align:-.1em}
.top{display:grid;grid-template-columns:1fr 1fr;gap:1.5rem;align-items:center}.top img,.top svg{width:100%;max-height:24rem;object-fit:contain}
path{stroke:#fff;stroke-width:.8}text{font:700 7px system-ui,sans-serif;text-anchor:middle;dominant-baseline:central;fill:#fff;stroke:#1d2529;stroke-width:1.6;paint-order:stroke}
@media(max-width:40rem){.top{grid-template-columns:1fr}}
</style>
<h1>${safe(title || 'Sculpture')}</h1>
<div class="top">${picture ? `<img src="${picture}" alt="The finished sculpture">` : ''}${numberMap(parts, hexOf)}</div>
<h2>Plates</h2>
<p>Laid out for the ${PRINTERS[printer].name}. Times and weights are rough. Your slicer has the real ones.</p>
<table><tr><th>File</th><th>Filament</th><th>Parts</th><th>About</th><th>Uses</th></tr>${rows.join('')}</table>
<h2>Put it together</h2>
<ol>${order.map((o) => `<li>${o}</li>`).join('')}</ol>${slot}
<h2>Every part</h2>
<table><tr><th>Part</th><th>Color</th><th>Filament</th><th>Size</th></tr>${what.join('')}</table>
${doubt}
</html>
`;
}
