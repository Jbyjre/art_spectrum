// Builds print files away from the page, so the page never freezes.

import init from '../vendor/manifold.js';
import { build } from './designs.js';
import { stl, threeMF, triangles, zip } from './files3d.js';
import { Shapes } from './shapes.js';

export async function makeFile(K, { plate, bed }, say = () => {}) {
  const shapes = new Shapes(K);
  const patterns = new Set(plate.tiles.map((t) => t.shares.join())).size;
  say(`Drawing ${patterns} patterns`);
  const { parts, size } = build(shapes, plate);
  say('Checking the shapes');
  const meshes = parts.filter((p) => !p.solid.isEmpty()).map((p) => ({ ...p, solid: null, mesh: triangles(p.solid) }));
  say('Writing the file');
  if (plate.single) {
    const whole = shapes.union(parts.map((p) => p.solid));
    return { name: `${plate.file}.stl`, bytes: stl(triangles(whole)) };
  }
  if (plate.asStl) {
    const files = meshes.map((m) => [`${plate.file}, filament ${m.slot}, ${m.name}.stl`.replace(/[\\/:*?"<>|]/g, ''), stl(m.mesh)]);
    return { name: `${plate.file}-stl.zip`, bytes: await zip(files) };
  }
  const at = [(bed[0] - size[0]) / 2, 4];       // near the front, so the color tower fits behind
  return { name: `${plate.file}.3mf`, bytes: await threeMF({ title: plate.file, parts: meshes, at }) };
}

if (typeof WorkerGlobalScope !== 'undefined') {
  self.onmessage = async ({ data }) => {
    try {
      const K = await init(data.wasm ? { wasmBinary: data.wasm } : {});
      K.setup();
      const file = await makeFile(K, data, (say) => self.postMessage({ say }));
      self.postMessage({ file }, [file.bytes.buffer]);
    } catch (problem) {
      self.postMessage({ problem: problem.message || String(problem) });
    }
  };
}
