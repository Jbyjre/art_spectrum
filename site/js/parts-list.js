// The page that comes with the print files: every plate, every part and the order.

import { clock, frontFirst, PRINTERS } from './plates.js';
import { nameOf, tally } from './print-set.js';
import { fullName } from './spools.js';

const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const box = (hex) => `<i style="background:${hex}"></i>`;

export function steps({ shape, backs, pins: { count, slim = 0, long } }) {
  // Slim shapes have no room for a printed pin, so theirs are bits of filament.
  const bits = slim ? `${slim} ${slim > 1 ? 'pieces' : 'piece'} of 1.75 mm filament, each ${long.toFixed(0)} mm long` : '', pins = count && bits ? `the ${count} printed pins into the wide holes and ${bits}, into the narrow ones` : count ? `${count} pins` : bits, both = !!count && !!bits;
  if (shape === 'hills') {
    return [both ? `Lay the tray flat with its numbers up. Push ${pins}.` : `Lay the tray flat with its numbers up. Push ${pins} into its holes.`,
      'Turn each part over and find its number. Set it on the matching number in the tray, starting at the back.', 'If a part is loose, add a drop of glue to its pins.'];
  }
  return [both ? `Push ${pins}.${backs ? ' Let them stick out the same on both sides of the plate.' : ''}` : `Push ${pins} through the holes in the plate${backs ? ', so they stick out the same on both sides' : ''}.`,
    `Turn each part over and find its number. Press the ${backs ? 'F parts onto the front' : 'parts onto the front'} of the plate, each on its matching number.`,
    ...(backs ? ['Turn the plate around and press the B parts onto the back.'] : []), 'If a part is loose, add a drop of glue to its pins.', "Slide the plate's foot into the slot in the base."];
}

const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]);

