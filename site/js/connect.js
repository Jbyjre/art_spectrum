// The connect button and the words beside it, the same on every page.

import { canConnect, Link } from './link.js';
import { make } from './page.js';

const phone = () => /Android/.test(navigator.userAgent);

// Why this browser has no way to reach the Pico, and which one does.
export function whyNot(agent = navigator.userAgent, secure = globalThis.isSecureContext) {
  if (!secure) return 'The sensor only works when the address of this page starts with https.';
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return "iPhones and iPads can't connect to the sensor. Use Chrome on a computer or on an Android phone.";
  if (/Android/.test(agent)) return 'To connect the sensor to an Android phone, use Chrome, version 148 or newer.';
  if (/Firefox/.test(agent)) return 'Firefox connects to the sensor from version 151 on. Update it, or use Chrome or Edge.';
  return "This browser can't connect to the sensor. Use Chrome or Edge on this computer.";
}

// Puts the box into `place` and returns its Link. `changed` runs after every change.
export function connectBox(place, { sample, changed = () => {} } = {}) {
  const button = make('button', { type: 'button', className: 'button' }), words = make('p', { className: 'note', role: 'status' });
  let problem = '';
  const link = new Link({ sample, changed: draw });
  const run = async (job) => {
    problem = '';
    try { await job(); } catch (e) { problem = e.message + (phone() && /empty/.test(e.message) ? ' On a phone it also needs Chrome 148 or newer.' : ''); }
    draw();
  };
  button.onclick = () => run(() => (link.ready || link.state === 'away' ? link.close() : link.connect()));

  function draw() {
    const { state } = link;
    button.disabled = state === 'opening' || !canConnect();
    button.textContent = { off: 'Connect the sensor', opening: 'Connecting', ready: 'Disconnect', away: 'Stop looking for it' }[state];
    button.classList.toggle('quiet', state === 'ready' || state === 'away');
    const bad = !canConnect() ? whyNot() : problem || link.trouble || (state === 'away' ? link.words : '');
    words.textContent = bad || { off: link.words || '', opening: '', ready: `The sensor is working. ${link.notes || ''}`.trim(), away: '' }[state];
    words.classList.toggle('bad', !!bad);
    changed(link);
  }
  place.append(button, words);
  setTimeout(() => { draw(); link.known().catch(() => {}); });
  return link;
}
