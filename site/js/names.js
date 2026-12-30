// A plain name for a color, for labels and the parts list.

import { toLinear, toOklab } from './color.js';

const HUES = [[20, 'pink'], [45, 'red'], [75, 'orange'], [112, 'yellow'], [160, 'green'], [205, 'teal'], [275, 'blue'], [315, 'purple'], [360, 'pink']];

export function nameColor(hex) {
  const [l, a, b] = toOklab(toLinear(hex)), strength = Math.hypot(a, b), hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  if (l < 0.25) return 'black';
  if (strength < 0.028) return l > 0.9 ? 'white' : l > 0.72 ? 'light gray' : l > 0.45 ? 'gray' : 'dark gray';
  if (hue > 35 && hue < 100 && strength < 0.13 && l < 0.62) return l < 0.42 ? 'dark brown' : 'brown';
  if (hue > 35 && hue < 105 && strength < 0.09) return 'tan';
  const name = HUES.find(([to]) => hue < to)[1];
  return l < 0.42 ? `dark ${name}` : l > 0.76 && name !== 'yellow' ? `light ${name}` : name;
}

// The same names, with a number where two would be alike.
export function nameAll(hexes) {
  const names = hexes.map((h) => (h ? nameColor(h) : 'color')), seen = {};
  return names.map((n) => (names.filter((m) => m === n).length > 1 ? `${n} ${(seen[n] = (seen[n] || 0) + 1)}` : n));
}