// What to do at the printers, in order. `plates` come from planFor and namePlates.
export function startOrder(plates, fullName) {
  const ends = (p) => p.start + p.minutes, big = (key) => plates.reduce((a, b) => (key(b) > key(a) ? b : a)), two = new Set(plates.map((p) => p.printer)).size > 1;
  const loads = (p) => (PRINTERS[p.printer].tools > 1 ? p.heads.flatMap((roll, k) => (roll ? [`${fullName(roll)} in toolhead ${k + 1}`] : [])) : [fullName(p.roll)]), put = (p, words) => `put ${PRINTERS[p.printer].tools > 1 ? '' : 'in '}${list(words)}`;
  const night = plates.length > 1 && !two && big((p) => p.minutes) === plates[0] && plates[0].minutes > 180 ? " It takes the longest, so it's a good one for the night." : '';
  const first = (p) => { const words = put(p, loads(p)); return two ? `On the ${PRINTERS[p.printer].short}, ${words}. Open ${p.title} and start it.` : `${words[0].toUpperCase()}${words.slice(1)}. Open ${p.title} and start it.${night}`; };
  const front = frontFirst(plates) ? " The whole front is on it, so you can put that together while the back prints." : '';
  const next = (p) => {
    const mine = plates.filter((o) => o.printer === p.printer), before = mine[mine.indexOf(p) - 1], had = loads(before), fresh = loads(p).filter((words) => !had.includes(words));
    return `After about ${clock(ends(before))}, ${before.title} is done.${front} Take its parts off${fresh.length ? `, ${put(p, fresh)}` : ''} and start ${p.title}.`;
  };
  return [...plates.filter((p) => !p.start).map(first), ...plates.filter((p) => p.start).sort((a, b) => a.start - b.start).map(next),
    `Everything is printed after about ${clock(Math.max(...plates.map(ends)))}. If a plate goes wrong, print it again. The longest one takes about ${clock(big((p) => p.minutes).minutes)}.`];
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

// From the file to a running printer, with the names of the buttons.
export const opening = (printer) => ((PRINTERS[printer].uses || [printer]).includes('u1') ? 'In Snapmaker Orca, click File, Open Project and pick the file of the plate. Click Slice plate, then Print, then Upload and Print. Check that each color has its own toolhead there, and click Send.' : '');

// Small tall parts can tip over while they print, so the files give them a brim. PrusaSlicer warns
// about the plate and the pins too, which lie flat.
export function tipping(printer) {
  const uses = PRINTERS[printer].uses || [printer], mk4 = " PrusaSlicer may still warn about low bed adhesion. For the pins and the plate that holds them that's fine, because they lie flat. If it names another part, give that one an 8 mm brim.";
  if (printer === 'other') return 'If your slicer warns about low bed adhesion, turn on a 4 mm brim for that part, or 8 mm if it still warns. A brim is a thin flat rim that keeps a part from tipping over. It peels off by hand.';
  return `Small parts print with a brim, a thin flat rim that keeps them from tipping over. Peel it off by hand.${uses.includes('mk4') ? mk4 : ''}`;
}

// Which settings are in the files, and what to do when one part comes loose halfway.
const inside = (printer) => (printer === 'other' ? 'These files have no print settings in them, so use your own for 0.2 mm layers.' : `The files have the settings in them, for the ${list((PRINTERS[printer].uses || [printer]).map((id) => PRINTERS[id].name))} with a 0.4 mm nozzle and PLA.`);
const STOP = { u1: "On the U1, that's Exclude Objects while it prints.", mk4: "On the MK4, that's Tune, then Cancel Object." };
const loose = (printer) => { const ways = (PRINTERS[printer].uses || [printer]).map((id) => STOP[id]).filter(Boolean); return ways.length ? `\n<p>If one part comes loose, you can stop that part and let the rest go on. ${ways.join(' ')} Print the part again later from the folder with separate parts.</p>` : ''; };

export function partsList({ title, made, plates, names, rolls, baseRoll, printer, picture, set, guessed }) {
  const hexOf = (p) => (p.color < 0 ? baseRoll : rolls[p.color]).hex;
  const parts = made.parts.map((p) => ({ ...p, outline: p.color >= 0 && p.side !== 'back' ? p.solid.slice(1).simplify(0.2).toPolygons() : null }));
  const rows = plates.map((plate) => `<tr><td>${safe(plate.title)}</td><td>${plate.rolls.map((roll) => `${box(roll.hex)} ${safe(fullName(roll))}${plate.heads.length > 1 ? `, toolhead ${plate.heads.indexOf(roll) + 1}` : ''}`).join('<br>')}</td><td>${tally(plate.items)}</td><td>${clock(plate.minutes)}</td><td>${Math.round(plate.grams)} g</td></tr>`);
  const what = parts.map((p) => {
    const size = p.solid.boundingBox(), dims = size.max.map((v, k) => (v - size.min[k]).toFixed(0)).join(' × ');
    return `<tr><td>${nameOf(p)}</td><td>${p.color < 0 ? '' : `${safe(names[p.color])}${p.side ? `, ${p.side}` : ''}`}</td><td>${box(hexOf(p))} ${safe(fullName(p.color < 0 ? baseRoll : rolls[p.color]))}</td><td>${dims} mm</td></tr>`;
  });
  const order = steps({ shape: set.shape, backs: set.backs, pins: made.pins });
  const slot = made.slot ? `<p>To make your own base, cut a slot ${made.slot.wide.toFixed(1)} mm wide, ${made.slot.thick.toFixed(1)} mm thick and at least ${made.slot.deep.toFixed(1)} mm deep.</p>` : '';
  const doubt = guessed.length ? `<p>These colors come from the photo, not from the sensor: ${safe(guessed.join(', '))}.</p>` : '<p>Every color was read with the sensor.</p>';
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
<h2>Print it</h2>
<p>${inside(printer)} Nothing needs supports.</p>
<ol>${startOrder(plates, fullName).map((o) => `<li>${safe(o)}</li>`).join('')}</ol>
<table><tr><th>Plate</th><th>Filament</th><th>Parts</th><th>About</th><th>Uses</th></tr>${rows.join('')}</table>
<p>Times and weights are rough. Your slicer has the real ones.</p>${opening(printer) && `\n<p>${opening(printer)}</p>`}${loose(printer)}${tipping(printer) && `\n<p>${tipping(printer)}</p>`}
<h2>Put it together</h2>
<ol>${order.map((o) => `<li>${o}</li>`).join('')}</ol>${slot}
<h2>Every part</h2>
<table><tr><th>Part</th><th>Color</th><th>Filament</th><th>Size</th></tr>${what.join('')}</table>
${doubt}
</html>
`;
}
