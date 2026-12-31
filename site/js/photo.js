// Opening a photo and cutting out the part with the art.

import { Problem } from './bands.js';
import { MAP_WIDTH } from './colormap.js';

const MOST = 1200;              // pixels on the long side, plenty to tap on

export async function openPhoto(file) {
  if (/\.pdf$/i.test(file.name)) throw new Problem("That's a PDF. Take a photo of the art, or save the page as a picture.");
  if (/^(video|audio)\//.test(file.type)) throw new Problem("That's not a picture. Choose a photo of the art.");
  let picture;
  try {
    // Phones save photos sideways with a note about which way is up. This turns them.
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    picture = await asImage(file);
  }
  if (!picture) throw new Problem(/\.hei[cf]$/i.test(file.name) || /hei[cf]/.test(file.type) ? "This browser can't open iPhone HEIC photos. Save it as a JPG and choose that, or open this page in Safari." : "That file won't open as a picture. It may be damaged. Try a JPG or PNG.");
  const width = picture.width || 1000, height = picture.height || 1000;
  if (Math.min(width, height) < 24) throw new Problem(`That picture is only ${width} by ${height} dots, too small to find shapes in. Use a bigger one.`);
  if (blank(picture)) throw new Problem('That picture is empty, one flat color from edge to edge. The file may be damaged. Try another photo.');
  const photo = shrink(picture, width, height);
  picture.close?.();
  const note = Math.max(width, height) < 200 ? `That picture is small, ${width} by ${height} dots, so the outlines will be rough. A bigger one works better.`
    : Math.max(width / height, height / width) > 4 ? 'That photo is very long and narrow. Cropping it to one part gives bigger blobs.' : '';
  return { photo, note };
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
export function shrink(picture, width, height) {
  const scale = Math.min(1, MOST / Math.max(width, height)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';        // see-through parts turn white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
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
