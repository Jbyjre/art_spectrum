// Triangles ready to draw: three corners each, with a direction for shading.

const CREASE = Math.cos((38 * Math.PI) / 180);

// The same for a fresh skin, quick enough to redo many times a second.
export function shadedSkin({ position, triangle }) {
  const count = triangle.length / 3, face = new Float32Array(3 * count), sum = new Float32Array(position.length), out = new Float32Array(6 * triangle.length);
  for (let i = 0; i < count; i++) {
    const [a, b, c] = [3 * triangle[3 * i], 3 * triangle[3 * i + 1], 3 * triangle[3 * i + 2]];
    const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2];
    const wx = position[c] - position[a], wy = position[c + 1] - position[a + 1], wz = position[c + 2] - position[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
    face[3 * i] = x; face[3 * i + 1] = y; face[3 * i + 2] = z;
    for (const v of [a, b, c]) { sum[v] += x; sum[v + 1] += y; sum[v + 2] += z; }
  }
  for (let i = 0, at = 0; i < count; i++) {
    const x = face[3 * i], y = face[3 * i + 1], z = face[3 * i + 2], mine = Math.hypot(x, y, z) || 1;
    for (let j = 0; j < 3; j++, at += 6) {
      const v = 3 * triangle[3 * i + j], long = Math.hypot(sum[v], sum[v + 1], sum[v + 2]) || 1, smooth = x * sum[v] + y * sum[v + 1] + z * sum[v + 2] > 0.7 * mine * long;
      for (let k = 0; k < 3; k++) { out[at + k] = position[v + k]; out[at + 3 + k] = smooth ? sum[v + k] / long : face[3 * i + k] / mine; }
    }
  }
  return out;
}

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
