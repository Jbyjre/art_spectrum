// Says why a photo won't make a good sculpture, and what to do about it.

// How sharp the sharpest edges are, how light the picture is and how much its colors differ.
export function facts({ w, h, raw }, labels) {
  const [L, A, B] = raw, steps = [], sum = [0, 0, 0], squares = [0, 0, 0];
  let n = 0, white = 0;
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const k = j * w + i;
    // Red beside blue can be equally light, so the color counts too.
    steps.push(Math.hypot(L[k + 1] - L[k - 1], L[k + w] - L[k - w], (A[k + 1] - A[k - 1]) / 2, (A[k + w] - A[k - w]) / 2, (B[k + 1] - B[k - 1]) / 2, (B[k + w] - B[k - w]) / 2) / 2);
    if (labels && labels[k] === 255) continue;
    n++;
    if (L[k] > 98.5) white++;
    [L, A, B].forEach((c, z) => { sum[z] += c[k]; squares[z] += c[k] * c[k]; });
  }
  steps.sort((a, b) => a - b);
  const spread = Math.sqrt(sum.reduce((all, v, z) => all + squares[z] / n - (v / n) ** 2, 0));
  return { sharp: steps[Math.floor(0.999 * steps.length)], light: sum[0] / n, spread, white: white / n, share: n / (w * h) };
}

export function trouble(ready, { labels, shapes }) {
  const { sharp, light, spread, share } = facts(ready, labels);
  if (light < 13) return 'This photo is very dark, and colors that differ in the art look the same in it. Take it again near a window.';
  if (spread < 7 || shapes.length < 2) return 'The colors in this photo are nearly the same, so few shapes stand out. For clay in one color, take the photo with light from one side. You can also draw shapes by hand below.';
  if (sharp < 8.5) return 'This photo is blurry, so the shapes may be off. Hold the phone still, tap the art on its screen to focus, and take it again.';
  if (share < 0.05) return 'The art is very small in this photo. Move closer, or crop to it in step 1.';
  return '';
}
