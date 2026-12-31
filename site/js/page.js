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

export function give(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type })), a = make('a', { href: url, download: name });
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
export function drawLace(canvas, touches, hex) {
  const n = canvas.width, ctx = canvas.getContext('2d'), picture = ctx.createImageData(n, n), draw = lace(touches);
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const strong = Float32Array.from({ length: n * n }, (_, k) => draw((2 * (k % n)) / n - 1, 1 - (2 * Math.floor(k / n)) / n, (k % n) / n)[0]);
  for (let k = 0; k < n * n; k++) {
    const slope = strong[k] - (strong[k - n - 1] ?? strong[k]), shade = 0.62 + 0.3 * strong[k] + 0.55 * slope;
    rgb.forEach((v, c) => { picture.data[4 * k + c] = Math.min(255, (v + 14) * shade); });
    picture.data[4 * k + 3] = 255;
  }
  ctx.putImageData(picture, 0, 0);
}
