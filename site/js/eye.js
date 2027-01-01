// Sees which part of a photo is the art. A small trained network, U2-Net-p, looks
// at the photo right here in the browser, so it never leaves the device.

const SIZE = 320, MEAN = [0.485, 0.456, 0.406], SPREAD = [0.229, 0.224, 0.225];
const vendor = (name) => new URL(`../vendor/${name}`, import.meta.url);

let opening = null;
// Loads the network ahead of time, so it is there when the internet drops.
export const warmUp = () => { opening ||= open(); opening.catch(() => { opening = null; }); };
async function open() {
  const ort = await import('../vendor/ort.wasm.min.mjs');
  Object.assign(ort.env.wasm, { numThreads: 1, wasmPaths: vendor('').href });
  const answer = await fetch(vendor('art.onnx'));
  if (!answer.ok) throw new Error('The art finder did not load.');
  return { ort, session: await ort.InferenceSession.create(new Uint8Array(await answer.arrayBuffer()), { executionProviders: ['wasm'] }) };
}

// The picture squeezed into a square, as the network was taught.
export function squeezed({ width: w, height: h, data }) {
  const out = new Float32Array(3 * SIZE * SIZE);
  let most = 1;
  for (let k = 0; k < data.length; k += 4) most = Math.max(most, data[k], data[k + 1], data[k + 2]);
  for (let j = 0; j < SIZE; j++) {
    const y = Math.max(0, Math.min(h - 1, ((j + 0.5) * h) / SIZE - 0.5)), y0 = Math.floor(y), y1 = Math.min(h - 1, y0 + 1), fy = y - y0;
    for (let i = 0; i < SIZE; i++) {
      const x = Math.max(0, Math.min(w - 1, ((i + 0.5) * w) / SIZE - 0.5)), x0 = Math.floor(x), x1 = Math.min(w - 1, x0 + 1), fx = x - x0;
      for (let c = 0; c < 3; c++) {
        const at = (a, b) => data[4 * (b * w + a) + c], v = (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
        out[c * SIZE * SIZE + j * SIZE + i] = (v / most - MEAN[c]) / SPREAD[c];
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
  if (!opened) warmUp();
  const { ort, session } = await (opened || opening), [name] = session.inputNames;
  const answer = await session.run({ [name]: new ort.Tensor('float32', squeezed(picture), [1, 3, SIZE, SIZE]) }), [look, whole] = session.outputNames.map((n) => answer[n].data);
  return { look: Float32Array.from(look), whole: whole[0] };
}
