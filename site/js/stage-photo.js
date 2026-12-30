// The photo on the right: cropping it, tapping colors and showing where to touch.

import { NONE } from './colormap.js';
import { depth, islands } from './grid.js';

const HANDLE = 26, NEAR = 15;

export class PhotoStage {
  constructor(canvas, act) {
    this.canvas = canvas;
    this.act = act;
    this.mode = 'crop';
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => this.up());
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  // What part of the photo shows, and where on the canvas it goes.
  fit() {
    const { canvas, image, work, mode } = this, crop = mode === 'crop' ? { left: 0, top: 0, right: 1, bottom: 1 } : work.crop;
    const w = canvas.clientWidth, h = canvas.clientHeight, pad = 18, pw = (crop.right - crop.left) * image.naturalWidth, ph = (crop.bottom - crop.top) * image.naturalHeight;
    const scale = Math.min((w - 2 * pad) / pw, (h - 2 * pad) / ph), box = { w: pw * scale, h: ph * scale };
    return { crop, x: (w - box.w) / 2, y: (h - box.h) / 2, ...box };
  }
  toPhoto(e) {
    const r = this.canvas.getBoundingClientRect(), f = this.fit(), u = (e.clientX - r.left - f.x) / f.w, v = (e.clientY - r.top - f.y) / f.h;
    return { x: f.crop.left + u * (f.crop.right - f.crop.left), y: f.crop.top + v * (f.crop.bottom - f.crop.top), u, v };
  }
  toCanvas({ x, y }) {
    const f = this.fit();
    return [f.x + ((x - f.crop.left) / (f.crop.right - f.crop.left)) * f.w, f.y + ((y - f.crop.top) / (f.crop.bottom - f.crop.top)) * f.h];
  }

  show(image, work, derived, mode, extra = {}) {
    Object.assign(this, { image, work, derived, mode, extra });
    this.canvas.style.touchAction = mode === 'crop' ? 'none' : 'manipulation';
    this.canvas.style.cursor = mode === 'tap' ? 'crosshair' : 'default';
    this.draw();
  }

  down(e) {
    if (!this.image) return;
    const p = this.toPhoto(e);
    if (this.mode === 'tap') {
      if (p.u < 0 || p.u > 1 || p.v < 0 || p.v > 1) return;
      const at = [e.offsetX, e.offsetY], hit = this.dots().find((d) => Math.hypot(d.at[0] - at[0], d.at[1] - at[1]) < NEAR);
      this.act.tap(hit ? hit.tap : { x: p.x, y: p.y }, !!hit);
      return;
    }
    if (this.mode !== 'crop') return;
    this.canvas.setPointerCapture(e.pointerId);
    const c = this.work.crop, grab = {};
    const [l, t] = this.toCanvas({ x: c.left, y: c.top }), [r, b] = this.toCanvas({ x: c.right, y: c.bottom }), x = e.offsetX, y = e.offsetY;
    if (x > l - HANDLE && x < r + HANDLE && y > t - HANDLE && y < b + HANDLE) {
      if (Math.abs(x - l) < HANDLE) grab.left = true; else if (Math.abs(x - r) < HANDLE) grab.right = true;
      if (Math.abs(y - t) < HANDLE) grab.top = true; else if (Math.abs(y - b) < HANDLE) grab.bottom = true;
    }
    this.drag = { grab: Object.keys(grab).length ? grab : { all: true }, from: p, crop: { ...c } };
  }
  move(e) {
    if (!this.drag) return;
    const p = this.toPhoto(e), { grab, from, crop } = this.drag, dx = p.x - from.x, dy = p.y - from.y, next = { ...crop }, least = 0.08;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    if (grab.all) {
      const mx = clamp(dx, -crop.left, 1 - crop.right), my = clamp(dy, -crop.top, 1 - crop.bottom);
      Object.assign(next, { left: crop.left + mx, right: crop.right + mx, top: crop.top + my, bottom: crop.bottom + my });
    }
    if (grab.left) next.left = clamp(crop.left + dx, 0, crop.right - least);
    if (grab.right) next.right = clamp(crop.right + dx, crop.left + least, 1);
    if (grab.top) next.top = clamp(crop.top + dy, 0, crop.bottom - least);
    if (grab.bottom) next.bottom = clamp(crop.bottom + dy, crop.top + least, 1);
    this.work.crop = next;
    this.draw();
  }
  up() {
    if (!this.drag) return;
    this.drag = null;
    this.act.cropped();
  }

  dots() {
    const { work, derived } = this;
    return [...work.colors.flatMap((c, i) => c.taps.map((tap) => ({ tap, hex: derived.colors[i]?.hex || '#888888', at: this.toCanvas(tap) }))), ...work.outs.map((tap) => ({ tap, out: true, at: this.toCanvas(tap) }))];
  }

