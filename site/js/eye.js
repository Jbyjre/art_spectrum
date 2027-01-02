// Sees which part of a photo is the art. Two small trained networks look at the photo
// right here in the browser, so it never leaves the device. U2-Net-p spots the art, and
// Depth Anything says how far away everything is.

const SIZE = 320, MEAN = [0.485, 0.456, 0.406], SPREAD = [0.229, 0.224, 0.225];
const SQUARE = 14, SQUARES = 432;         // the depth network looks at squares of 14 pixels, this many of them
const vendor = (name) => new URL(`../vendor/${name}`, import.meta.url);

// A browser lends a page more than one core when the site asks for it in its headers (site/_headers).
const cores = () => (globalThis.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1);

const opening = new Map();
function network(name) {
  if (!opening.has(name)) { const one = open(name); opening.set(name, one); one.catch(() => opening.delete(name)); }
  return opening.get(name);
}
async function open(name) {
  const ort = await import('../vendor/ort.wasm.min.mjs');
  Object.assign(ort.env.wasm, { numThreads: cores(), wasmPaths: vendor('').href });
  const answer = await fetch(vendor(name));
  if (!answer.ok) throw new Error('The art finder did not load.');
  return { ort, session: await ort.InferenceSession.create(new Uint8Array(await answer.arrayBuffer()), { executionProviders: ['wasm'] }) };
}
// Loads the networks ahead of time, so they are there when the internet drops.
export const warmUp = () => network('art.onnx').then(() => network('depth.onnx')).catch(() => {});

// The picture in the size the network wants, as it was taught: every color from 0 to `most`.
export function squeezed({ width: w, height: h, data }, W = SIZE, H = SIZE, most = 0) {
  const out = new Float32Array(3 * W * H);
  if (!most) for (let k = 0; k < data.length; k += 4) most = Math.max(most, 1, data[k], data[k + 1], data[k + 2]);
  for (let j = 0; j < H; j++) {
    const y = Math.max(0, Math.min(h - 1, ((j + 0.5) * h) / H - 0.5)), y0 = Math.floor(y), y1 = Math.min(h - 1, y0 + 1), fy = y - y0;
    for (let i = 0; i < W; i++) {
      const x = Math.max(0, Math.min(w - 1, ((i + 0.5) * w) / W - 0.5)), x0 = Math.floor(x), x1 = Math.min(w - 1, x0 + 1), fx = x - x0;
      for (let c = 0; c < 3; c++) {
        const at = (a, b) => data[4 * (b * w + a) + c], v = (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
        out[c * W * H + j * W + i] = (v / most - MEAN[c]) / SPREAD[c];
      }
    }
  }
  return out;
}

// The network can miss a gray clay mountain on a gray table in one photo and find it in
// the mirror image of it. So it looks twice, and the average of both counts. `both` is
// what it saw each time.
export async function twice(picture, first, see) {
  const { width: w, height: h, data } = picture, turned = new Uint8ClampedArray(data.length);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let c = 0, k = 4 * (j * w + i), m = 4 * (j * w + w - 1 - i); c < 4; c++) turned[k + c] = data[m + c];
  const { look } = await see({ width: w, height: h, data: turned }), other = first.look.map((_, k) => look[k - (k % SIZE) + SIZE - 1 - (k % SIZE)]);
  return { ...first, look: first.look.map((v, k) => (v + other[k]) / 2), both: first.look.map((v, k) => Math.min(v, other[k])) };
}

// `look` says for a 320 by 320 grid how much each spot belongs to the art, from 0
// to 1. `whole` is above 0 when the art fills the photo, and below when it is a
// piece in a room. Close to 0 means it isn't sure.
export async function artIn(picture, opened = null) {
  const { ort, session } = await (opened || network('art.onnx')), [name] = session.inputNames;
  const answer = await session.run({ [name]: new ort.Tensor('float32', squeezed(picture), [1, 3, SIZE, SIZE]) }), [look, whole] = session.outputNames.map((n) => answer[n].data);
  return { look: Float32Array.from(look), whole: whole[0] };
}

// How close everything in the picture is. Only the order and the jumps mean something, the
// numbers have no unit. Bigger is closer.
export async function deepIn(picture, opened = null) {
  const { ort, session } = await (opened || network('depth.onnx')), scale = Math.sqrt((SQUARES * SQUARE ** 2) / (picture.width * picture.height)), [width, height] = [picture.width, picture.height].map((v) => Math.max(4, Math.round((v * scale) / SQUARE)) * SQUARE);
  const answer = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', squeezed(picture, width, height, 255), [1, 3, height, width]) });
  return { width, height, data: Float32Array.from(answer[session.outputNames[0]].data) };
}
