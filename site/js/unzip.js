// Opens a .zip with photos in it. Google Photos gives one when somebody downloads more
// than one photo.

import { Problem } from './bands.js';

const PICTURE = /\.(jpe?g|png|hei[cf]|webp|avif|gif|bmp|svg)$/i;

// The pictures inside, or only the project when it is a download from this page. Each one
// is unpacked when its turn comes, so a big .zip never fills the memory.
export async function unzip(file) {
  const broken = () => new Problem("That .zip is damaged or only half downloaded. Download it again, or unpack it and choose the photos."), from = Math.max(0, file.size - 66000);
  const end = new DataView(await file.slice(from).arrayBuffer());
  let at = end.byteLength - 22;
  while (at >= 0 && end.getUint32(at, true) !== 0x06054b50) at--;
  if (at < 0) throw broken();
  const long = end.getUint32(at + 12, true), start = end.getUint32(at + 16, true), list = new DataView(await file.slice(start, start + long).arrayBuffer()), all = [];
  for (let p = 0; p + 46 <= list.byteLength && list.getUint32(p, true) === 0x02014b50;) {
    const [how, size, name, more, words, where] = [list.getUint16(p + 10, true), list.getUint32(p + 20, true), list.getUint16(p + 28, true), list.getUint16(p + 30, true), list.getUint16(p + 32, true), list.getUint32(p + 42, true)];
    all.push({ path: new TextDecoder().decode(new Uint8Array(list.buffer, p + 46, name)), how, size, where });
    p += 46 + name + more + words;
  }
  if (!all.length) throw broken();
  const plain = all.filter(({ path }) => !/(^|\/)(__MACOSX\/|\.)/.test(path)), project = plain.filter(({ path }) => /(^|\/)project\.json$/.test(path)), found = project.length ? project : plain.filter(({ path }) => PICTURE.test(path));
  if (!found.length) throw new Problem('That .zip has no photos in it. Choose the photos themselves.');
  return found.map(({ path, how, size, where }) => {
    const name = path.split('/').pop();
    return { name, open: async () => {
      const head = new DataView(await file.slice(where, where + 30).arrayBuffer());
      if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50 || ![0, 8].includes(how)) throw broken();
      const begin = where + 30 + head.getUint16(26, true) + head.getUint16(28, true), part = file.slice(begin, begin + size);
      try { return new File([how ? await new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob() : part], name); } catch { throw broken(); }
    } };
  });
}
