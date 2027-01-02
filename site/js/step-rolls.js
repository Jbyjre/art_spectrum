// Which roll of filament goes with which color. Any filament works. This only
// helps with picking.

import { hexToLab } from './color.js';
import { guess } from './match.js';
import { $, bars, make, say, swatch } from './page.js';
import { unlike } from './regions.js';
import { fullName, SPOOLS } from './spools.js';

export function setUpRolls(app) {
  const note = $('roll-note');
  $('roll-form').onsubmit = (e) => {
    e.preventDefault();
    const name = $('roll-name').value.trim(), hex = $('roll-color').value;
    if (!name) { say(note, 'Give the roll a name first.', true); $('roll-name').focus(); return; }
    if (app.derived.all.some((r) => fullName(r).toLowerCase() === name.toLowerCase())) { say(note, `${name} is already in the list. Pick it there.`, true); return; }
    app.rolls.mine.push({ id: `mine-${Date.now().toString(36)}`, brand: '', name, hex, light: guess(hex, SPOOLS), read: false });
    $('roll-name').value = '';
    say(note, `Added ${name}. This browser will remember it.`);
    app.changed();
  };
}

const capital = (words) => words[0].toUpperCase() + words.slice(1), list = (words) => `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

export function drawRolls(app) {
  const { derived, rolls, work } = app;
  $('roll-rows').hidden = work.oneColor;
  $('roll-rows').replaceChildren(...derived.colors.map((c, i) => rollRow(app, c, i)));
  // Two greens that differ in the art but would print alike, and colors no roll comes close to.
  const labs = derived.colors.map((c) => hexToLab(c.hex)), twice = derived.colors.filter((c, i) => derived.colors.some((d, j) => j !== i && d.roll === c.roll && unlike(labs[i], labs[j]) > 14)).map((c) => c.name);
  const far = derived.colors.filter((c) => !c.chosen && c.closest[0].away > 0.17 && !twice.includes(c.name));
  $('same-roll').hidden = work.oneColor || (!twice.length && !far.length);
  const alike = !twice.length ? '' : `${capital(list([...new Set(twice)].slice(0, 4)))} share a roll`, off = (verb) => far.slice(0, 4).map((c, i) => `${c.name} ${i ? '' : verb}in ${fullName(c.roll)}`).join(', ');
  $('same-roll').textContent = !far.length ? `${alike}. You can pick other rolls under Filaments.` : !twice.length ? `${capital(off('will print '))}, the closest in the list. You can add a closer roll under Filaments.`
    : `${alike}, and ${off('prints ')}. Change it under Filaments.`;
  $('roll-list').replaceChildren(...derived.all.map((r) => {
    const tick = make('input', { type: 'checkbox', checked: !rolls.off.includes(r.id), onchange: (e) => {
      rolls.off = e.target.checked ? rolls.off.filter((id) => id !== r.id) : [...rolls.off, r.id];
      app.changed();
    } });
    const mine = r.id.startsWith('mine-'), forget = mine && make('button', { type: 'button', className: 'link', textContent: 'Forget', onclick: () => { rolls.mine = rolls.mine.filter((m) => m !== r); app.changed(); } });
    return make('li', {}, make('label', {}, tick, swatch(r.hex), fullName(r)), forget || null);
  }));
}

function rollRow(app, c, i) {
  const { work, derived } = app;
  const pick = make('select', { ariaLabel: `Roll for ${c.name}`, onchange: (e) => { work.colors = work.colors.map((one, n) => (n === i ? { ...one, roll: e.target.value || null } : one)); app.changed(); } });
  pick.append(make('option', { value: '', textContent: c.chosen || c.roll === c.closest[0].spool ? `Closest: ${fullName(c.closest[0].spool)}` : `Closest free: ${fullName(c.roll)}` }));
  for (const roll of new Set([...c.closest.map((o) => o.spool), ...derived.every])) pick.append(make('option', { value: roll.id, textContent: fullName(roll), selected: c.chosen && roll === c.roll }));
  return make('li', { className: 'roll-row' }, make('span', { className: 'what' }, make('b', {}, swatch(c.hex), c.name), bars(c.shares[0])), make('span', { className: 'pick' }, swatch(c.roll.hex), pick));
}
