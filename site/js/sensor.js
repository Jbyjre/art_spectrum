// Talks to the Pico over USB from the page itself (Web Serial, in Chrome and Edge).

import { Problem } from './bands.js';

export const canConnect = () => 'serial' in navigator;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export class Sensor {
  constructor({ onDrop } = {}) {
    this.onDrop = onDrop || (() => {});
    this.waiting = new Map();
    this.id = 0;
    this.port = null;
    this.other = '';
  }

  get connected() { return !!this.port; }

  async connect() {
    let port;
    try {
      port = await navigator.serial.requestPort({ filters: [{ usbVendorId: 0x239a }, { usbVendorId: 0x2e8a }] });
    } catch {
      throw new Problem('No Pico was picked. Plug it in with a USB cable that carries data, then try again.');
    }
    try {
      await port.open({ baudRate: 115200 });
    } catch {
      throw new Problem('The Pico is busy. Close Mu, Thonny or any other page that is using it, then try again.');
    }
    this.port = port;
    this.other = '';
    this.writer = port.writable.getWriter();
    this.listen(port);
    try {
      await this.hello();
    } catch (problem) {
      await this.close();
      throw problem;
    }
  }

  async hello() {
    try {
      return await this.ask({ cmd: 'hello' }, 2500);
    } catch (problem) {
      if (!problem.silent) throw problem;
    }
    // Nobody answered. Stop whatever is running and start code.py again.
    await this.send('\x03\x04');
    await wait(3000);
    try {
      return await this.ask({ cmd: 'hello' }, 4000);
    } catch (problem) {
      if (!problem.silent) throw problem;
      throw new Problem(this.other
        ? 'This Pico is running a different program. Put the Art Spectrum program on it first (Build the sensor, step 3).'
        : "The Pico is plugged in but the Art Spectrum program isn't answering. Put the program on it (Build the sensor, step 3), then unplug it and plug it back in.");
    }
  }

  // One reading. `light` turns on the sensor's own LEDs.
  read(light) { return this.ask({ cmd: 'read', light }, 20000); }

  async ask(message, patience) {
    if (!this.port) throw new Problem('The sensor is not connected.');
    const id = ++this.id;
    const reply = new Promise((done, fail) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        fail(Object.assign(new Problem('The sensor took too long to answer. Unplug the Pico, plug it back in and connect again.'), { silent: true }));
      }, patience);
      this.waiting.set(id, { done, fail, timer });
    });
    this.send(JSON.stringify({ id, ...message }) + '\n').catch(() => this.drop());
    const answer = await reply;
    if (answer.error) throw new Problem(answer.error);
    return answer;
  }

  send(words) { return this.writer.write(new TextEncoder().encode(words)); }

  async listen(port) {
    const decoder = new TextDecoder();
    let line = '';
    this.reader = port.readable.getReader();
    try {
      for (;;) {
        const { value, done } = await this.reader.read();
        if (done) break;
        line += decoder.decode(value, { stream: true });
        const lines = line.split(/\r?\n/);
        line = lines.pop().slice(-4000);
        lines.forEach((l) => this.hear(l));
      }
    } catch { /* unplugged */ }
    if (this.port === port) this.drop();
  }

  hear(line) {
    if (!line.startsWith('AS ')) {
      if (/^DV1 /.test(line)) this.other = line;
      return;
    }
    let answer;
    try { answer = JSON.parse(line.slice(3)); } catch { return; }
    const who = this.waiting.get(answer.id);
    if (!who) return;
    clearTimeout(who.timer);
    this.waiting.delete(answer.id);
    who.done(answer);
  }

  drop() {
    if (!this.port) return;
    this.port = null;
    for (const { fail, timer } of this.waiting.values()) {
      clearTimeout(timer);
      fail(new Problem('The Pico was unplugged. Plug it back in and connect again. Your touches are saved.'));
    }
    this.waiting.clear();
    this.onDrop();
  }

  async close() {
    const port = this.port;
    this.port = null;
    try { await this.reader?.cancel(); this.reader?.releaseLock(); } catch { /* already gone */ }
    try { this.writer?.releaseLock(); await port?.close(); } catch { /* already gone */ }
  }
}
