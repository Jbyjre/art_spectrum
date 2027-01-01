// iPhones and some other phones save photos as HEIC, which only Safari can open by itself.
// Here a free library opens them. It loads when the first one comes, in a helper of its own, so the page keeps working.

import { Problem } from './bands.js';

const MOST = 2400;              // pixels on the long side, more than the page uses

const words = (bytes) => new TextDecoder('latin1').decode(bytes);

// The name can't be trusted: such photos are often called .jpg.
export async function isHeic(file) {
  return /^.{4}ftyp.*(hei[cfmsx]|hev[cmsx]|mif1|msf1)/s.test(words(await file.slice(0, 64).arrayBuffer()));
}

export async function openHeic(file) {
  const bytes = await file.arrayBuffer(), helper = new Worker(new URL('heic.js', import.meta.url), { type: 'module' });
  try {
    return await new Promise((done, fail) => {
      helper.onmessage = ({ data }) => (data.picture ? done(data.picture) : fail(new Problem(data.problem)));
      helper.onerror = () => fail(new Problem(NO_HELP));
      helper.postMessage(bytes, [bytes]);
    });
  } finally {
    helper.terminate();
  }
}

const NO_HELP = "This is a HEIC photo, and the part that opens those didn't load. Check the internet and try again, or save the photo as a JPG.";
const BROKEN = "That HEIC photo won't open. It may be damaged. Try it as a JPG.";

// Phone cameras see stronger reds and greens than a normal picture can hold. The file says so, and the browser turns them into normal ones.
export function strongColors(bytes) {
  const text = words(bytes.subarray(0, 1 << 17));
  return [...text.matchAll(/colr(nclx|prof)/g)].some(({ 1: kind, index: i }) => (kind === 'nclx' ? bytes[i + 8] * 256 + bytes[i + 9] === 12 : text.slice(i + 8, i + 1500).replaceAll('\0', '').includes('Display P3')));
}

async function decode(bytes) {
  let library;
  try { library = (await import('../vendor/heif.mjs')).default(); } catch { throw new Problem(NO_HELP); }
  const all = new library.HeifDecoder().decode(bytes), image = all.find((i) => i.is_primary()) || all[0];
  if (!image) throw new Problem(BROKEN);
  const width = image.get_width(), height = image.get_height();
  const shown = await new Promise((done) => image.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, done));
  if (!shown) throw new Problem(BROKEN);
  const pixels = new ImageData(shown.data, width, height, strongColors(bytes) ? { colorSpace: 'display-p3' } : {}), size = Math.min(1, MOST / Math.max(width, height));
  return createImageBitmap(pixels, { resizeWidth: Math.round(width * size), resizeHeight: Math.round(height * size), resizeQuality: 'high' });
}

if (typeof WorkerGlobalScope !== 'undefined') {
  self.onmessage = async ({ data }) => {
    try {
      const picture = await decode(new Uint8Array(data));
      self.postMessage({ picture }, [picture]);
    } catch (problem) {
      console.error(problem);
      self.postMessage({ problem: problem instanceof Problem ? problem.message : BROKEN });
    }
  };
}
