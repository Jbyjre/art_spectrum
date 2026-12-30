// STL, 3MF and ZIP files.

const text = new TextEncoder();

// A closed list of corners and triangles, with corners that round to the same
// place joined into one.
export function triangles(solid) {
  const mesh = solid.getMesh(), n = mesh.numProp, raw = mesh.vertProperties, tri = mesh.triVerts;
  const levels = new Map(), where = new Uint32Array(raw.length / n), points = [];
  for (let i = 0; i < where.length; i++) {
    const [x, y, z] = [0, 1, 2].map((k) => Math.round(raw[i * n + k] * 1e4));
    if (!levels.has(z)) levels.set(z, new Map());
    const level = levels.get(z), key = x * 1e8 + y;
    if (!level.has(key)) { level.set(key, points.length); points.push([x / 1e4, y / 1e4, z / 1e4]); }
    where[i] = level.get(key);
  }
  const faces = [];
  for (let i = 0; i < tri.length; i += 3) {
    const [a, b, c] = [where[tri[i]], where[tri[i + 1]], where[tri[i + 2]]];
    if (a !== b && b !== c && a !== c) faces.push([a, b, c]);
  }
  return { points, faces };
}

// Edges without exactly one partner running the other way. Zero means closed.
export function openEdges({ faces }) {
  const count = new Map();
  for (const f of faces) {
    for (let k = 0; k < 3; k++) {
      const a = f[k], b = f[(k + 1) % 3], key = a < b ? a * 2 ** 26 + b : b * 2 ** 26 + a;
      count.set(key, (count.get(key) || 0) + (a < b ? 1 : -1));
    }
  }
  let open = 0;
  for (const c of count.values()) if (c) open++;
  return open;
}

export function stl({ points, faces }) {
  const out = new DataView(new ArrayBuffer(84 + faces.length * 50));
  text.encode('Art Spectrum').forEach((c, i) => out.setUint8(i, c));
  out.setUint32(80, faces.length, true);
  faces.forEach((f, i) => {
    const [a, b, c] = f.map((v) => points[v]);
    const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const size = Math.hypot(...normal) || 1;
    [normal.map((v) => v / size), a, b, c].flat().forEach((v, k) => out.setFloat32(84 + i * 50 + k * 4, v, true));
  });
  return new Uint8Array(out.buffer);
}

const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// One object with several parts, each on its own filament. Snapmaker Orca,
// OrcaSlicer and Bambu Studio keep the parts lined up.
export async function threeMF({ title, parts, at }) {
  const whole = parts.length + 1, model = [], config = [];
  model.push('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n',
    ` <metadata name="Title">${safe(title)}</metadata>\n <resources>\n`);
  config.push(`<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <object id="${whole}">\n    <metadata key="name" value="${safe(title)}"/>\n    <metadata key="extruder" value="1"/>\n`);
  parts.forEach(({ name, slot, mesh }, i) => {
    model.push(`  <object id="${i + 1}" type="model" name="${safe(name)}">\n   <mesh>\n    <vertices>\n`);
    model.push(mesh.points.map((p) => `<vertex x="${p[0]}" y="${p[1]}" z="${p[2]}"/>`).join('\n'));
    model.push('\n    </vertices>\n    <triangles>\n');
    model.push(mesh.faces.map((f) => `<triangle v1="${f[0]}" v2="${f[1]}" v3="${f[2]}"/>`).join('\n'));
    model.push('\n    </triangles>\n   </mesh>\n  </object>\n');
    config.push(`    <part id="${i + 1}" subtype="normal_part">\n      <metadata key="name" value="${safe(name)}"/>\n      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>\n      <metadata key="extruder" value="${slot}"/>\n    </part>\n`);
  });
  model.push(`  <object id="${whole}" type="model" name="${safe(title)}">\n   <components>\n`,
    ...parts.map((_, i) => `    <component objectid="${i + 1}"/>\n`),
    `   </components>\n  </object>\n </resources>\n <build>\n  <item objectid="${whole}" transform="1 0 0 0 1 0 0 0 1 ${at[0].toFixed(3)} ${at[1].toFixed(3)} 0" printable="1"/>\n </build>\n</model>\n`);
  config.push('  </object>\n</config>\n');
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n</Types>\n'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>\n'],
    ['3D/3dmodel.model', model.join('')],
    ['Metadata/model_settings.config', config.join('')],
  ]);
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function squeeze(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// files: [[name, text or bytes], ...]
export async function zip(files) {
  const chunks = [], index = [], now = new Date();
  const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let offset = 0;
  const push = (list, fields) => {
    const v = new DataView(new ArrayBuffer(fields.reduce((n, [size]) => n + size, 0)));
    let at = 0;
    for (const [size, value] of fields) { size === 2 ? v.setUint16(at, value, true) : v.setUint32(at, value, true); at += size; }
    list.push(new Uint8Array(v.buffer));
    return v.byteLength;
  };
  for (const [name, content] of files) {
    const id = text.encode(name), bytes = typeof content === 'string' ? text.encode(content) : content;
    const packed = await squeeze(bytes), crc = crc32(bytes);
    const about = [[2, 20], [2, 0x0800], [2, 8], [2, 0], [2, day], [4, crc], [4, packed.length], [4, bytes.length], [2, id.length], [2, 0]];
    push(index, [[4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]);
    index.push(id);
    offset += push(chunks, [[4, 0x04034b50], ...about]) + id.length + packed.length;
    chunks.push(id, packed);
  }
  const size = index.reduce((n, c) => n + c.length, 0);
  push(index, [[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]]);
  return new Uint8Array(await new Blob([...chunks, ...index]).arrayBuffer());
}
