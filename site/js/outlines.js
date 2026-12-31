// The blobs as flat shapes in millimeters, for Fusion or any drawing program.

const ring = (points, y) => points.map(([px, py]) => [px, y(py)]);

export function toSVG(parts, hexOf) {
  const shown = parts.filter((p) => p.outline), all = shown.flatMap((p) => p.outline.flat()), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const left = Math.min(...xs), top = Math.max(...ys), wide = Math.max(...xs) - left, tall = top - Math.min(...ys), n = (v) => v.toFixed(3);
  const paths = shown.map((p) => `<path id="part-${p.id}" fill="${hexOf(p)}" fill-rule="evenodd" d="${p.outline.map((o) => `M${ring(o, (y) => top - y).map(([x, y]) => `${n(x - left)} ${n(y)}`).join('L')}Z`).join('')}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(wide)}mm" height="${n(tall)}mm" viewBox="0 0 ${n(wide)} ${n(tall)}">\n${paths.join('\n')}\n</svg>\n`;
}

// The oldest DXF there is (R12), which every program still opens. Each blob is
// closed lines on a layer of its own.
export function toDXF(parts) {
  const out = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  for (const p of parts.filter((q) => q.outline)) {
    const layer = `PART_${p.id}`.toUpperCase();
    for (const points of p.outline) {
      out.push('0', 'POLYLINE', '8', layer, '66', '1', '70', '1', '10', '0', '20', '0', '30', '0');
      for (const [x, y] of points) out.push('0', 'VERTEX', '8', layer, '10', x.toFixed(4), '20', y.toFixed(4), '30', '0');
      out.push('0', 'SEQEND', '8', layer);
    }
  }
  return `${[...out, '0', 'ENDSEC', '0', 'EOF'].join('\r\n')}\r\n`;
}
