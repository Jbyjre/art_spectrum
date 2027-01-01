// The cable between this page and the Pico (Web Serial).
//
// The page sends its own program into the Pico's memory each time it connects.
// Nothing gets installed, the two are always the same version, and whatever was
// on the Pico before runs again after it is unplugged.

import { Problem } from './bands.js';
import { parseSample } from './rub.js';

const PICOS = [{ usbVendorId: 0x239a }, { usbVendorId: 0x2e8a }];       // CircuitPython and Raspberry Pi
const STOP = '\x03', RAW = '\x01', FRIENDLY = '\x02', RUN = '\x04';
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const RED = 'red wire, from VCC to pin 36', BLACK = 'black wire, from GND to pin 38', BLUE = 'blue wire, from SDA to pin 6', YELLOW = 'yellow wire, from SCL to pin 7';
export const canConnect = () => 'serial' in navigator;

// What the Pico found out about its wires, in words.
export function wiring({ trouble, live = [] }) {
  if (trouble === 'dark') return `The Pico is fine, but the sensor has no power. Push in the ${RED}. If that doesn't help, check the ${BLUE}, and the ${YELLOW}.`;
  if (trouble === 'one') return `One signal wire is loose. ${live[0] === 5 ? `Push in the ${BLUE}` : live[0] === 4 ? `Push in the ${YELLOW}` : `Check the ${BLUE}, and the ${YELLOW}`}, at both ends.`;
  if (trouble === 'silent') return `The sensor has power but doesn't answer. Most likely it's the ${BLACK}. Push it in at both ends.`;
  if (trouble === 'stuck') return "The sensor sends the same number over and over. Unplug the Pico, plug it back in, and check that the sensor's two small lights come on.";
  if (trouble === 'lost') return 'The sensor stopped answering. A wire may have moved. Push all four in at both ends.';
  return '';
}

// What to tell someone about the wires the sensor was found on.
export const wiresNote = (pins = [4, 5]) => (pins[0] === 4 && pins[1] === 5 ? '' : 'The blue and yellow wires are on other pins than in the table. The page found them, so that is fine.');

export class Link {
  constructor({ changed, sample, program, serial = globalThis.navigator?.serial } = {}) {
    this.serial = serial;
    this.changed = changed || (() => {});
    this.sample = sample || (() => {});
    this.program = program || (async () => (await fetch('pico/sensor.py')).text());
    this.state = 'off';         // off, opening, ready, away (unplugged, and it will come back)
    this.about = null;
    this.trouble = '';
    this.waiting = new Map();
    this.id = 0;
    this.port = null;
    this.heard = '';
    this.streaming = false;
    this.arrived = [];
    this.same = 0;
    this.exposure = 8.33;       // ms for one reading, a whole number of blinks of the room's lamps
    if (!serial) return;
    serial.addEventListener('connect', () => this.comeBack());
    serial.addEventListener('disconnect', (e) => { if (e.target === this.port || e.port === this.port) this.drop(); });
    // Two tabs can't share a cable. The one being used gets it.
    this.tabs = 'BroadcastChannel' in globalThis ? new BroadcastChannel('art-spectrum-sensor') : null;
    if (this.tabs) this.tabs.onmessage = ({ data }) => { if (data === 'let go' && this.port) this.close('Another tab took over the sensor.'); };
  }

  get ready() { return this.state === 'ready'; }

  set(state, words = '') {
    this.state = state;
    this.words = words;
    this.changed();
  }

  // Someone pressed Connect.
  async connect() {
    let port;
    try {
      port = await this.serial.requestPort({ filters: PICOS });
    } catch {
      throw new Problem('No Pico was picked. If the list was empty, the cable may only carry power. Try the cable from a phone or camera that copies files, or do step 3 of Build the sensor first.');
    }
    await this.open(port);
  }

  // A Pico this browser already knows, without asking again.
  async known() {
    if (!this.serial || this.port || this.state === 'opening') return false;
    let problem = null;
    for (const port of await this.serial.getPorts()) {
      try { await this.open(port); } catch (e) { problem = e; continue; }
      return true;
    }
    if (problem) throw problem;
    return false;
  }

