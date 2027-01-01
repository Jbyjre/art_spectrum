// Says why a photo won't make a good sculpture, and what to do about it.

const OUT = 255;

// How sharp the sharpest edges are, how light the art is, how much its colors differ and how
// much of the photo it spans. On a drawing the empty paper counts as well, or a pen on white
// paper would seem to be a dark photo.
export function facts({ w, h, raw }, labels = null, paper = false) {
  const [L, A, B] = raw, steps = [], sum = [0, 0, 0], squares = [0, 0, 0];
  let n = 0, left = w, right = w, top = h, bottom = h;
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const k = j * w + i;
    // Red beside blue can be equally light, so the color counts too.
    steps.push(Math.hypot(L[k + 1] - L[k - 1], L[k + w] - L[k - w], (A[k + 1] - A[k - 1]) / 2, (A[k + w] - A[k - w]) / 2, (B[k + 1] - B[k - 1]) / 2, (B[k + w] - B[k - w]) / 2) / 2);
    const art = !labels || labels[k] !== OUT;
    if (art) { [right, bottom] = left === w ? [i, j] : [Math.max(right, i), j]; left = Math.min(left, i); top = Math.min(top, j); }
    if (!art && !paper) continue;
    n++;
    [L, A, B].forEach((c, z) => { sum[z] += c[k]; squares[z] += c[k] * c[k]; });
  }
  steps.sort((a, b) => a - b);
  const spread = n ? Math.sqrt(Math.max(0, sum.reduce((all, v, z) => all + squares[z] / n - (v / n) ** 2, 0))) : 0;
  return { sharp: steps[Math.floor(0.999 * steps.length)], light: n ? sum[0] / n : 100, spread, share: ((right - left) * (bottom - top)) / (w * h) };
}

export function trouble(ready, { labels, how }) {
  const { sharp, light, spread, share } = facts(ready, labels, how === 'whole');
  if (light < 13) return 'The art is very dark in this photo, so colors that differ look the same. Take it again near a window.';
  if (spread < 7) return 'The colors in this photo are nearly the same, so few shapes stand out. For clay in one color, take the photo with light from one side. You can also draw shapes yourself in step 2, under Fix the shapes.';
  if (sharp < 8.5) return 'This photo is blurry, so the shapes may be off. Hold the phone still, tap the art on its screen to focus, and take it again.';
  if (share < 0.05) return 'The art is very small in this photo. Move closer, or crop to it in step 1.';
  return '';
}
