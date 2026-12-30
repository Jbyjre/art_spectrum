// Copies the sensor's program onto the Pico's drive.

import { Problem } from './bands.js';
import { zip } from './files3d.js';
import { give } from './page.js';

const FILES = ['code.py', 'lib/adafruit_as7341.mpy', 'lib/adafruit_bus_device/__init__.py', 'lib/adafruit_bus_device/i2c_device.mpy',
  'lib/adafruit_register/__init__.mpy', 'lib/adafruit_register/i2c_bit.mpy', 'lib/adafruit_register/i2c_bits.mpy', 'lib/adafruit_register/i2c_struct.mpy', 'lib-license.txt'];
const ZIPPED = "I saved pico.zip. Unzip it and drag what's inside onto CIRCUITPY.";

async function programFiles() {
  return Promise.all(FILES.map(async (path) => {
    const got = await fetch(`pico/${path}`).catch(() => null);
    if (!got?.ok) throw new Problem("Couldn't fetch the program. Check your internet and try again.");
    return [path, new Uint8Array(await got.arrayBuffer())];
  }));
}

async function write(folder, name, bytes) {
  const out = await (await folder.getFileHandle(name, { create: true })).createWritable();
  await out.write(bytes);
  await out.close();
}

// Returns what to tell the person, or nothing if they changed their mind.
export async function install(tell, justZip) {
  const files = await programFiles();
  if (justZip || !window.showDirectoryPicker) {
    give('pico.zip', await zip(files), 'application/zip');
    return justZip ? ZIPPED : `This browser can't write to the drive itself. ${ZIPPED}`;
  }
  const drive = await window.showDirectoryPicker({ id: 'circuitpy', mode: 'readwrite' }).catch(() => null);
  if (!drive) return '';
  const names = [];
  for await (const name of drive.keys()) names.push(name);
  if (!names.includes('boot_out.txt')) throw new Problem("That isn't the CIRCUITPY drive. Pick the drive called CIRCUITPY, which has a file named boot_out.txt.");
  if (names.includes('code.py')) {
    if (!confirm('This replaces code.py on the Pico. The old one is kept beside it as code-before.txt. Go on?')) return '';
    await write(drive, 'code-before.txt', await (await (await drive.getFileHandle('code.py')).getFile()).arrayBuffer());
  }
  // The program goes last, so the Pico never starts it before its libraries are there.
  for (const [path, bytes] of [...files.slice(1), files[0]]) {
    tell(`Copying ${path}`);
    let folder = drive;
    const way = path.split('/');
    for (const name of way.slice(0, -1)) folder = await folder.getDirectoryHandle(name, { create: true });
    await write(folder, way.at(-1), bytes);
  }
  return 'Done. Go to step 3 and connect the sensor.';
}
