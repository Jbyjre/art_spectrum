// Small helpers for building the page.

import { NM, BAND_COLORS, BAND_NAMES } from './bands.js';
import { lace } from './pattern.js';

export const $ = (id) => document.getElementById(id);

export function make(tag, set = {}, ...inside) {
  const { style, data, ...rest } = set, el = Object.assign(document.createElement(tag), rest);
  if (style) el.style.cssText = style;
  if (data) Object.assign(el.dataset, data);
  el.append(...inside.filter((x) => x !== null && x !== undefined));
  return el;
}

export const swatch = (hex) => make('span', { className: 'swatch', style: `background:${hex}` });

export function say(el, words, bad = false) {
  el.textContent = words;
  el.classList.toggle('bad', bad);
}

// Brings something in the side panel into view. Only the panel moves, not the whole page.
export function reveal(el) {
  const panel = $('panel');
  if (getComputedStyle(panel).overflowY === 'visible') { el.scrollIntoView({ block: 'nearest' }); return; }
  const a = panel.getBoundingClientRect(), b = el.getBoundingClientRect(), foot = 80;       // the buttons at the bottom cover that much
  if (b.top < a.top || b.bottom > a.bottom - foot) panel.scrollTop += Math.min(b.top - a.top - 12, b.bottom - a.bottom + foot);
}

export function give(name, content, type) {
  const url = URL.createObjectURL(new Blob([].concat(content), { type })), a = make('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}

// The eight bands of a reading as bars.
export function bars(shares) {
  const top = Math.max(...shares), words = shares.map((s, i) => `${BAND_NAMES[i]} ${Math.round(100 * s)}%`).join(', ');
  const box = make('span', { className: 'bars', role: 'img', title: shares.map((s, i) => `${NM[i]} nm ${BAND_NAMES[i]}: ${(100 * s).toFixed(1)}%`).join('\n') });
  box.setAttribute('aria-label', words);
  shares.forEach((s, i) => box.append(make('i', { style: `height:${Math.max(4, (100 * s) / top)}%;background:${BAND_COLORS[i]}` })));
  return box;
}

// A small picture of the lace a reading makes, in the color of its roll.
const laces = new Map();
export function drawLace(canvas, touches, hex) {
  const n = canvas.width, ctx = canvas.getContext('2d'), key = JSON.stringify([n, touches, hex]);
  if (laces.has(key)) { ctx.putImageData(laces.get(key), 0, 0); return; }
  const picture = ctx.createImageData(n, n), draw = lace(touches);
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const strong = Float32Array.from({ length: n * n }, (_, k) => draw((2 * (k % n)) / n - 1, 1 - (2 * Math.floor(k / n)) / n, (k % n) / n)[0]);
  for (let k = 0; k < n * n; k++) {
    const slope = strong[k] - (strong[k - n - 1] ?? strong[k]), shade = 0.62 + 0.3 * strong[k] + 0.55 * slope;
    rgb.forEach((v, c) => { picture.data[4 * k + c] = Math.min(255, (v + 14) * shade); });
    picture.data[4 * k + 3] = 255;
  }
  ctx.putImageData(picture, 0, 0);
  laces.set(key, picture);
  if (laces.size > 60) laces.delete(laces.keys().next().value);
}

// The light coming back while the hand moves, with room for `long` readings.
export function lightLine(canvas, levels, long) {
  const scale = Math.min(2, window.devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight, ctx = canvas.getContext('2d');
  if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) { canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale); }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (levels.length < 3) return;
  const top = 1.05 * levels.reduce((a, b) => Math.max(a, b), 0), all = Math.max(long, levels.length);
  ctx.beginPath();
  levels.forEach((v, i) => ctx.lineTo((i / all) * w, h - 4 - (v / top) * (h - 8)));
  ctx.strokeStyle = '#a3271c';
  ctx.lineWidth = 2;
  ctx.stroke();
}
