// Which roll of filament goes with which color. Any filament works. This only
// helps with picking.

import { guess } from './match.js';
import { $, bars, make, say, swatch } from './page.js';
import { fullName, SPOOLS } from './spools.js';

export function setUpRolls(app) {
  const note = $('roll-note');
  $('roll-form').onsubmit = (e) => {
    e.preventDefault();
    const name = $('roll-name').value.trim(), hex = $('roll-color').value;
    if (!name) { say(note, 'Give the roll a name first.', true); $('roll-name').focus(); return; }
    if (app.derived.all.some((r) => fullName(r).toLowerCase() === name.toLowerCase())) { say(note, `${name} is already in the list.`, true); return; }
    app.rolls.mine.push({ id: `mine-${Date.now().toString(36)}`, brand: '', name, hex, light: guess(hex, SPOOLS), read: false });
    $('roll-name').value = '';
    say(note, `Added ${name}. This browser will remember it.`);
    app.changed();
  };
}

export function drawRolls(app) {
  const { derived, rolls, work } = app;
  $('roll-rows').hidden = work.oneColor;
  $('roll-rows').replaceChildren(...derived.colors.map((c, i) => rollRow(app, c, i)));
  const picked = derived.colors.map((c) => c.roll.id), twice = derived.colors.filter((c, i) => picked.indexOf(c.roll.id) !== i).map((c) => c.name);
  $('same-roll').hidden = work.oneColor || !twice.length;
  $('same-roll').textContent = `Some colors share a roll (${twice.join(', ')}). Pick another roll for one of them if you want them to look different.`;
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