  draw() {
    const { canvas, image } = this, scale = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    if (!image || !w || !h) return;
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d'), f = this.fit(), { crop } = f;
    ctx.scale(scale, scale);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, crop.left * image.naturalWidth, crop.top * image.naturalHeight, (crop.right - crop.left) * image.naturalWidth, (crop.bottom - crop.top) * image.naturalHeight, f.x, f.y, f.w, f.h);
    if (this.mode === 'crop') this.drawCrop(ctx, f);
    else if (this.derived.map) this.drawAreas(ctx, f);
    if (this.mode === 'tap') this.dots().forEach((d) => dot(ctx, d));
    if (this.mode === 'touch') this.drawPlaces(ctx);
  }

  drawCrop(ctx, f) {
    const c = this.work.crop, [l, t] = this.toCanvas({ x: c.left, y: c.top }), [r, b] = this.toCanvas({ x: c.right, y: c.bottom });
    ctx.fillStyle = 'rgb(20 26 30 / 0.55)';
    ctx.beginPath();
    ctx.rect(f.x, f.y, f.w, f.h);
    ctx.rect(l, b, r - l, t - b);
    ctx.fill('evenodd');
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(l, t, r - l, b - t);
    ctx.fillStyle = '#fff';
    for (const [x, y] of [[l, t], [r, t], [l, b], [r, b]]) { ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill(); }
  }

  // The color map laid over the photo, with what's left out faded.
  drawAreas(ctx, f) {
    const { map, colors } = this.derived, layer = document.createElement('canvas'), only = this.extra.only;
    layer.width = map.width;
    layer.height = map.height;
    const c = layer.getContext('2d'), picture = c.createImageData(map.width, map.height), rgb = colors.map(({ hex }) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    map.labels.forEach((v, k) => {
      const i = k % map.width, line = (i && map.labels[k - 1] !== v) || (k >= map.width && map.labels[k - map.width] !== v);
      const off = v === NONE || (only !== undefined && v !== only);
      picture.data.set(line ? [255, 255, 255, 230] : off ? [236, 238, 239, 205] : [...rgb[v], only === undefined ? 120 : 0], 4 * k);
    });
    c.putImageData(picture, 0, 0);
    ctx.drawImage(layer, f.x, f.y, f.w, f.h);
  }

  drawPlaces(ctx) {
    const { places, at } = this.extra;
    if (!places) return;
    places.forEach((p, i) => {
      const { crop } = this.work, [x, y] = this.toCanvas({ x: crop.left + p.x * (crop.right - crop.left), y: crop.top + p.y * (crop.bottom - crop.top) });
      ctx.beginPath();
      ctx.arc(x, y, i === at ? 17 : 13, 0, 7);
      ctx.fillStyle = i === at ? '#a3271c' : i < at ? '#2c6b3d' : '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = i > at ? '#22292d' : '#ffffff';
      ctx.stroke();
      ctx.fillStyle = i > at ? '#22292d' : '#ffffff';
      ctx.font = '700 14px Archivo, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(i < at ? '✓' : String(i + 1), x, y + 1);
    });
  }
}

function dot(ctx, { at: [x, y], hex, out }) {
  ctx.beginPath();
  ctx.arc(x, y, 9, 0, 7);
  ctx.fillStyle = out ? '#ffffff' : hex;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#22292d';
  ctx.stroke();
  if (!out) return;
  ctx.beginPath();
  ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4); ctx.moveTo(x + 4, y - 4); ctx.lineTo(x - 4, y + 4);
  ctx.stroke();
}

// Three good places to touch a color, from left to right across its biggest area.
export function placesToTouch(map, color) {
  const mask = Uint8Array.from(map.labels, (v) => (v === color ? 1 : 0)), [big] = islands(mask, map.width, map.height);
  if (!big) return [];
  // The edge of the photo counts as an edge of the area.
  const { width: w, height: h } = map, columns = [];
  const deep = depth(big.mask, w, h).map((d, k) => Math.min(d, k % w, w - 1 - (k % w), Math.floor(k / w), h - 1 - Math.floor(k / w)));
  big.mask.forEach((v, k) => { if (v) columns.push(k % w); });
  columns.sort((a, b) => a - b);
  const cuts = [0, 1 / 3, 2 / 3, 1].map((q) => columns[Math.min(columns.length - 1, Math.floor(q * columns.length))]);
  return [0, 1, 2].map((i) => {
    let best = -1;
    big.mask.forEach((v, k) => { const x = k % w; if (v && x >= cuts[i] && x <= cuts[i + 1] && (best < 0 || deep[k] > deep[best])) best = k; });
    return { x: (best % w) / w, y: Math.floor(best / w) / h };
  });
}
