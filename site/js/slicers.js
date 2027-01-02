// The settings inside a print file, written the way the printer's own program writes them.
// Everything is the maker's standard 0.2 mm setting, with less where nobody sees it: 4 solid
// layers under the surface instead of 5, and 10 percent filling, laid on every second layer.

const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const TOWER = 222;      // mm from the front left corner, in the corner that layPlates keeps free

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
    return `  <object id="${i + 1}">\n    ${meta('name', item.name)}\n    ${meta('extruder', tool)}\n    <part id="${i + 1}" subtype="normal_part">\n      ${meta('name', item.name)}\n      ${meta('matrix', '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1')}\n      ${meta('extruder', tool)}\n    </part>\n  </object>\n`;
  });
  const plate = `  <plate>\n    ${meta('plater_id', 1)}\n    ${meta('plater_name', name)}\n    ${meta('locked', 'false')}\n${items.map((_, i) => `    <model_instance>\n      ${meta('object_id', i + 1)}\n      ${meta('instance_id', 0)}\n      ${meta('identify_id', 101 + i)}\n    </model_instance>\n`).join('')}  </plate>\n`;
  return {
    metadata: { Application: 'BambuStudio-2.2.4', 'BambuStudio:3mfVersion': '1' },      // the name that every relative of Orca looks for
    files: [['Metadata/project_settings.config', JSON.stringify(project, null, 4)], ['Metadata/model_settings.config', `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${objects.join('')}${plate}</config>\n`]],
  };
}

// PrusaSlicer needs the complete list. vendor/mk4.txt is Prusa's own for the MK4.
// Small parts that could tip over get a brim, a thin flat rim around the foot.
function forMK4({ items, roll }, name, all) {
  const meta = (type, key, value) => `<metadata type="${type}" key="${key}" value="${safe(value)}"/>`;
  const objects = items.map(({ name: part, mesh, box, foot }, i) => {
    const stands = foot ? foot.cells.reduce((n, v) => n + v, 0) * 4 : 1e9, brim = !/^(pin|plate|base)$/.test(part) && (box.max[2] - box.min[2]) ** 2 > 0.16 * stands ? [meta('object', 'brim_type', 'outer_only'), meta('object', 'brim_width', 4)] : [];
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
