// Turns patterns and words into solid shapes. `K` is the Manifold library.

import { STEPS } from './bands.js';
import { LETTERS } from './letters.js';
import { bandDistance, lineStrength, outlines } from './pattern.js';

const THIN = 0.8;       // mm, two passes of a 0.4 nozzle
const SPECK = 1.0;      // square mm, smaller islands are left out
const FINE = 0.035;     // mm, outlines may be simplified by this much
const GRID = 321;
const PAST = 1.04;      // draw 4 percent past the tile's edge, then trim

export class Shapes {
  constructor(K) {
    this.K = K;
    this.known = new Map();
  }

  square(w, h = w) { return this.K.CrossSection.square([w, h], true); }
  box(w, d, h, x = 0, y = 0, z = 0) { return this.K.Manifold.cube([w, d, h]).translate([x, y, z]); }
  union(solids) {
    const real = solids.filter((s) => !s.isEmpty());
    return real.length ? this.K.Manifold.union(real) : this.K.Manifold.cube([0, 0, 0]);
  }

  // Take away anything narrower than `thin`, keep the rest as it was.
  opened(section, thin = THIN) {
    const r = thin / 2 - 0.005;
    return section.offset(-r, 'Round', 2, 16).offset(r, 'Round', 2, 16);
  }

  withoutSpecks(section, smallest = SPECK) {
    const keep = section.decompose().filter((p) => p.area() >= smallest);
    return keep.length ? this.K.CrossSection.union(keep) : new this.K.CrossSection([]);
  }

  // The three nested outlines of one pattern, lowest first, centered.
  steps(shares, size) {
    const key = size + ':' + shares.join();
    if (this.known.has(key)) return this.known.get(key);
    const g = lineStrength(shares, GRID, PAST), tile = this.square(size), out = [];
    let below = tile;
    for (const level of STEPS) {
      const rough = new this.K.CrossSection(outlines(g, GRID, level, (PAST * size) / 2)).simplify(FINE / 2);
      const s = this.withoutSpecks(this.opened(this.opened(rough).intersect(tile)).intersect(below)).simplify(FINE);
      out.push(s);
      below = s;
    }
    this.known.set(key, out);
    return out;
  }

  // One pattern as a colored relief, centered, standing on height z.
  relief(shares, turns, size, z, floor, step) {
    const layers = [this.square(size).extrude(floor)];
    this.steps(shares, size).forEach((s, i) => {
      if (!s.isEmpty()) layers.push(s.extrude(floor + (i + 1) * step));
    });
    return this.union(layers).rotate([0, 0, 90 * turns]).translate([0, 0, z]);
  }

  // One band's own pattern with lines `wide` mm wide.
  bandLines(band, size, wide) {
    const n = 161, reach = 1.05;
    const away = bandDistance(band, n, reach, size).map((d) => -d);
    return new this.K.CrossSection(outlines(away, n, -wide / 2, (reach * size) / 2)).simplify(FINE / 2);
  }

  // A word with capitals `cap` mm tall, starting at 0, 0. It shrinks to fit `longest`.
  word(text, cap, longest = Infinity) {
    let x = 0;
    const rings = [];
    for (const ch of String(text)) {
      const [width, glyph] = LETTERS[ch] || LETTERS['?'];
      for (const flat of glyph) {
        const ring = [];
        for (let i = 0; i < flat.length; i += 2) ring.push([flat[i] + x, flat[i + 1]]);
        rings.push(ring);
      }
      x += width;
    }
    const scale = Math.min(cap / 100, longest / Math.max(x, 1));
    const section = new this.K.CrossSection(rings).scale([scale, scale]);
    return { section, length: x * scale };
  }

  raised(word, x, y, z, tall) { return word.section.extrude(tall).translate([x, y, z]); }

  // Cut into the back. Mirrored, so it reads the right way once turned over.
  sunk(word, x, y, deep) {
    return word.section.mirror([1, 0]).extrude(deep + 0.1).translate([x + word.length / 2, y, -0.1]);
  }
}
