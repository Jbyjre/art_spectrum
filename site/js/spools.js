// Filaments read with the sensor on December 22, 2026, against white paper.

const list = (rows) => rows.map(([id, brand, name, hex, ...light]) => ({ id, brand, name, hex, light }));

export const SPOOLS = list([
  ['R1', 'Bambu Lab', 'Green', '#00a553', 0.175, 0.095, 0.192, 0.447, 0.296, 0.143, 0.088, 0.077],
  ['R4', 'Prusament', 'Pineapple Yellow', '#efd006', 0.524, 0.158, 0.133, 0.393, 0.744, 0.92, 0.917, 0.864],
  ['R5', 'Anycubic', 'Peach', '#ffc196', 0.575, 0.326, 0.281, 0.357, 0.556, 0.906, 1.02, 0.956],
  ['R6', 'Prusament', 'Prusa Orange', '#fe6e31', 0.738, 0.19, 0.141, 0.193, 0.284, 1.386, 2.17, 1.967],
  ['R7', 'Anycubic', 'Bright Red', '#b94547', 0.293, 0.018, 0.037, 0.01, 0.032, 0.43, 1.03, 1.087],
  ['R8', 'Prusament', 'Ms. Pink', '#e34a93', 0.81, 0.523, 0.398, 0.155, 0.175, 1.134, 2.29, 1.923],
  ['M1', 'Elegoo', 'Marble', '#c8c9cc', 0.689, 0.706, 0.681, 0.69, 0.69, 0.699, 0.691, 0.752],
  ['M2', 'Creality', 'White', '#e7e6de', 1.107, 1.004, 1.078, 1.119, 1.169, 1.183, 1.159, 1.102],
  ['M3', 'Anycubic', 'Beige', '#d4b996', 0.414, 0.251, 0.282, 0.394, 0.42, 0.587, 0.638, 0.566],
  ['M4', 'Creality', 'Brown', '#9f523f', 0.079, 0, 0, 0, 0.035, 0.236, 0.29, 0.256],
  ['M5', 'Anycubic', 'Lavender', '#8281c1', 0.13, 0.201, 0.169, 0.109, 0.074, 0.1, 0.131, 0.175],
  ['M6', 'Anycubic', 'Azure Blue', '#0d6db8', 0.284, 0.458, 0.541, 0.413, 0.189, 0.108, 0.092, 0.109],
  ['M7', 'Bambu Lab', 'Blue', '#009ace', 0.363, 0.698, 0.632, 0.403, 0.234, 0.175, 0.158, 0.182],
  ['M8', 'Prusament', 'Royal Blue', '#04518e', 0.105, 0.373, 0.343, 0.105, 0, 0, 0, 0.013],
  ['L6', 'Anycubic', 'Texture Grey', '#75787b', 0.137, 0.193, 0.148, 0.156, 0.152, 0.165, 0.147, 0.116],
]);

// The base, plate, tray and pins are black unless someone picks another roll.
export const BLACK = { id: 'black', brand: '', name: 'Black', hex: '#202326', light: [0.028, 0.028, 0.06, 0.033, 0.03, 0.064, 0.041, 0.04] };

export const fullName = ({ brand, name }) => `${brand} ${name}`.trim();
