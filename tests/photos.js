// Pictures of many kinds, drawn here so they are free to use. They are as
// awkward as real photos: shadows, glare, brush marks, paper grain, odd shapes.

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, c) => v + (b[c] - v) * t);

class Sheet {
  constructor(width, height, hex, seed = 7) {
    Object.assign(this, { width, height, data: new Float32Array(3 * width * height), seed });
    this.each(() => rgb(hex));
  }
  random() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  each(paint) {
    const { width: w, height: h, data } = this;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = 3 * (j * w + i), out = paint(i / w, j / h, [data[k], data[k + 1], data[k + 2]]); if (out) data.set(out, k); }
    return this;
  }
  shape(hex, inside, much = 1) { const c = rgb(hex); return this.each((x, y, was) => (inside(x, y) ? mix(was, c, much) : null)); }
  oval(hex, cx, cy, rx, ry = rx, much = 1) { return this.shape(hex, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1, much); }
  box(hex, l, t, r, b, much = 1) { return this.shape(hex, (x, y) => x > l && x < r && y > t && y < b, much); }
  shapeOf(hex, points, much = 1) {
    return this.shape(hex, (x, y) => points.reduce((odd, [ax, ay], i) => { const [bx, by] = points[(i + 1) % points.length]; return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd; }, false), much);
  }
  line(hex, points, wide, much = 1) {
    return this.shape(hex, (x, y) => points.some(([ax, ay], i) => {
      if (!i) return false;
      const [bx, by] = points[i - 1], dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - ax - t * dx, y - ay - t * dy) < wide;
    }), much);
  }
  // Soft blotches, `size` of the picture wide.
  blotches(much, size) {
    const n = Math.ceil(1 / size) + 2, grid = Array.from({ length: n * n }, () => this.random() - 0.5);
    return this.each((x, y, was) => {
      const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, at = (p, q) => grid[(q % n) * n + (p % n)];
      const g = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
      return was.map((c) => c + g * much);
    });
  }
  grain(much) { return this.each((x, y, was) => { const g = (this.random() - 0.5) * much; return was.map((c) => c + g); }); }
  shade(how) { return this.each((x, y, was) => { const t = how(x, y); return was.map((c) => (t > 1 ? c + (255 - c) * (t - 1) : c * t)); }); }
  done() {
    const { width, height, data } = this, out = new Uint8ClampedArray(4 * width * height);
    for (let k = 0; k < width * height; k++) out.set([data[3 * k], data[3 * k + 1], data[3 * k + 2], 255], 4 * k);
    return { width, height, data: out };
  }
}

const W = 320, H = 240, hills = (x, a, b, c) => a + b * Math.sin(c * x + a * 9);

