// What the page remembers: the piece being worked on, and the rolls someone added.

import { Problem } from './bands.js';
import { START } from './sculpture.js';

const WORK = 'art-spectrum-work', ROLLS = 'art-spectrum-rolls', VERSION = 1;

// Taps and the crop go from 0 to 1 across the whole photo.
export const fresh = () => ({
  version: VERSION, title: '', photo: null, example: false, crop: { left: 0, top: 0, right: 1, bottom: 1 }, smooth: 2,
  colors: [], outs: [], paper: { white: [], black: [] }, set: { ...START }, printer: 'u1', baseRoll: 'black', oneColor: false,
});
export const freshColor = (tap) => ({ taps: [tap], roll: null, touches: [] });
export const noRolls = () => ({ mine: [], off: [] });

function kept(key, otherwise) {
  try {
    return JSON.parse(localStorage.getItem(key)) || otherwise;
  } catch {
    return otherwise;           // private windows and blocked storage
  }
}
function keep(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadWork() {
  const work = kept(WORK, null);
  return work?.version === VERSION ? { ...fresh(), ...work, set: { ...START, ...work.set } } : fresh();
}
export const saveWork = (work) => keep(WORK, work);
export const loadRolls = () => ({ ...noRolls(), ...kept(ROLLS, {}) });
export const saveRolls = (rolls) => keep(ROLLS, rolls);

export const toFile = (work, rolls) => JSON.stringify({ kind: 'art-spectrum', ...work, rolls: rolls.mine }, null, 1);

export function fromFile(text, name) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Problem(`${name} isn't a project saved from this page.`); }
  if (file?.kind !== 'art-spectrum' || !Array.isArray(file.colors) || typeof file.photo !== 'string') throw new Problem(`${name} isn't a project saved from this page.`);
  if (file.version !== VERSION) throw new Problem(`${name} was saved by a different version of this page.`);
  const { kind, rolls = [], ...work } = file;
  return { work: { ...fresh(), ...work, set: { ...START, ...work.set } }, rolls };
}
