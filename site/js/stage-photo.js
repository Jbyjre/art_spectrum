// The photo on the right: cropping it, changing the shapes, and showing where to slide.

import { NONE } from './shapemap.js';

const HANDLE = 26;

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
    const drawing = extra.brush || extra.circling || ['add', 'draw', 'erase', 'split'].includes(extra.tool);
    this.canvas.style.touchAction = mode === 'crop' || drawing ? 'none' : 'manipulation';
    this.canvas.style.cursor = drawing ? 'crosshair' : mode === 'crop' ? 'default' : 'pointer';
    this.draw();
  }

  down(e) {
    if (!this.image) return;
    const p = this.toPhoto(e);
    if (this.mode === 'tap' || (this.mode === 'crop' && this.extra.circling)) {
      if (p.u < -0.03 || p.u > 1.03 || p.v < -0.03 || p.v > 1.03) return;
      this.canvas.setPointerCapture(e.pointerId);
      this.line = [{ x: p.u, y: p.v }];
      this.draw();
      return;
    }
    if (this.mode === 'rub') {
      if (this.extra.brush) { this.canvas.setPointerCapture(e.pointerId); this.stroke = [[p.x, p.y]]; this.act.paint(this.stroke, false); } else this.act.pick(p.u, p.v);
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
    if (this.line) {
      const p = this.toPhoto(e), last = this.line.at(-1);
      if (Math.hypot(p.u - last.x, p.v - last.y) < 0.004) return;
      this.line.push({ x: p.u, y: p.v });
      this.draw();
      return;
    }
    if (this.stroke) {
      const p = this.toPhoto(e), [x, y] = this.stroke.at(-1);
      if (Math.hypot(p.x - x, p.y - y) < 0.004) return;
      this.stroke.push([p.x, p.y]);
      this.act.paint(this.stroke, false);
      this.draw();
      return;
    }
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
    if (this.line) {
      const { line, mode } = this;
      this.line = null;
      if (mode === 'tap') this.act.edit(line); else this.act.circled(line);
      this.draw();
      return;
    }
    if (this.stroke) { const { stroke } = this; this.stroke = null; this.act.paint(stroke, true); return; }
    if (!this.drag) return;
    const { crop } = this.drag;
    this.drag = null;
    if (JSON.stringify(crop) !== JSON.stringify(this.work.crop)) this.act.cropped(crop); else this.draw();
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
    if (this.mode === 'tap') {
      if (this.derived.map && !this.extra.areas) this.drawAreas(ctx, f);
      this.drawBlobs(ctx, f);
    }
    if (this.line) this.drawLine(ctx, f);
    if (this.mode === 'rub') { this.drawBlobs(ctx, f); this.drawRub(ctx, f); }
  }

  drawCrop(ctx, f) {
    const c = this.work.crop, [l, t] = this.toCanvas({ x: c.left, y: c.top }), [r, b] = this.toCanvas({ x: c.right, y: c.bottom });
    ctx.fillStyle = 'rgb(20 26 30 / 0.55)';
    ctx.beginPath();
    ctx.rect(f.x, f.y, f.w, f.h);
    ctx.rect(l, b, r - l, t - b);
    ctx.fill('evenodd');
    // What the page leaves out is faded, so a wrong guess shows right away.
    const { map } = this.derived;
    if (map && !this.drag && !this.extra.finding && !this.extra.circling) ctx.drawImage(this.left(map), l, t, r - l, b - t);
    if (this.extra.circling) return;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(l, t, r - l, b - t);
    ctx.fillStyle = '#fff';
    for (const [x, y] of [[l, t], [r, t], [l, b], [r, b]]) { ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill(); }
  }

  // The spots of a map that aren't part of the art, as a pale layer.
  left(map) {
    if (this.faded?.map === map) return this.faded.layer;
    const layer = document.createElement('canvas');
    layer.width = map.width;
    layer.height = map.height;
    const c = layer.getContext('2d'), picture = c.createImageData(map.width, map.height);
    map.labels.forEach((v, k) => { if (v === NONE) picture.data.set([236, 238, 239, 200], 4 * k); });
    c.putImageData(picture, 0, 0);
    this.faded = { map, layer };
    return layer;
  }

  // The line or brush stroke someone is making.
  drawLine(ctx, f) {
    const { tool, wide = 0.02, circling } = this.extra, thin = circling || ['split', 'pick', 'join'].includes(tool);
    const trace = (color, w) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); this.line.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](f.x + p.x * f.w, f.y + p.y * f.h)); if (this.line.length === 1) ctx.lineTo(f.x + this.line[0].x * f.w, f.y + this.line[0].y * f.h); ctx.stroke(); };
    ctx.lineCap = ctx.lineJoin = 'round';
    if (!thin) { trace(tool === 'erase' ? 'rgb(236 238 239 / 0.85)' : `${this.derived.colors[this.extra.chosen]?.hex || '#a3271c'}b0`, 2 * wide * f.w); return; }
    trace('#ffffff', 7);
    trace('#a3271c', 3);
  }

  // The color map laid over the photo, with what's left out faded.
  drawAreas(ctx, f) {
    const { map, colors } = this.derived, layer = document.createElement('canvas');
    layer.width = map.width;
    layer.height = map.height;
    const c = layer.getContext('2d'), picture = c.createImageData(map.width, map.height), rgb = colors.map(({ hex }) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    map.labels.forEach((v, k) => {
      const i = k % map.width, line = (i && map.labels[k - 1] !== v) || (k >= map.width && map.labels[k - map.width] !== v);
      picture.data.set(line ? [255, 255, 255, 230] : v === NONE ? [236, 238, 239, 205] : [...(rgb[v] || [136, 136, 136]), 90], 4 * k);
    });
    c.putImageData(picture, 0, 0);
    ctx.drawImage(layer, f.x, f.y, f.w, f.h);
  }

  // The blobs as they will be printed, laid over the photo.
  drawBlobs(ctx, f) {
    const { areas, chosen, done = [] } = this.extra, tap = this.mode === 'tap';
    if (!areas) return;
    const trace = ({ outline }) => outline.forEach((ring) => { ring.forEach(([u, v], i) => ctx[i ? 'lineTo' : 'moveTo'](f.x + u * f.w, f.y + v * f.h)); ctx.closePath(); });
    if (tap) {
      ctx.beginPath();
      ctx.rect(f.x, f.y, f.w, f.h);
      areas.forEach(trace);
      ctx.fillStyle = 'rgb(236 238 239 / 0.72)';
      ctx.fill('evenodd');
    }
    areas.forEach((area, i) => {
      ctx.beginPath();
      trace(area);
      const { hex } = this.derived.colors[area.color] || { hex: '#888888' };
      const on = tap ? area.color === chosen : i === chosen;
      ctx.fillStyle = tap ? `${hex}${on ? 'c8' : '70'}` : on ? 'transparent' : done.includes(i) ? 'rgb(236 238 239 / 0.62)' : 'rgb(236 238 239 / 0.3)';
      ctx.fill('evenodd');
      ctx.lineWidth = on ? 5 : 2.5;
      ctx.strokeStyle = on ? '#a3271c' : '#ffffff';
      ctx.stroke();
    });
  }

  drawRub(ctx, f) {
    const { row, areas = [], done = [], marks = [], progress, brush } = this.extra, at = ([u, v]) => [f.x + u * f.w, f.y + v * f.h];
    done.forEach((i) => { const [x, y] = at(areas[i].middle); badge(ctx, x, y, '#2c6b3d', '✓'); });
    if (brush) {
      const strokes = marks.filter((m) => m.kind === 'paint'), wide = (r) => 2 * r * f.w;
      ctx.lineCap = ctx.lineJoin = 'round';
      const line = (points, r, deep) => {
        ctx.beginPath();
        points.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...at(p)));
        if (points.length === 1) ctx.lineTo(...at(points[0]));
        ctx.lineWidth = wide(r);
        ctx.strokeStyle = deep ? 'rgb(32 48 56 / 0.55)' : 'rgb(255 255 255 / 0.6)';
        ctx.stroke();
      };
      strokes.forEach((m) => line(m.points, m.r, m.deep));
      if (this.stroke) { const { left, top, right, bottom } = f.crop; line(this.stroke.map(([x, y]) => [(x - left) / (right - left), (y - top) / (bottom - top)]), brush.r, brush.deep); }
      return;
    }
    if (!row) return;
    const [x0, y0] = at(row.from), [x1, y1] = at(row.to), long = Math.hypot(x1 - x0, y1 - y0) || 1, dx = (x1 - x0) / long, dy = (y1 - y0) / long;
    const arrow = (color, wide) => {
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = wide;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1 - 14 * dx, y1 - 14 * dy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - 20 * dx - 10 * dy, y1 - 20 * dy + 10 * dx);
      ctx.lineTo(x1 - 20 * dx + 10 * dy, y1 - 20 * dy - 10 * dx);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    arrow('#ffffff', 9);
    arrow('#a3271c', 4);
    badge(ctx, x0, y0, '#a3271c', '');
    if (progress > 0) badge(ctx, x0 + (x1 - x0) * Math.min(1, progress), y0 + (y1 - y0) * Math.min(1, progress), '#1d2529', '');
  }
}

function badge(ctx, x, y, color, text) {
  ctx.beginPath();
  ctx.arc(x, y, text ? 11 : 10, 0, 7);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  if (!text) return;
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px Archivo, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 1);
}
