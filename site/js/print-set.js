// Everything that goes in the download: plates, separate STLs, a parts list and
// the saved project.

import { stl, threeMF, triangles, zip } from './files3d.js';
import { footprint, PRINTERS } from './plates.js';
import { settingsFor } from './slicers.js';

// A name every computer accepts for a file or folder.
export function fileName(words, other = 'sculpture') {
  const name = [...words.replace(/[\\/:*?"<>|\p{Cc}]/gu, '')].slice(0, 60).join('').trim().replace(/^\.+|[. ]+$/g, '');
  return !name ? other : /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name) ? `${name}_` : name;
}

// Parts with their filament. `rolls` has one for each color, `baseRoll` is for the rest.
export function partsToPrint(made, rolls, baseRoll, { printed = true, spares = 2 } = {}) {
  const items = made.parts.map((p) => ({ name: nameOf(p), roll: p.color < 0 ? baseRoll : rolls[p.color], solid: p.solid, late: p.side === 'back' }));
  for (let i = 0; printed && made.pins.count && i < made.pins.count + spares; i++) items.push({ name: 'pin', roll: baseRoll, solid: made.pins.solid });
  return items;
}

export const nameOf = ({ id }) => (/^\d/.test(id) ? `part ${id}` : id);

// "parts 1F, 1B, 2F" or "plate, base, 20 pins"
export function tally(items) {
  const count = new Map(), order = (n) => (n.startsWith('part ') ? parseInt(n.slice(5), 10) : 1000);
  items.forEach((i) => count.set(i.name, (count.get(i.name) || 0) + 1));
  const names = [...count.keys()].sort((a, b) => order(a) - order(b)), numbered = names.filter((n) => order(n) < 1000).map((n) => n.slice(5));
  const rest = names.filter((n) => order(n) === 1000).map((n) => (count.get(n) > 1 ? `${count.get(n)} ${n}s` : n));
  return [numbered.length ? `part${numbered.length > 1 ? 's' : ''} ${numbered.join(', ')}` : null, ...rest].filter(Boolean).join(', ');
}

// How big a part is. `flat` adds what the plates are planned with, which takes a moment: its footprint
// from above, and how much there is to print.
export function facts(solid, flat = false) {
  const box = solid.boundingBox(), all = { box, volume: solid.volume(), area: solid.surfaceArea() };
  if (!flat) return all;
  const mesh = solid.getMesh(), { vertProperties: v, triVerts: t, numProp: n } = mesh;
  let walls = 0, flats = 0, loops = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * n, t[i + 1] * n, t[i + 2] * n], ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    walls += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz) / 2;
    flats += Math.abs(ux * wy - uy * wx) / 2;
  }
  // Outlines on a slice every 2 mm, times the 2 mm.
  const tall = box.max[2] - box.min[2], slices = Math.max(1, Math.round(tall / 2));
  for (let k = 0; k < slices; k++) { const slice = solid.slice(box.min[2] + ((k + 0.5) / slices) * tall); loops += (slice.numContour() / slices) * tall; slice.delete(); }
  return { ...all, walls, flats, loops, foot: footprint(box, v, n, t) };
}

export async function printSet({ title, plates, extras = [], settings = '', now = () => {} }) {
  const folder = fileName(title), files = [], meshes = new Map(), separate = new Map();      // pins can be on two plates, but need only one STL
  const meshOf = (solid) => meshes.get(solid) || meshes.set(solid, triangles(solid)).get(solid);
  for (const [i, plate] of plates.entries()) {
    now(`Making plate ${i + 1} of ${plates.length}`);
    const name = plate.file.replace('.3mf', ''), items = plate.items.map((i) => ({ ...i, mesh: meshOf(i.solid) }));
    files.push([`${folder}/${plate.file}`, await threeMF(name, items, settingsFor({ ...plate, items }, name, settings))]);
    for (const { name: part, rollName, solid } of plate.items) separate.set(`${folder}/separate parts/${fileName(rollName, 'roll')}/${part}.stl`, solid);
  }
  for (const [name, solid] of separate) files.push([name, stl(meshOf(solid))]);
  for (const [name, content] of extras) files.push([`${folder}/${name}`, content]);
  return zip(files);
}

export function namePlates(plates, fullName) {
  const two = new Set(plates.map((p) => p.printer)).size > 1, count = {};
  return plates.map((p) => {
    const colors = [...new Set(p.items.map((i) => i.roll))].map(fullName), words = colors.length > 1 ? `${colors.length} colors` : colors[0];
    count[p.printer] = (count[p.printer] || 0) + 1;
    const title = `${two ? `${PRINTERS[p.printer].short} plate` : 'Plate'} ${count[p.printer]}`;
    return { ...p, title, file: `${title} - ${fileName(words, 'roll')}.3mf`, items: p.items.map((i) => ({ ...i, rollName: fullName(i.roll) })) };
  });
}