  async open(port) {
    const searching = this.state === 'away';
    let opened = false;
    this.set('opening', 'Connecting');
    try {
      await this.unlock(port);
      this.port = port;
      opened = true;
      this.writer = port.writable.getWriter();
      this.listen(port);
      await this.load();
      await this.hello();
      this.set('ready');
      if (this.streaming) await this.go();
    } catch (problem) {
      const lost = searching || (opened && !this.port);
      await this.shut();
      this.set(lost ? 'away' : 'off');
      if (lost) this.look();
      throw problem;
    }
  }

  async unlock(port) {
    for (let turn = 0; ; turn++) {
      try {
        await port.open({ baudRate: 115200, bufferSize: 16384 });
        return;
      } catch (problem) {
        if (problem.name === 'InvalidStateError') { await port.close().catch(() => {}); if (turn < 3) continue; }
        if (turn === 0) this.tabs?.postMessage('let go');
        if (turn >= 5) throw new Problem('The Pico is busy. Close Mu, Thonny, Arduino or any other page that is using it, then connect again.');
        await wait(350);
      }
    }
  }

  // Interrupt whatever is running and hand over the page's program.
  async load() {
    this.kept ||= await this.program().catch(() => { throw new Problem("Couldn't fetch the sensor's program. Check your internet and connect again."); });
    this.loading = true;
    try { await this.handOver(this.kept); } finally { this.loading = false; }
  }
  async handOver(program) {
    let heard = '';
    for (let turn = 0; ; turn++) {
      this.heard = '';
      await this.send(STOP + STOP);
      await wait(120 + 150 * turn);
      await this.send(`\r${RAW}`);
      if (await this.until(/raw REPL[^>]*>/, 700 + 300 * turn)) break;
      heard += this.heard;
      if (turn >= 3) throw new Problem(heard.trim() ? "The Pico is running something the page can't stop. Do step 3 of Build the sensor, then connect again." : "The Pico is there, but it isn't running CircuitPython yet. Do step 3 of Build the sensor, then connect again.");
    }
    this.heard = '';
    this.about = null;
    for (let i = 0; i < program.length; i += 256) await this.send(program.slice(i, i + 256));
    await this.send(RUN);
    if (!await this.until(/AS \{.*\}/, 12000)) {
      const why = this.heard.split(/\r?\n/).filter((l) => /Error/.test(l)).pop();
      throw new Problem(`The sensor's program didn't start${why ? ` (${why.trim()})` : ''}. Unplug the Pico, plug it back in and connect again.`);
    }
  }

  async hello() {
    const answer = await this.ask({ cmd: 'hello' }, 6000);
    this.about = answer;
    this.trouble = wiring(answer);
    this.notes = [wiresNote(answer.pins), answer.glow !== undefined && answer.glow < 4 ? "The sensor's two small lights don't seem to come on. Look into the opening: they should be lit while it reads." : ''].filter(Boolean).join(' ');
    return answer;
  }

  // One careful reading of about a third of a second.
  async read(light = true) {
    const answer = await this.ask({ cmd: 'read', light }, 8000);
    if (answer.trouble) throw new Problem(wiring(answer) || 'That reading got garbled. Try again.');
    return answer;
  }

  // Readings from now on, until halt(). It keeps going through a lost connection.
  async go() {
    this.streaming = true;
    this.arrived = [];
    if (!this.ready) return;
    clearInterval(this.beat);
    // Lamps blink 100 times a second in most of the world, and 120 in the Americas.
    if (this.lamps === undefined) this.lamps = (await this.ask({ cmd: 'blinks' }, 4000).catch(() => ({}))).blinks || 0;
    this.exposure = this.lamps === 100 ? 10 : 8.33;
    const { trouble, live } = await this.ask({ cmd: 'go', blinks: this.lamps }, 4000).catch(() => ({}));
    if (trouble) { this.trouble = wiring({ trouble, live }); this.changed(); }
    // The Pico stops by itself, lights off, when the page has gone quiet.
    this.beat = setInterval(() => { this.write({ cmd: 'on' }); this.watch(); }, 2000);
  }
  async halt() {
    this.streaming = false;
    clearInterval(this.beat);
    if (this.ready) await this.ask({ cmd: 'stop' }, 3000).catch(() => {});
  }

  // Readings a second, and what share of them got lost.
  get pace() {
    const a = this.arrived, long = a.length > 1 ? (a.at(-1).at - a[0].at) / 1000 : 0;
    return { rate: long ? (a.length - 1) / long : 0, lost: a.length > 1 ? 1 - a.length / (a.at(-1).n - a[0].n + 1) : 0 };
  }

