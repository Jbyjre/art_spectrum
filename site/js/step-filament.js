// Step 3: read each color with the sensor, and see which roll comes closest.

import { Problem } from './bands.js';
import { guess, hexOf, shares } from './match.js';
import { bars, drawLace, make, say, swatch, $ } from './page.js';
import { apart, leaky, levelOf, middle, objection, paperDone, PLACES } from './scan.js';
import { canConnect, Sensor } from './sensor.js';
import { fullName, SPOOLS } from './spools.js';
import { placesToTouch } from './stage-photo.js';

let sensor = null, busy = false, chosen = null, lamp = {};
const history = [];             // the lists that got the latest touches, for undo
const PLACE = ['on the left', 'in the middle', 'on the right'];

// What to touch next: the papers first, then the chosen color, then any without readings.
export function nextTouch({ work }) {
  const { white, black } = work.paper;
  if (white.length < PLACES) return { what: 'white', at: white.length };
  if (black.length < PLACES) return { what: 'black', at: black.length };
  const open = (i) => work.colors[i] && work.colors[i].touches.length < PLACES;
  const color = open(chosen) ? chosen : work.colors.findIndex((_, i) => open(i));
  return color < 0 ? null : { what: 'color', color, at: work.colors[color].touches.length };
}

export function placesFor(app) {
  const next = nextTouch(app);
  if (!sensor?.connected || next?.what !== 'color' || !app.derived.map) return {};
  return { only: next.color, places: placesToTouch(app.derived.map, next.color), at: next.at };
}

export function setUpFilament(app) {
  const note = $('read-note');
  // One reading at a time. `then` gets the reply, or the person gets the reason.
  const read = async (light, what, then, where = note) => {
    if (busy) return;
    busy = true;
    say(where, 'Reading. Hold still.');
    app.draw();
    try {
      const reply = await sensor.read(light), problem = objection(reply, what);
      if (problem) throw new Problem(problem);
      say(where, then(reply) || 'Got it.');
    } catch (problem) {
      app.explain(where, problem);
    }
    busy = false;
    app.changed();
  };

  const touch = () => {
    const next = nextTouch(app);
    if (!next || !sensor?.connected) return;
    read(true, next.what, (reply) => {
      const row = { counts: reply.counts, gain: reply.gain }, { work } = app;
      if (next.what !== 'color') {
        work.paper[next.what].push(row);
        history.push(work.paper[next.what]);
        if (next.what === 'black' && work.paper.black.length === PLACES) levelOf(work.paper.white[0], work.paper);
        return '';
      }
      work.colors[next.color].touches.push({ ...row, level: levelOf(row, work.paper) });
      history.push(work.colors[next.color].touches);
      return leaky(reply, next.what) ? 'Got it. Some room light came in, and it was subtracted.' : '';
    });
  };

  $('connect').onclick = async () => {
    if (sensor?.connected) { await sensor.close(); app.draw(); return; }
    say(note, 'Connecting');
    sensor = new Sensor({ onDrop: () => { say(note, 'The Pico was unplugged. Your readings are saved.', true); app.draw(); } });
    try {
      await sensor.connect();
      say(note, 'Connected.');
    } catch (problem) {
      app.explain(note, problem);
    }
    app.draw();
  };
  $('read').onclick = touch;
  $('undo').onclick = () => {
    history.pop()?.pop();
    say(note, 'Took back the last touch.');
    app.changed();
  };
  $('paper-again').onclick = () => { app.work.paper = { white: [], black: [] }; say(note, ''); app.changed(); };
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || app.step !== 'filament' || /^(INPUT|SELECT|TEXTAREA|BUTTON|SUMMARY)$/.test(e.target.tagName) || !sensor?.connected) return;
    e.preventDefault();
    touch();
  });

  // My rolls
  let held = null;
  const addNote = $('roll-note');
  $('roll-read').onclick = () => read(true, 'roll', (reply) => {
    held = levelOf(reply, app.work.paper);
    $('roll-color').value = hexOf(held);
    return 'Read it. Give it a name and add it.';
  }, addNote);
  $('roll-color').oninput = () => { held = null; };
  $('roll-form').onsubmit = (e) => {
    e.preventDefault();
    const name = $('roll-name').value.trim(), hex = $('roll-color').value;
    if (!name) { say(addNote, 'Give the roll a name first.', true); $('roll-name').focus(); return; }
    app.rolls.mine.push({ id: `mine-${Date.now().toString(36)}`, brand: '', name, hex, light: held || guess(hex, SPOOLS), read: !!held });
    held = null;
    $('roll-name').value = '';
    say(addNote, `Added ${name}. This browser will remember it.`);
    app.changed();
  };

  for (const side of ['on', 'off']) {
    $(`lamp-${side}`).onclick = () => read(true, 'lamp', (reply) => {
      lamp[side] = { shares: shares(reply.counts.map((c) => c / reply.gain)), room: reply.room };
      return '';
    }, $('lamp-note'));
  }
  $('to-shape').onclick = () => app.go('shape');
}

