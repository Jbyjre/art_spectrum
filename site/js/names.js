// A plain name for a color, for labels and the parts list.

import { toLinear, toOklab } from './color.js';

const HUES = [[20, 'pink'], [45, 'red'], [75, 'orange'], [112, 'yellow'], [160, 'green'], [205, 'teal'], [275, 'blue'], [315, 'purple'], [360, 'pink']];

export function nameColor(hex) {
  const [l, a, b] = toOklab(toLinear(hex)), strength = Math.hypot(a, b), hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  if (l < 0.26) return 'black';
  if (strength < 0.028) return l > 0.9 ? 'white' : l > 0.72 ? 'light gray' : l > 0.45 ? 'gray' : 'dark gray';
  if (hue > 28 && hue < 100 && strength < (hue < 42 ? 0.11 : 0.13) && l < 0.62) return l < 0.42 ? 'dark brown' : 'brown';
  if (hue > 35 && hue < 105 && strength < 0.09) return 'tan';
  if (hue > 98 && hue < 118 && l < 0.66) return 'olive';
  // Bright red-orange is orange, and deep pink with blue in it is purple.
  const name = hue > 36 && hue < 45 && l > 0.66 ? 'orange' : hue >= 315 && hue < 335 && l < 0.66 ? 'purple' : HUES.find(([to]) => hue < to)[1];
  return l < 0.42 ? `dark ${name}` : l > 0.76 && name !== 'yellow' ? `light ${name}` : name;
}

const light = (hex) => toOklab(toLinear(hex))[0];

// The same names for a whole piece. Dark green land and a light green hill should not
// both be "green", so where two differ a lot the name says so. Alike ones get a number.
export function nameAll(hexes) {
  const plain = hexes.map((h) => (h ? nameColor(h) : 'color')), seen = {};
  const names = plain.map((n, i) => {
    if (!hexes[i] || /^(dark|light|black|white)/.test(n)) return n;
    const steps = hexes.filter((_, k) => plain[k] === n).map(light).sort((a, b) => a - b);
    let [wide, middle] = [0.12, 0];
    steps.forEach((v, k) => { if (k && v - steps[k - 1] > wide) { wide = v - steps[k - 1]; middle = (v + steps[k - 1]) / 2; } });
    return middle ? `${light(hexes[i]) < middle ? 'dark' : 'light'} ${n}` : n;
  });
  return names.map((n) => (names.filter((m) => m === n).length > 1 ? `${n} ${(seen[n] = (seen[n] || 0) + 1)}` : n));
}
