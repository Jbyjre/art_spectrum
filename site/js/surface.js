// The quick test: slide over something smooth, then over the rough art, and
// find out whether the sensor can feel the dips.

import { connectBox } from './connect.js';
import { $, give, lightLine, make, say } from './page.js';
import { slideOf, toCsv } from './readings.js';
import { judge, Watcher } from './rub.js';
import { play } from './sounds.js';

const ENOUGH = 0.15, SOME = 0.07;       // how much less light the dips have to send back
const KINDS = { smooth: 'Smooth', rough: 'Rough' };
const slides = [], readings = [];
let kind = 'smooth', now = null, shown = [];

const watcher = new Watcher({
  landed: () => { now = []; play('down'); draw(); },
  cut: (samples) => { now = null; readings.push(slideOf(samples, { ok: false, words: 'It got cut off.' }, link, { name: kind })); play('again'); say($('said'), 'That slide got cut off, so it was not used. Slide there again.', true); draw(); },
  lifted: (samples) => {
    const said = judge(samples), id = slides.length + 1;
    readings.push(slideOf(samples, said, link, { name: kind }));
    play(said.ok ? 'kept' : 'again');
    slides.push({ id, kind, ...said });
    now = null;
    say($('said'), said.ok ? `Kept slide ${id}. ${said.words}` : said.words, !said.ok);
    if (said.ok && kind === 'smooth' && !slides.some((s) => s.ok && s.kind === 'rough')) kind = 'rough';
    draw();
  },
});

const link = connectBox($('connect'), {
  sample: (s) => {
    watcher.hear(s);
    if (now && s.lit) now.push(watcher.level);
    if (s.n % 4 === 0 && now) { shown = now; requestAnimationFrame(() => lightLine($('line'), shown, 260)); }
  },
  changed: async (l) => {
    if (!l.ready && watcher.down) watcher.drop();
    draw();
    if (l.ready && !l.streaming) { watcher.reset(); await l.go(); draw(); }
  },
});

// One sentence, and what to try when the answer isn't good enough.
export function verdict(list) {
  const good = (k) => list.filter((s) => s.ok && s.kind === k), best = (k) => good(k).reduce((a, b) => (!a || b.swing > a.swing ? b : a), null);
  const rough = best('rough'), smooth = good('smooth').at(-1);
  if (!rough) return null;
  const pc = Math.round(100 * rough.swing), base = smooth ? Math.round(100 * smooth.swing) : null;
  if (smooth && smooth.swing > 0.6 * rough.swing && rough.swing > SOME) return { good: false, words: `Not clear yet. The smooth thing changed the light by ${base}% and the rough one by ${pc}%, which is too close.`, tips: ['Keep the foot flat on the surface the whole way, without tilting it.', 'Pick something smoother and all one color for the smooth slide, like a sheet of white paper on a table.'] };
  if (rough.swing >= ENOUGH) return { good: true, words: `Yes, the dips come through. The light changed by ${pc}%, and ${100 * ENOUGH}% is enough.`, tips: [] };
  const tips = [];
  if (rough.room > 0.4) tips.push(`Room light was ${Math.round(100 * rough.room)}% of what the sensor saw. Turn off the lamp above you, or shade the foot with your hand.`);
  tips.push("Check the height. The foot has to sit right on the clay. If it rides on one tall bump, try a flatter spot.", 'Put the small insert in the foot. It narrows the opening to 5 mm, so the sensor sees smaller dips.', 'Slide slower, about 5 seconds across.');
  return { good: false, words: rough.swing >= SOME ? `Just barely. The light changed by ${pc}%, and ${100 * ENOUGH}% is what the lace needs.` : `Not yet. The light changed by only ${pc}%, and the lace needs ${100 * ENOUGH}%.`, tips };
}

function draw() {
  const ready = link?.ready && !link.trouble;
  $('slide').hidden = !link || link.state === 'off' || link.state === 'opening';
  for (const k of Object.keys(KINDS)) $(k).setAttribute('aria-pressed', k === kind);
  $('todo').textContent = !ready ? 'Waiting for the sensor.' : now ? 'Reading. Lift the foot when you get to the end.'
    : kind === 'smooth' ? 'Set the foot down on something smooth and all one color, like paper on a table. Slide for about 3 seconds, then lift it.' : 'Now the rough gray clay. Set the foot down, slide for about 3 seconds, then lift it.';
  $('hold').textContent = watcher.byHand ? 'Stop' : 'Start by hand';
  $('hold').disabled = !ready;
  const said = verdict(slides);
  $('verdict').hidden = !said;
  if (said) {
    $('answer').textContent = said.words;
    $('answer').classList.toggle('bad', !said.good);
    $('tips').replaceChildren(...said.tips.map((t) => make('li', { textContent: t })));
    $('next').textContent = said.good ? 'You can go on to the sculpture.' : 'Try one of these and slide over the clay again. Each slide is added to the list.';
  }
  $('list').replaceChildren(...slides.map((s) => make('tr', {}, ...[s.id, KINDS[s.kind], s.ok ? `${(100 * s.swing).toFixed(1)}%` : 'not used', s.ok ? `${Math.round(100 * s.room)}%` : '', s.ok ? `${s.long.toFixed(1)} s` : ''].map((t) => make('td', { textContent: t })))));
  $('kept').hidden = !slides.length;
}

for (const k of Object.keys(KINDS)) $(k).onclick = () => { kind = k; draw(); };
$('hold').onclick = () => { watcher.hold(!watcher.byHand); draw(); };
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || /^(BUTTON|INPUT|A)$/.test(e.target.tagName) || !link.ready) return;
  e.preventDefault();
  if (!e.repeat) { watcher.hold(!watcher.byHand); draw(); }
});
$('save').onclick = () => give('sensor-readings.csv', toCsv(readings), 'text/csv');
setInterval(() => {
  if (!link.ready || !link.streaming) return;
  const { rate, lost } = link.pace;
  $('pace').textContent = `${Math.round(rate)} readings a second${lost > 0.02 ? `, ${Math.round(100 * lost)}% lost on the way` : ''}. Light coming back: ${(watcher.level || 0).toFixed(3)}. Room light: ${(watcher.room || 0).toFixed(3)}.`;
}, 400);
draw();
