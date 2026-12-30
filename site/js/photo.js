// Opening a photo and cutting out the part with the art.

import { Problem } from './bands.js';
import { MAP_WIDTH } from './colormap.js';

const MOST = 1200;              // pixels on the long side, plenty to tap on

export async function openPhoto(file) {
  let picture;
  try {
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Problem(/\.hei[cf]$/i.test(file.name) ? "This browser can't open iPhone HEIC photos. Save it as a JPG and choose that." : "That file won't open as a picture. Try a JPG or PNG.");
  }
  return shrink(picture, picture.width, picture.height);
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
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export function cut(picture, { left, top, right, bottom }) {
  const w = picture.naturalWidth, h = picture.naturalHeight, canvas = document.createElement('canvas');
  canvas.width = MAP_WIDTH;
  canvas.height = Math.max(8, Math.round((MAP_WIDTH * (bottom - top) * h) / ((right - left) * w)));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(picture, left * w, top * h, (right - left) * w, (bottom - top) * h, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}
