// Everything that goes in the download: plates, separate STLs, a parts list and
// the saved project.

import { stl, threeMF, triangles, zip } from './files3d.js';
import { layPlates } from './plates.js';

// A name every computer accepts for a file or folder.
export function fileName(words, other = 'sculpture') {
  const name = [...words.replace(/[\\/:*?"<>|\p{Cc}]/gu, '')].slice(0, 60).join('').trim().replace(/^\.+|[. ]+$/g, '');
  return !name ? other : /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name) ? `${name}_` : name;
}

// Parts with their filament. `rolls` has one for each color, `baseRoll` is for the rest.
export function partsToPrint(made, rolls, baseRoll, { printed = true, spares = 2 } = {}) {
  const items = made.parts.map((p) => ({ name: nameOf(p), roll: p.color < 0 ? baseRoll : rolls[p.color], solid: p.solid }));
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

export function sortPlates(items, printer) {
  const withBoxes = items.map((item) => ({ ...item, box: item.solid.boundingBox() }));
  return layPlates(withBoxes, printer);
}

export async function printSet({ title, plates, extras = [], now = () => {} }) {
  const folder = fileName(title), files = [], meshes = new Map(), separate = new Map();      // pins can be on two plates, but need only one STL
  const meshOf = (solid) => meshes.get(solid) || meshes.set(solid, triangles(solid)).get(solid);
  for (const [i, plate] of plates.entries()) {
    now(`Making plate ${i + 1} of ${plates.length}`);
    files.push([`${folder}/${plate.file}`, await threeMF(plate.file.replace('.3mf', ''), plate.items.map((i) => ({ ...i, mesh: meshOf(i.solid) })))]);
    for (const { name, solid } of plate.items) separate.set(`${folder}/separate parts/${fileName(plate.rollName, 'roll')}/${name}.stl`, solid);
  }
  for (const [name, solid] of separate) files.push([name, stl(meshOf(solid))]);
  for (const [name, content] of extras) files.push([`${folder}/${name}`, content]);
  return zip(files);
}

export function namePlates(plates, fullName) {
  return plates.map((p, i) => {
    const rollName = fullName(p.roll);
    return { ...p, rollName, file: `Plate ${i + 1} - ${fileName(rollName, 'roll')}.3mf` };
  });
}
