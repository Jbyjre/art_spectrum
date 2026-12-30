// Solid shapes, made with the Manifold library. `K` is that library, loaded.

import { LETTERS } from './letters.js';

const ROUND = 48;

export const solidFrom = (K, { position, triangle }) => new K.Manifold(new K.Mesh({ numProp: 3, vertProperties: position, triVerts: triangle })).simplify(0.008);

export const box = (K, w, d, h, x = 0, y = 0, z = 0) => K.Manifold.cube([w, d, h]).translate([x - w / 2, y - d / 2, z]);
export const post = (K, x, y, z, h, r) => K.Manifold.cylinder(h, r, r, ROUND).translate([x, y, z]);

export const oval = (K, w, d) => K.CrossSection.circle(1, 180).scale([w / 2, d / 2]);

// A word centered on 0, 0 with capitals `tall` mm high.
export function word(K, text, tall) {
  const contours = [];
  let at = 0;
  for (const c of text) {
    const [advance, shapes] = LETTERS[c] || LETTERS[c.toUpperCase()] || [30, []];
    for (const flat of shapes) {
      const contour = [];
      for (let i = 0; i < flat.length; i += 2) contour.push([((at + flat[i]) * tall) / 100, (flat[i + 1] * tall) / 100]);
      contours.push(contour);
    }
    at += advance;
  }
  const wide = (at * tall) / 100;
  return { wide, section: contours.length ? new K.CrossSection(contours, 'NonZero').translate([-wide / 2, -tall / 2]) : null };
}

// Sink words into a flat underside, mirrored so they read right from below.
export function stampBelow(solid, sections, deep = 0.6) {
  return sections.reduce((s, { section, x, y }) => s.subtract(section.mirror([1, 0]).translate([x, y]).extrude(deep + 1).translate([0, 0, -1])), solid);
}

// A pin with one flat side to print on, lying along x.
export function pin(K, { diameter, long }) {
  const r = diameter / 2, flat = 0.82 * r;
  return K.Manifold.cylinder(long - 0.8, r, r, ROUND).add(K.Manifold.cylinder(0.4, r - 0.4, r, ROUND).translate([0, 0, -0.4]))
    .add(K.Manifold.cylinder(0.4, r, r - 0.4, ROUND).translate([0, 0, long - 0.8]))
    .rotate([0, 90, 0]).translate([-long / 2 + 0.4, 0, flat]).trimByPlane([0, 0, 1], 0);
}