  // If the readings dry up, wake the program again.
  async watch() {
    if (!this.ready || !this.streaming || this.trouble || performance.now() - (this.arrived.at(-1)?.at ?? performance.now()) < 1800) return;
    this.arrived = [];
    try {
      await this.load();
      await this.hello();
      await this.go();
    } catch {
      this.drop();
    }
    this.changed();
  }

  ask(message, patience) {
    if (!this.port) return Promise.reject(new Problem('The sensor is not connected. Press Connect the sensor.'));
    const id = ++this.id;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        fail(new Problem('The Pico took too long to answer. Unplug it and plug it back in.'));
      }, patience);
      this.waiting.set(id, { done, fail, timer });
      this.write({ id, ...message });
    });
  }
  write(message) { this.send(`${JSON.stringify(message)}\n`).catch(() => this.drop()); }
  send(words) { return this.writer ? this.writer.write(new TextEncoder().encode(words)) : Promise.reject(new Error('closed')); }

  async until(what, patience) {
    const end = performance.now() + patience;
    while (performance.now() < end && this.port) {
      if (what.test(this.heard)) return true;
      await wait(15);
    }
    if (!this.port) throw new Problem('The Pico was unplugged. Plug it back in.');
    return false;
  }

  async listen(port) {
    const decoder = new TextDecoder();
    let line = '';
    while (port === this.port && port.readable) {
      const reader = port.readable.getReader();
      this.reader = reader;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          const words = decoder.decode(value, { stream: true });
          if (this.loading) this.heard = (this.heard + words).slice(-4000);
          line += words;
          const lines = line.split(/\r?\n/);
          line = lines.pop().slice(-2000);
          lines.forEach((l) => this.hear(l));
        }
        break;
      } catch {
        // A garbled or overrun buffer closes this reader. The port gives a new one unless it is gone.
        await wait(10);
      } finally {
        reader.releaseLock();
      }
    }
    if (this.port === port) this.drop();
  }

  hear(line) {
    if (line.startsWith('S ')) {
      const s = parseSample(line, this.exposure);
      if (!s) return;
      // A working sensor never sends the very same counts for three seconds.
      const at = performance.now(), counts = line.split(' ').slice(6).join(' ');
      this.same = counts === this.last?.[s.half] ? this.same + 1 : 0;
      this.last = { ...this.last, [s.half]: counts };
      const trouble = this.same > 270 ? wiring({ trouble: 'stuck' }) : '';
      if (this.trouble !== trouble) { this.trouble = trouble; this.changed(); }
      this.arrived.push({ n: s.n, at });
      if (this.arrived.length > 180) this.arrived.shift();
      this.sample(s);
      return;
    }
    const found = line.indexOf('AS {');
    if (found < 0) return;
    let answer;
    try { answer = JSON.parse(line.slice(found + 3)); } catch { return; }
    const who = this.waiting.get(answer.id);
    if (who) {
      clearTimeout(who.timer);
      this.waiting.delete(answer.id);
      who.done(answer);
    } else if (answer.trouble) {
      this.trouble = wiring(answer);
      this.changed();
    }
  }

  // The cable came out, or the computer went to sleep. Keep looking for the Pico.
  drop() {
    if (!this.port) return;
    this.shut();
    this.set('away', 'The Pico was unplugged. Plug it back in and it carries on by itself.');
    this.look();
  }
  look() {
    clearInterval(this.search);
    this.search = setInterval(() => this.comeBack(), 1500);
  }
  async comeBack() {
    if (this.state !== 'away') { clearInterval(this.search); return; }
    try {
      if (await this.known()) clearInterval(this.search);
    } catch { /* not there yet, or not awake yet */ }
  }

  async shut() {
    const { port, writer, reader } = this;
    this.port = null;
    this.writer = null;
    clearInterval(this.beat);
    for (const { fail, timer } of this.waiting.values()) { clearTimeout(timer); fail(new Problem('The Pico was unplugged. Plug it back in and it carries on by itself.')); }
    this.waiting.clear();
    await reader?.cancel().catch(() => {});
    writer?.releaseLock();
    await wait(0);
    await port?.close().catch(() => {});
  }

  // Let go of the Pico, and let its own program start again.
  async close(words = '') {
    this.streaming = false;
    clearInterval(this.search);
    if (this.writer) await this.send(STOP + STOP + FRIENDLY + RUN).catch(() => {});
    await this.shut();
    this.trouble = '';
    this.set('off', words);
  }
}
