// Finds the art in a photo and the shapes in the art. What it finds goes into the work.

import { cut } from './photo.js';
import { pack } from './shapemap.js';
import { freshColor } from './store.js';

// What the search depends on. When this changes, it has to be done again.
export const seeking = ({ crop, how, ring, set }) => JSON.stringify([crop, how, ring, set.blobs]);

const ALL = { left: 0, top: 0, right: 1, bottom: 1 };
const BLIND = "The part that spots the art didn't load, so the page used everything in the photo. Draw around your art in step 1, or check the internet and press Find them again in step 2.";

// `ask` passes the job to a helper. With `zoom` the page may crop to the piece by itself, and
// `closer` hears about that first. `stale` says that nobody waits for the answer any more.
export async function seek(work, image, ask, { zoom = !work.found, closer = () => {}, stale = () => false } = {}) {
  const view = { ...work }, look = (more) => {
    const picture = (crop) => { const { width, height, data } = cut(image, crop); return { width, height, data }; }, { how, ring, set, near, crop, crop: { left, top, right, bottom } } = view;
    // When the page zoomed in by itself, the whole photo goes along.
    return ask('find', { picture: picture(crop), wide: near ? { picture: picture(ALL), box: crop } : null, how, ring: ring && ring.map(({ x, y }) => ({ x: (x - left) / (right - left), y: (y - top) / (bottom - top) })), most: set.blobs, ...more }, { stale });
  };
  let found = await look({ zoom });
  if (!found || stale()) return null;
  const { sure = found.sure, closer: box } = found;
  if (box) {
    const { left, top, right, bottom } = view.crop, x = (v) => left + v * (right - left), y = (v) => top + v * (bottom - top);
    const near = { crop: { left: x(box.left), top: y(box.top), right: x(box.right), bottom: y(box.bottom) }, how: 'piece', near: true };
    Object.assign(view, near);
    closer(near);
    found = await look();
    if (!found || stale()) return null;
  }
  const { crop, how, near } = view;
  return { crop, how, near, map: pack(found), colors: found.shapes.map(() => freshColor()), lost: found.lost, looks: found.shapes.map(({ hex, share }) => ({ hex, share: +(share || 0).toFixed(4) })), helped: false, found: seeking(view), kept: found.how, sure, advice: found.blind ? BLIND : found.trouble };
}
