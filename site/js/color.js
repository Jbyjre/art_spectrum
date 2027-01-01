// Color conversions.

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gamma = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

const BYTES = Float64Array.from({ length: 256 }, (_, v) => linear(v / 255));
export const toLinearByte = (v) => BYTES[v];
export const toLinear = (hex) => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
export const toHex = (rgb) => '#' + rgb.map((v) => Math.round(255 * gamma(Math.min(1, Math.max(0, v)))).toString(16).padStart(2, '0')).join('');

// CIELAB from bytes 0 to 255. Distances of about 2 are just visible.
export function toLab(r, g, b) {
  const [R, G, B] = [r, g, b].map(toLinearByte);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export const hexToLab = (hex) => toLab(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));

// A color for the 3D view. Dark ones get a little lighter, or the lace in them would not show.
export function lit(hex) {
  const rgb = toLinear(hex).map((v) => v + 0.004), [light] = toOklab(rgb), up = light + 0.4 * Math.max(0, 0.62 - light);
  return toHex(rgb.map((v) => v * (up / light) ** 3));
}

// OKLab from linear red, green and blue.
export function toOklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
