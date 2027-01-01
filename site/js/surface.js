// The quick test: slide over something smooth, then over the rough art, and
// find out whether the sensor tells them apart.

import { connectBox } from './connect.js';
import { $, give, lightLine, make, say } from './page.js';
import { slideOf, toCsv } from './readings.js';
import { handFrom, judge, laceFrom, Watcher } from './rub.js';
import { play } from './sounds.js';
import { keepHand } from './store.js';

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
    // Step 3 on the main page uses this too.
    if (kind === 'smooth' && handFrom(said)) keepHand(handFrom(said));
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

// How much of a slide counts as rough, next to the last good slide over something smooth.
const roughShare = (slide, hand) => laceFrom(slide, 1, hand).filter((v) => v >= 50).length / slide.rough.length;
// One sentence, and what to try when the answer isn't good enough.
export function verdict(list) {
  const good = (k) => list.filter((s) => s.ok && s.kind === k), smooth = good('smooth').at(-1), hand = smooth ? handFrom(smooth) : null, rough = good('rough').at(-1);
  const hold = 'Stand the sensor up more, like a pencil. Lying flat, it notices every small move of your hand.';
  if (smooth && !hand) return { good: false, words: 'The light jumped a lot on the smooth thing.', tips: [hold, 'Use something smooth, hard and all one color, like a desk or a book cover.'] };
  if (!rough) return null;
  const pc = Math.round(100 * roughShare(rough, hand));
  if (pc >= 50) return { good: true, words: `Yes, it feels the bumps. ${pc}% of that slide counts as rough${smooth ? ', and the smooth one stayed calm' : ''}.`, tips: [] };
  const tips = ['Keep the edge next to the chip on the art the whole way. Hovering above it reads as smooth.', hold, 'Slide for about 3 seconds.'];
  if (rough.room > 0.4) tips.push(`Room light was ${Math.round(100 * rough.room)}% of what the sensor saw. Turn off the lamp above you, or shade the sensor with your hand.`);
  return { good: false, words: pc >= 15 ? `Partly. ${pc}% of that slide counts as rough.` : 'That slide felt smooth to the sensor.', tips };
}

function draw() {
  const ready = link?.ready && !link.trouble;
  $('slide').hidden = !link || link.state === 'off' || link.state === 'opening';
  for (const k of Object.keys(KINDS)) $(k).setAttribute('aria-pressed', k === kind);
  $('todo').textContent = !ready ? 'Waiting for the sensor.' : now ? 'Reading. Lift the sensor when you get to the end.'
    : kind === 'smooth' ? 'Touch down on something smooth and all one color, like a desk. Slide for about 3 seconds, then lift.' : 'Now the rough part of your art. Touch down, slide for about 3 seconds, then lift.';
  $('hold').textContent = watcher.byHand ? 'Stop' : 'Start by hand';
  $('hold').disabled = !ready;
  const said = verdict(slides);
  $('verdict').hidden = !said;
  if (said) {
    $('answer').textContent = said.words;
    $('answer').classList.toggle('bad', !said.good);
    $('tips').replaceChildren(...said.tips.map((t) => make('li', { textContent: t })));
    $('next').textContent = said.good ? 'You can go on to the sculpture.' : 'Try one of these and slide again. Each slide is added to the list.';
  }
  $('list').replaceChildren(...slides.map((s) => make('tr', {}, ...[s.id, KINDS[s.kind], s.ok ? `${(100 * s.swing).toFixed(1)}%` : 'not used', s.ok ? `${Math.round(100 * roughShare(s, handFrom(slides.findLast((o) => o.ok && o.kind === 'smooth') || {})))}%` : '', s.ok ? `${Math.round(100 * s.room)}%` : '', s.ok ? `${s.long.toFixed(1)} s` : ''].map((t) => make('td', { textContent: t })))));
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
