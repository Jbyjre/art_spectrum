// Makes the sensor foot and its lid. Run: node tools/make-foot.js
//
// The foot is a small light-tight box. The Waveshare AS7341 board (30.5 by 23 mm)
// lies face down on two rails 8 mm above the art and looks straight down through
// a round opening. Everything is in millimeters, so it is easy to redraw in Fusion.

import { writeFileSync } from 'node:fs';
import init from '../site/vendor/manifold.js';
import { openEdges, stl, triangles } from '../site/js/files3d.js';

export const FOOT = {
  board: [30.5, 23, 1.6],
  play: 0.5,            // space around the board, each side
  wall: 3,
  end: 7.3,             // thicker wall at the sensor end, so the opening is centered under it
  floor: 1.6,
  rails: 8,             // from the art up to the board
  rail: 2,              // how far each rail reaches under the board
  parts: 1.8,           // room under the board for the small parts on it
  opening: 14,          // across, where it touches the art
  eye: 3.5,             // from the board's plain end to the middle of the sensor
  plug: 12,             // the last part of the board, where the plug hangs down
  cable: 10,            // room past the board for the wires to turn
  notch: [12, 10],      // cable notch: how wide, and how high it stays open
  height: 18,
  lid: 2,
  fit: 0.2,             // space around everything on the lid
  sled: 1.6,            // slope around the bottom edge, so it rides over bumps
  stop: [2.2, 2.5],     // posts behind the board: how wide, and how far past its underside
  small: 5,             // the opening in the insert, for finer detail
};

export function foot(K, f = FOOT) {
  const { Manifold, CrossSection } = K;
  const box = (x, y, z, w, d, h) => Manifold.cube([w, d, h]).translate([x, y, z]);
  const inside = [f.board[0] + 2 * f.play + f.cable, f.board[1] + 2 * f.play];
  const w = f.end + inside[0] + f.wall, d = inside[1] + 2 * f.wall, middle = d / 2;
  const eye = f.end + f.play + f.eye, free = f.board[1] - 2 * f.rail;
  const flat = (less = 0) => CrossSection.square([w - 6, d - 6], true).offset(3 - less, 'Round', 2, 48).translate([w / 2, middle]);
  const outline = (tall) => flat().extrude(tall);
  const plugAt = f.end + f.play + f.board[0] - f.plug;

  const sled = Manifold.hull([flat(f.sled).extrude(0.01), flat().extrude(f.height - f.sled).translate([0, 0, f.sled])]);
  const stopAt = f.end + f.board[0] + 2 * f.play;
  const body = sled
    .subtract(box(f.end, f.wall, f.rails, ...inside, f.height))                                  // where the board drops in
    .subtract(box(f.end, middle - free / 2, f.rails - f.parts, f.board[0], free, f.height))      // small parts
    .subtract(box(plugAt, middle - free / 2, f.floor, w - f.wall - plugAt, free, f.height))      // plug and wires
    .subtract(box(w - f.wall - 1, middle - f.notch[0] / 2, f.floor, f.wall + 2, f.notch[0], f.height))
    .subtract(Manifold.cylinder(f.rails, f.opening / 2, f.opening / 2 + 1, 96).translate([eye, middle, -0.5]))
    .add(Manifold.union([f.wall, f.wall + inside[1] - f.stop[0]].map((y) => box(stopAt, y, f.rails - 0.5, 3, f.stop[0], f.stop[1] + 0.5))));

  // A sleeve that drops into the opening from above and leaves a smaller one. It
  // hangs from a thin ledge, cut straight where the end wall is.
  const ledge = f.rails - f.parts, rim = (z) => f.opening / 2 + (z + 0.5) / f.rails - 0.12, tube = Manifold.cylinder(ledge, rim(0), rim(ledge), 96).translate([0, 0, 0.1]);
  const insert = tube.add(Manifold.cylinder(0.6, 9.2, 9.2, 96).translate([0, 0, ledge]).intersect(box(f.end + 0.3 - eye, -20, 0, 40, 40, 20)))
    .subtract(Manifold.cylinder(ledge + 1, rim(0) - 1.1, rim(ledge) - 0.9, 96).translate([0, 0, 1.1]))
    .subtract(Manifold.cylinder(3, f.small / 2, f.small / 2 + 1.2, 64).translate([0, 0, -0.9])).translate([0, 0, -0.1]);

  // The lid prints upside down, flat side on the bed.
  const gap = f.fit, lipW = inside[0] - 2 * gap, lipD = inside[1] - 2 * gap, x0 = f.end + gap, y0 = f.wall + gap;
  const lip = box(x0, y0, f.lid - 0.01, lipW, lipD, 2.5).subtract(box(x0 + 1.6, y0 + 1.6, 0, lipW - 3.2, lipD - 3.2, 9));
  const tongue = box(w - f.wall - 0.5, middle - f.notch[0] / 2 + gap, f.lid - 0.01, f.wall + 0.5, f.notch[0] - 2 * gap, f.height - f.notch[1]);
  const reach = f.height - (f.rails + f.board[2]) - 0.3;       // two fingers that keep the board down
  const fingers = [y0, y0 + lipD - 3].map((y) => box(x0, y, f.lid - 0.01, 3, 3, reach));
  const lid = Manifold.union([outline(f.lid), lip, tongue, ...fingers]).mirror([0, 1, 0]);
  return { body, lid, insert, size: [w, d, f.height], eye, middle };
}

if (process.argv[1]?.endsWith('make-foot.js')) {
  const K = await init();
  K.setup();
  const made = foot(K);
  for (const [name, solid] of [['sensor-foot', made.body], ['sensor-foot-lid', made.lid], ['sensor-foot-insert', made.insert]]) {
    const mesh = triangles(solid);
    if (openEdges(mesh) || solid.decompose().length !== 1) throw new Error(`${name} is not one closed shape`);
    writeFileSync(new URL(`../site/parts/${name}.stl`, import.meta.url), stl(mesh));
    console.log(name, mesh.faces.length, 'triangles', (solid.volume() / 1000).toFixed(1), 'cm3');
  }
  console.log('outside', made.size, 'opening centered at', made.eye, made.middle, 'stops at', FOOT.end + FOOT.board[0] + 2 * FOOT.play);
}