export const PHOTOS = {
  'a kid’s crayon drawing': () => {
    const s = new Sheet(W, H, '#f6f4ec').oval('#f2c518', 0.84, 0.16, 0.09, 0.12).box('#c94a3a', 0.3, 0.45, 0.6, 0.8).shapeOf('#8a4b2a', [[0.26, 0.46], [0.45, 0.22], [0.64, 0.46]]).box('#3f7fc4', 0.35, 0.53, 0.42, 0.63).box('#59331e', 0.48, 0.6, 0.55, 0.8);
    s.box('#4fa043', 0, 0.8, 1, 0.94).oval('#3c9148', 0.8, 0.5, 0.1, 0.14).box('#7a4a26', 0.78, 0.6, 0.82, 0.8);
    for (let i = 0; i < 90; i++) { const x = s.random(), y = s.random(); s.line('#f6f4ec', [[x, y], [x + 0.05, y + 0.02]], 0.0018, 0.7); }
    return s.grain(16);
  },
  'a pencil sketch': () => {
    const s = new Sheet(W, H, '#e9e7e1');
    s.oval('#8d8b87', 0.36, 0.55, 0.2, 0.25, 0.75).oval('#e9e7e1', 0.32, 0.47, 0.11, 0.13, 0.8).oval('#6f6d6a', 0.68, 0.62, 0.13, 0.17, 0.7).oval('#a5a39f', 0.55, 0.85, 0.36, 0.05, 0.6);
    for (let i = 0; i < 14; i++) s.line('#55534f', [[0.2 + i * 0.045, 0.2 + 0.05 * Math.sin(i)], [0.23 + i * 0.045, 0.34]], 0.002, 0.8);
    return s.grain(10).blotches(8, 0.3);
  },
  'a watercolor': () => {
    const s = new Sheet(W, H, '#f4f1e8').shape('#9cc3dc', (x, y) => y < hills(x, 0.42, 0.05, 6), 0.75).shape('#8fa8b8', (x, y) => y > 0.28 + 0.5 * Math.abs(x - 0.35) && y < 0.6, 0.7).shape('#a9c08a', (x, y) => y > hills(x, 0.58, 0.04, 5), 0.75).shape('#dcc48e', (x, y) => y > hills(x, 0.8, 0.03, 8), 0.8);
    return s.oval('#d98f8f', 0.7, 0.68, 0.07, 0.06, 0.7).oval('#d98f8f', 0.62, 0.72, 0.05, 0.05, 0.7).blotches(46, 0.12).grain(9);
  },
  'a dark oil painting': () => {
    const s = new Sheet(W, H, '#1d1712').oval('#5a3a1e', 0.35, 0.6, 0.2, 0.22).oval('#8e4a1b', 0.6, 0.66, 0.13, 0.16).oval('#6b6420', 0.48, 0.76, 0.12, 0.13).box('#33251a', 0, 0.82, 1, 1).oval('#a38a55', 0.33, 0.48, 0.07, 0.08);
    return s.box('#26313a', 0.68, 0.05, 0.96, 0.5).blotches(20, 0.06).grain(9).shade((x, y) => 1.05 - 0.4 * Math.hypot(x - 0.45, y - 0.55));
  },
  'a busy photo': () => {
    const s = new Sheet(W, H, '#7f7d6d'), paints = ['#b8433a', '#3b6fa8', '#d9b740', '#4d8a52', '#7b4d8b', '#e8e2d4', '#33302e', '#d97b35'];
    for (let i = 0; i < 110; i++) { const x = s.random(), y = s.random(), r = 0.02 + 0.06 * s.random(); s.oval(paints[Math.floor(8 * s.random())], x, y, r, r * (0.6 + 0.8 * s.random())); }
    return s.grain(24).blotches(30, 0.2);
  },
  'a nearly blank page': () => new Sheet(W, H, '#eeece6').line('#b9b6b0', [[0.45, 0.5], [0.53, 0.52]], 0.003).grain(6).blotches(5, 0.4),
  'black and white': () => {
    const s = new Sheet(W, H, '#c9c9c9').shape('#8a8a8a', (x, y) => y > hills(x, 0.5, 0.08, 7)).shape('#4c4c4c', (x, y) => y > hills(x, 0.68, 0.05, 9)).oval('#f2f2f2', 0.24, 0.22, 0.09, 0.12).box('#1f1f1f', 0.62, 0.3, 0.68, 0.8).oval('#2e2e2e', 0.65, 0.3, 0.14, 0.15);
    return s.grain(14);
  },
  'a face': () => {
    const s = new Sheet(W, H, '#8fa3ad').oval('#3a2519', 0.5, 0.42, 0.24, 0.38).oval('#d9a581', 0.5, 0.5, 0.17, 0.29).box('#d09a76', 0.44, 0.7, 0.56, 0.88).shapeOf('#36507a', [[0.18, 1], [0.32, 0.86], [0.68, 0.86], [0.82, 1]]);
    return s.oval('#f0eee8', 0.43, 0.46, 0.03, 0.02).oval('#f0eee8', 0.57, 0.46, 0.03, 0.02).oval('#2a1d15', 0.43, 0.46, 0.012, 0.018).oval('#2a1d15', 0.57, 0.46, 0.012, 0.018).oval('#a8504a', 0.5, 0.66, 0.05, 0.022).shade((x) => 0.8 + 0.35 * x).blotches(14, 0.15).grain(7);
  },
  'a landscape': () => {
    const s = new Sheet(W, H, '#8fbbe0').shape('#a9cdea', (x, y) => y > 0.2).shape('#7d8594', (x, y) => y > 0.24 + 0.42 * Math.abs(x - 0.6)).shape('#e9edf0', (x, y) => y > 0.24 + 0.42 * Math.abs(x - 0.6) && y < 0.33 + 0.02 * Math.sin(60 * x)).shape('#4b6f43', (x, y) => y > hills(x, 0.5, 0.03, 11));
    return s.shape('#4f86a8', (x, y) => y > 0.6 && y < 0.74).shape('#8f9d4c', (x, y) => y > hills(x, 0.74, 0.02, 7)).blotches(24, 0.05).grain(14);
  },
  'a pet': () => {
    const s = new Sheet(W, H, '#b9a78f').box('#8a5d45', 0, 0.72, 1, 1).oval('#d08b45', 0.5, 0.62, 0.24, 0.26).oval('#d8944d', 0.5, 0.36, 0.16, 0.18).shapeOf('#b8702f', [[0.36, 0.26], [0.39, 0.08], [0.47, 0.21]]).shapeOf('#b8702f', [[0.64, 0.26], [0.61, 0.08], [0.53, 0.21]]);
    return s.oval('#f3e8d6', 0.5, 0.68, 0.11, 0.17).oval('#f3e8d6', 0.5, 0.42, 0.07, 0.06).oval('#24201b', 0.44, 0.34, 0.018, 0.024).oval('#24201b', 0.56, 0.34, 0.018, 0.024).blotches(30, 0.03).grain(18);
  },
  'a flat graphic': () => new Sheet(W, H, '#ffffff').box('#e63946', 0.08, 0.1, 0.45, 0.55).oval('#ffb703', 0.68, 0.34, 0.2, 0.26).shapeOf('#219ebc', [[0.1, 0.9], [0.32, 0.6], [0.54, 0.9]]).box('#023047', 0.6, 0.66, 0.92, 0.9),
  'art at an angle on a table': () => {
    const s = new Sheet(W, H, '#a07850'), at = (u, v) => [0.22 + 0.55 * u + 0.08 * v - 0.06 * u * v, 0.12 + 0.1 * u + 0.68 * v], quad = (c, l, t, r, b) => s.shapeOf(c, [at(l, t), at(r, t), at(r, b), at(l, b)]);
    quad('#f1efe6', 0, 0, 1, 1); quad('#79b4d8', 0.05, 0.05, 0.95, 0.5); quad('#5a9c4b', 0.05, 0.5, 0.95, 0.95); quad('#d9483b', 0.35, 0.35, 0.62, 0.72); quad('#f0c93a', 0.7, 0.1, 0.85, 0.27);
    return s.blotches(26, 0.07).grain(12).shade((x, y) => 0.7 + 0.45 * (1 - x) + 0.1 * y);
  },
  'a hard shadow and glare': () => {
    const s = new Sheet(W, H, '#efece2').oval('#c43b3b', 0.3, 0.4, 0.18, 0.24).oval('#3d6fb5', 0.68, 0.36, 0.17, 0.22).box('#4e9550', 0.1, 0.72, 0.9, 0.92).oval('#e8b92e', 0.5, 0.62, 0.1, 0.12);
    return s.shade((x, y) => (x + 0.4 * y < 0.62 ? 0.42 : 1)).shade((x, y) => 1 + 0.9 * Math.max(0, 1 - Math.hypot((x - 0.72) / 0.12, (y - 0.32) / 0.1))).grain(9);
  },
  'one color all over': () => new Sheet(W, H, '#3f7f9c').blotches(22, 0.1).grain(12),
  'a very wide strip': () => new Sheet(W, 64, '#8ec5e8').box('#3f8f4a', 0, 0.6, 1, 1).oval('#d9483b', 0.2, 0.5, 0.05, 0.25).oval('#e9c43a', 0.5, 0.4, 0.05, 0.25).oval('#7a4fa3', 0.8, 0.5, 0.05, 0.25).grain(8),
  'a very tall strip': () => new Sheet(W, 1100, '#f0eee6').oval('#d9483b', 0.5, 0.12, 0.35, 0.08).oval('#3b6fa8', 0.5, 0.35, 0.35, 0.09).oval('#e9c43a', 0.5, 0.6, 0.35, 0.09).oval('#4e9550', 0.5, 0.85, 0.35, 0.1).grain(8),
  'a clay relief': () => {
    const s = new Sheet(W, H, '#c9b79f').shape('#8f8f8d', (x, y) => y > 0.16 + 0.5 * Math.abs(x - 0.55) && y < 0.55).shape('#4f8f49', (x, y) => y > 0.5 && y < 0.95 && x > 0.05 && x < 0.95).shape('#4f93c0', (x, y) => y > 0.52 && y < 0.64 && x > 0.3 && x < 0.95).shapeOf('#a8322b', [[0.1, 0.8], [0.18, 0.5], [0.42, 0.52], [0.45, 0.85]]);
    return s.blotches(70, 0.025).blotches(40, 0.05).grain(16).shade((x, y) => 0.75 + 0.35 * x - 0.1 * y);
  },
  'thin lines only': () => { const s = new Sheet(W, H, '#fbfaf7'); for (let i = 0; i < 9; i++) s.line('#222222', [[0.1 + 0.09 * i, 0.1], [0.9 - 0.09 * i, 0.9]], 0.0025); return s; },
};
export const photo = (name) => PHOTOS[name]().done();
