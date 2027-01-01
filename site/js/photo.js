// Opening a photo and cutting out the part with the art.

import { Problem } from './bands.js';
import { MAP_WIDTH } from './colormap.js';
import { isHeic, openHeic } from './heic.js';

const MOST = 1200;              // pixels on the long side, plenty to tap on
export const SMALL = 120;       // and for the little picture in the row of pieces

export async function openPhoto(file) {
  if (/\.pdf$/i.test(file.name)) throw new Problem("That's a PDF. Take a photo of the art, or save the page as a picture.");
  if (/^(video|audio)\//.test(file.type)) throw new Problem("That's not a picture. Choose a photo of the art.");
  if (/\.(dng|arw|cr[23]|nef|orf|raf|rw2)$/i.test(file.name)) throw new Problem("That's a raw photo. Choose the JPG of the same photo, or save it as one.");
  if (!file.size) throw new Problem('That file is empty. Copy it from the phone again.');
  try { await file.slice(0, 16).arrayBuffer(); } catch { throw new Problem("That file can't be read. If it's still on the phone, copy it to this computer first."); }
  let picture;
  try {
    // Phones save photos sideways with a note about which way is up. This turns them.
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    picture = await asImage(file);
  }
  if (!picture && await isHeic(file)) picture = await openHeic(file);
  if (!picture) throw new Problem("That file won't open as a picture. It may be damaged. Try a JPG or PNG.");
  const width = picture.width || 1000, height = picture.height || 1000;
  if (Math.min(width, height) < 24) throw new Problem(`That picture is only ${width} by ${height} dots, too small to find shapes in. Use a bigger one.`);
  if (blank(picture)) throw new Problem('That picture is empty, one flat color from edge to edge. The file may be damaged. Try another photo.');
  const photo = shrink(picture, width, height), thumb = shrink(picture, width, height, SMALL);
  picture.close?.();
  const note = Math.max(width, height) < 200 ? `That picture is small, ${width} by ${height} dots, so the outlines will be rough. A bigger one works better.`
    : Math.max(width / height, height / width) > 4 ? 'That photo is very long and narrow. Cropping it to one part gives bigger blobs.' : '';
  return { photo, thumb, note };
}

// The same for the same file, also when its name changed.
export async function stampOf(file) {
  try { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())).slice(0, 12)].map((v) => v.toString(16).padStart(2, '0')).join(''); } catch { return `${file.name} ${file.size} ${file.lastModified}`; }
}

// Half a download often opens as a picture with nothing on it.
function blank(picture) {
  const canvas = document.createElement('canvas'), n = 64;
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(picture, 0, 0, n, n);
  const { data } = ctx.getImageData(0, 0, n, n);
  return data.every((v, i) => Math.abs(v - data[i % 4]) <= 1);
}

// Drawings saved as SVG, and very big photos some browsers only open this way.
async function asImage(file) {
  const url = URL.createObjectURL(file);
  try { return await pictureFrom(url); } catch { return null; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

export async function pictureFrom(url) {
  const picture = new Image();
  picture.src = url;
  await picture.decode();
  return picture;
}

// Drawing it again leaves out the place and date a phone puts in its photos.
export function shrink(picture, width, height, most = MOST) {
  const scale = Math.min(1, most / Math.max(width, height)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';        // see-through parts turn white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const out = canvas.toDataURL('image/jpeg', most === MOST ? 0.85 : 0.7);
  canvas.width = 0;         // phones run out of room for canvases
  return out;
}

export const mapHeight = ({ naturalWidth: w, naturalHeight: h }, { left, top, right, bottom }) => Math.max(8, Math.round((MAP_WIDTH * (bottom - top) * h) / ((right - left) * w)));

export function cut(picture, crop) {
  const { left, top, right, bottom } = crop, w = picture.naturalWidth, h = picture.naturalHeight, canvas = document.createElement('canvas');
  canvas.width = MAP_WIDTH;
  canvas.height = mapHeight(picture, crop);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(picture, left * w, top * h, (right - left) * w, (bottom - top) * h, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}
