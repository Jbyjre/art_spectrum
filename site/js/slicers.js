// The settings inside a print file, written the way the printer's own program writes them.
// Everything is the maker's standard 0.2 mm setting, with less where nobody sees it: 4 solid
// layers under the surface instead of 5, and 10 percent filling, laid on every second layer.

const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const TOWER = 222;      // mm from the front left corner, in the corner that layPlates keeps free

// How easily a part tips over while it prints. Taller is worse, a bigger and wider foot is better.
// The foot is every triangle that lies on the bed.
export function tips({ mesh: { points, faces }, box: { min, max } }) {
  let [area, x, y, xx, yy, xy] = [0, 0, 0, 0, 0, 0];
  for (const face of faces) {
    const [a, b, c] = face.map((k) => points[k]);
    if (Math.max(a[2], b[2], c[2]) > min[2] + 0.02) continue;
    const size = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2, u = [a, b, c].map((p) => p[0] - min[0]), v = [a, b, c].map((p) => p[1] - min[1]);
    const sum = (p) => p[0] + p[1] + p[2], both = (p, q) => (size / 12) * (p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + sum(p) * sum(q));
    area += size; x += (size / 3) * sum(u); y += (size / 3) * sum(v); xx += both(u, u); yy += both(v, v); xy += both(u, v);
  }
  if (!area) return 0;
  x /= area; y /= area; xx = xx / area - x * x; yy = yy / area - y * y; xy = xy / area - x * y;
  const narrow = Math.sqrt(12 * Math.max(0.01, (xx + yy) / 2 - Math.hypot((xx - yy) / 2, xy)));      // mm, the short way across
  return (1000 * (max[2] - min[2])) / (area * narrow);
}
// From here on PrusaSlicer warns. Such a part gets a brim, a thin flat rim around its foot. Parts lie
// 6 mm apart, so two rims of 3 mm fit in between. The pins, the plate and the base lie flat.
const brimFor = (item) => (!/^(pin|plate|base)$/.test(item.name) && tips(item) > 1.2 ? [['brim_type', 'outer_only'], ['brim_width', 3]] : []);

// Snapmaker Orca fills in whatever isn't named here from its own U1 settings.
function forU1({ items, heads, rolls }, name) {
  const each = (value) => heads.map((roll) => (typeof value === 'function' ? value(roll) : value));
  const less = { top_shell_layers: '4', top_shell_thickness: '0.7', sparse_infill_density: '10%', infill_combination: '1', exclude_object: '1', enable_prime_tower: rolls.length > 1 ? '1' : '0' };
  const project = {
    from: 'project', name: 'project_settings', version: '02.02.04.00', printer_technology: 'FFF',
    printer_settings_id: 'Snapmaker U1 (0.4 nozzle)', printer_model: 'Snapmaker U1', printer_variant: '0.4', nozzle_diameter: each('0.4'), curr_bed_type: 'Textured PEI Plate',
    print_settings_id: '0.20 Standard @Snapmaker U1 (0.4 nozzle)', layer_height: '0.2', ...less, wipe_tower_x: [`${TOWER}`], wipe_tower_y: [`${TOWER}`],
    filament_settings_id: each('Snapmaker PLA Basic @U1'), filament_type: each('PLA'), filament_diameter: each('1.75'), filament_colour: each((roll) => (roll?.hex || '#ffffff').toUpperCase()),
    different_settings_to_system: [Object.keys(less).sort().join(';'), ...each(''), ''],
  };
  const meta = (key, value) => `<metadata key="${key}" value="${safe(value)}"/>`;
  const objects = items.map((item, i) => {
    const tool = heads.indexOf(item.roll) + 1;
    return `  <object id="${i + 1}">\n    ${[['name', item.name], ['extruder', tool], ...brimFor(item)].map((one) => meta(...one)).join('\n    ')}\n    <part id="${i + 1}" subtype="normal_part">\n      ${meta('name', item.name)}\n      ${meta('matrix', '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1')}\n      ${meta('extruder', tool)}\n    </part>\n  </object>\n`;
  });
  const plate = `  <plate>\n    ${meta('plater_id', 1)}\n    ${meta('plater_name', name)}\n    ${meta('locked', 'false')}\n${items.map((_, i) => `    <model_instance>\n      ${meta('object_id', i + 1)}\n      ${meta('instance_id', 0)}\n      ${meta('identify_id', 101 + i)}\n    </model_instance>\n`).join('')}  </plate>\n`;
  return {
    metadata: { Application: 'BambuStudio-2.2.4', 'BambuStudio:3mfVersion': '1' },      // the name that every relative of Orca looks for
    files: [['Metadata/project_settings.config', JSON.stringify(project, null, 4)], ['Metadata/model_settings.config', `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${objects.join('')}${plate}</config>\n`]],
  };
}

// PrusaSlicer needs the complete list. vendor/mk4.txt is Prusa's own for the MK4.
function forMK4({ items, roll }, name, all) {
  const meta = (type, key, value) => `<metadata type="${type}" key="${key}" value="${safe(value)}"/>`;
  const objects = items.map((item, i) => {
    const { name: part, mesh } = item, brim = brimFor(item).map((one) => meta('object', ...one));
    return ` <object id="${i + 1}" instances_count="1">\n  ${[meta('object', 'name', part), ...brim].join('\n  ')}\n  <volume firstid="0" lastid="${mesh.faces.length - 1}">\n   ${[meta('volume', 'name', part), meta('volume', 'volume_type', 'ModelPart')].join('\n   ')}\n  </volume>\n </object>\n`;
  });
  return {
    metadata: { 'slic3rpe:Version3mf': '1' },
    files: [['Metadata/Slic3r_PE.config', `; made by Art Spectrum from Prusa's own settings\n${all.trim().replace(/^; filament_colour = .*$/m, `; filament_colour = ${(roll?.hex || '#ffffff').toUpperCase()}`)}\n`],
      ['Metadata/Slic3r_PE_model.config', `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${objects.join('')}</config>\n`]],
  };
}

// `settings` is the text of vendor/mk4.txt. Other printers get the shapes alone.
export function settingsFor(plate, name, settings) {
  if (plate.printer === 'u1') return forU1(plate, name);
  return plate.printer === 'mk4' && settings ? forMK4(plate, name, settings) : { metadata: {}, files: [] };
}
