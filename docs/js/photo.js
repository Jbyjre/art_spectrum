// The photo of the art: opening it, and the colors under the spots.

import { Problem } from './bands.js';
import { lab } from './spools.js';

const MOST = 1400;      // pixels on the long side, plenty for picking spots

export async function openPhoto(file) {
  let picture;
  try {
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Problem(/\.hei[cf]$/i.test(file.name) ? "This browser can't open iPhone HEIC photos. Save it as a JPG and choose that." : "That file won't open as a picture. Try a JPG or PNG.");
  }
  const scale = Math.min(1, MOST / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);      // redrawn, so no place or date from the camera is left in it
}

export async function pixelsOf(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

const linear = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const back = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));

// The average color of a small circle. x and y go from 0 to 1.
export function colorAt({ data, width, height }, x, y, size = 0.018) {
  const r = Math.max(2, size * Math.min(width, height)), cx = x * width, cy = y * height, sum = [0, 0, 0];
  let n = 0;
  for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(height - 1, cy + r); j++) {
    for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(width - 1, cx + r); i++) {
      if ((i - cx) ** 2 + (j - cy) ** 2 > r * r) continue;
      for (let k = 0; k < 3; k++) sum[k] += linear(data[(j * width + i) * 4 + k]);
      n++;
    }
  }
  return '#' + sum.map((v) => back(n ? v / n : 0).toString(16).padStart(2, '0')).join('');
}

// Spots in reading order, two to a row, so the print keeps the picture's layout.
export function inOrder(spots) {
  const byHeight = [...spots].sort((a, b) => a.y - b.y), out = [];
  for (let i = 0; i < byHeight.length; i += 2) out.push(...byHeight.slice(i, i + 2).sort((a, b) => a.x - b.x));
  return out;
}

// Flat areas whose colors differ as much as possible.
export function pickSpots(pixels, count) {
  const { width, height, data } = pixels, across = 26, down = Math.max(8, Math.round((across * height) / width));
  const found = [];
  // Stay off the edges, where the table or the wall usually shows.
  const rim = (n) => Math.round(n * 0.12);
  for (let j = rim(down); j < down - rim(down); j++) {
    for (let i = rim(across); i < across - rim(across); i++) {
      const x = (i + 0.5) / across, y = (j + 0.5) / down;
      const at = (dx, dy) => {
        const k = (Math.floor((y + dy / down) * height) * width + Math.floor((x + dx / across) * width)) * 4;
        return lab([linear(data[k]), linear(data[k + 1]), linear(data[k + 2])]);
      };
      const around = [at(0, 0), at(0.45, 0), at(-0.45, 0), at(0, 0.45), at(0, -0.45), at(0.32, 0.32), at(-0.32, -0.32)];
      const middle = [0, 1, 2].map((k) => around.reduce((sum, c) => sum + c[k], 0) / around.length);
      const rough = Math.max(...around.map((c) => Math.hypot(...c.map((v, k) => v - middle[k]))));
      if (middle[0] < 0.3) continue;       // too dark to send much light back
      found.push({ x, y, color: [middle[0] * 0.5, middle[1], middle[2]], rough, vivid: Math.hypot(middle[1], middle[2]) });
    }
  }
  if (found.length < count * 4) return inOrder(Array.from({ length: count }, (_, i) => ({ x: i % 2 ? 0.7 : 0.3, y: (Math.floor(i / 2) + 0.5) / (count / 2) })));
  const limit = [...found].sort((a, b) => a.rough - b.rough)[Math.floor(found.length * 0.6)].rough;
  const flat = found.filter((f) => f.rough <= limit);
  const chosen = [flat.reduce((a, b) => (b.vivid > a.vivid ? b : a))];
  while (chosen.length < count) {
    const score = (f) => {
      const color = Math.min(...chosen.map((c) => Math.hypot(...c.color.map((v, k) => v - f.color[k]))));
      const room = Math.min(...chosen.map((c) => Math.hypot(c.x - f.x, ((c.y - f.y) * height) / width)));
      return room < 0.09 ? -1 + room : color + 0.25 * f.vivid + 0.05 * Math.min(room, 0.4) - 0.8 * f.rough;
    };
    chosen.push(flat.reduce((a, b) => (score(b) > score(a) ? b : a)));
  }
  return inOrder(chosen.map(({ x, y }) => ({ x, y })));
}
