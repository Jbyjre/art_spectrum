// Triangles ready to draw: three corners each, with a direction for shading.

const CREASE = Math.cos((38 * Math.PI) / 180);

export function shaded({ points, faces }) {
  const normal = new Float32Array(faces.length * 3), around = Array.from(points, () => []);
  faces.forEach((f, i) => {
    const [a, b, c] = f.map((v) => points[v]);
    const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    normal.set([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], 3 * i);
    f.forEach((v) => around[v].push(i));
  });
  const size = (i) => Math.hypot(normal[3 * i], normal[3 * i + 1], normal[3 * i + 2]) || 1;
  const out = new Float32Array(faces.length * 18);
  let at = 0;
  faces.forEach((f, i) => {
    const mine = size(i);
    for (const v of f) {
      let x = 0, y = 0, z = 0;
      for (const j of around[v]) {
        const [p, q, r] = [normal[3 * j], normal[3 * j + 1], normal[3 * j + 2]];
        if (p * normal[3 * i] + q * normal[3 * i + 1] + r * normal[3 * i + 2] >= CREASE * mine * size(j)) { x += p; y += q; z += r; }
      }
      const long = Math.hypot(x, y, z) || 1;
      out.set(points[v], at);
      out[at + 3] = x / long; out[at + 4] = y / long; out[at + 5] = z / long;
      at += 6;
    }
  });
  return out;
}