export function drawFilamentStep(app) {
  const { work, derived, rolls } = app, on = !!sensor?.connected, next = nextTouch(app);
  $('connect').textContent = on ? 'Disconnect' : 'Connect the sensor';
  $('connect').classList.toggle('quiet', on);
  $('connect').disabled = !canConnect();
  $('no-serial').hidden = canConnect();
  $('read').hidden = !on || !next;
  $('read').disabled = busy;
  $('undo').hidden = !on || !history.at(-1)?.length;
  $('paper-again').hidden = !on || !paperDone(work.paper);
  $('read-what').textContent = !on ? 'No sensor? Go on with guesses from the photo and read the colors later.'
    : !next ? 'Every color has been read.'
      : next.what === 'color' ? `Touch the ${derived.colors[next.color].name} ${PLACE[next.at]}, at the red number.`
        : `Touch the ${next.what} paper, place ${next.at + 1} of ${PLACES}.`;

  $('color-rows').replaceChildren(...derived.colors.map((c, i) => colorRow(app, c, i)));
  const picked = derived.colors.map((c) => c.roll.id), twice = derived.colors.filter((c, i) => picked.indexOf(c.roll.id) !== i).map((c) => c.name);
  $('same-roll').hidden = !twice.length;
  $('same-roll').textContent = `Some colors share a roll (${twice.join(', ')}). Pick another roll for one of them if you want them to look different.`;

  $('roll-list').replaceChildren(...derived.all.map((r) => {
    const tick = make('input', { type: 'checkbox', checked: !rolls.off.includes(r.id), onchange: (e) => {
      rolls.off = e.target.checked ? rolls.off.filter((id) => id !== r.id) : [...rolls.off, r.id];
      app.changed();
    } });
    const mine = r.id.startsWith('mine-'), forget = mine && make('button', { type: 'button', className: 'link', textContent: 'Forget', onclick: () => { rolls.mine = rolls.mine.filter((m) => m !== r); app.changed(); } });
    return make('li', {}, make('label', {}, tick, swatch(r.hex), `${fullName(r)}${mine && !r.read ? ' (color picked by eye)' : ''}`), forget || null);
  }));
  $('roll-read').disabled = !on || busy || !paperDone(work.paper);
  $('lamp-on').disabled = $('lamp-off').disabled = !on || busy;
  $('lamp-result').replaceChildren(...['on', 'off'].filter((s) => lamp[s]).map((s) => make('p', {}, bars(lamp[s].shares), ` Lamp ${s}. ${Math.round(100 * lamp[s].room)}% of the light was the room's, and it was taken out.`)));
  if (lamp.on && lamp.off) $('lamp-result').append(make('p', {}, make('b', { textContent: `The two readings are ${apart(lamp.on.shares, lamp.off.shares).toFixed(1)} apart, out of 100.` })));
}

function colorRow(app, c, i) {
  const { work, derived } = app, touches = work.colors[i].touches, picture = make('canvas', { className: 'lace', width: 72, height: 72 });
  drawLace(picture, c.shares, c.roll.hex);
  const pick = make('select', { ariaLabel: `Roll for ${c.name}`, onchange: (e) => { work.colors[i].roll = e.target.value || null; app.changed(); } });
  pick.append(make('option', { value: '', textContent: `Closest: ${fullName(c.closest[0].spool)}` }));
  if (!c.chosen && c.roll !== c.closest[0].spool) pick.firstChild.textContent = `Closest free: ${fullName(c.roll)}`;
  const rest = new Set(c.closest.map((o) => o.spool));
  derived.every.forEach((r) => rest.add(r));
  for (const roll of rest) pick.append(make('option', { value: roll.id, textContent: fullName(roll), selected: c.chosen && roll === c.roll }));
  const again = touches.length ? make('button', { type: 'button', className: 'link', textContent: 'Read again', onclick: () => { work.colors[i].touches = []; chosen = i; app.changed(); } })
    : make('button', { type: 'button', className: 'link', textContent: 'Read next', hidden: !sensor?.connected, onclick: () => { chosen = i; app.draw(); } });
  return make('li', { className: 'color-row' }, picture,
    make('div', { className: 'what' }, make('b', {}, swatch(c.hex), c.name),
      make('span', { className: touches.length ? 'tag read' : 'tag', textContent: touches.length ? `read ${touches.length} of ${PLACES}` : 'guess' }), again, bars(middle(c.shares))),
    make('div', { className: 'pick' }, swatch(c.roll.hex), pick));
}
