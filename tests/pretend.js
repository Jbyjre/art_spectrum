// A pretend sensor for the tests: a foot sliding over a surface with bumps.

const noise = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; }; };
export const LINEN = [0.05, 0.3, 0.17, 0.42, 0.75, 0.9, 0.8, 0.35];       // what white paper sends back
export const PAINT = {
  white: [1, 1, 1, 1, 1, 1, 1, 1], gray: [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4], black: [0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04],
  red: [0.2, 0.03, 0.04, 0.03, 0.05, 0.4, 0.9, 1], blue: [0.4, 0.8, 0.8, 0.5, 0.2, 0.08, 0.06, 0.08], green: [0.1, 0.08, 0.2, 0.6, 0.6, 0.25, 0.1, 0.08],
};

const STEPS = [0.512, 1.024, 2.048, 4.16, 8, 16, 32, 64, 128, 252.8, 496];

// One line as the Pico prints it. `high` is how far the sensor is above the
// surface in mm, and `lamp` is the room light that gets in.
export function line({ n, ms, half, lit, gain, high, paint, lamp, wave = 1, r = () => 0 }) {
  const scale = STEPS[gain] * 8.33, color = PAINT[paint], near = lit ? (8 / high) ** 2 : 0;
  const bands = LINEN.slice(4 * half, 4 * half + 4).map((v, b) => (0.2 * v * color[4 * half + b] * near * wave + 0.05 * lamp) * scale);
  const all = LINEN.reduce((sum, v, b) => sum + v * color[b], 0) / 3.74, clear = (all * near * wave + 0.4 * lamp) * scale;
  const counts = [...bands, clear, 0.01 * scale].map((v) => Math.min(2997, Math.max(0, Math.round(v + r()))));
  return `S ${n} ${Math.round(ms)} ${half} ${gain} ${+lit} ${counts.join(' ')} ${+counts.some((c) => c >= 2997)}`;
}

// A whole slide. `bumps(x)` is how far the surface is below its highest point,
// in mm, for x from 0 to 1, and `paint(x)` names the color there.
export function slideLines({ seconds = 3, before = 0.5, after = 0.8, bumps = () => 0, paint = () => 'gray', room = 0.05, air = 0.5, gain = 6, jitter = 0.004, pace = (t) => t, seed = 5, lose = 0, first = 0, flicker = 0, each = 11.3, over = () => ({}) } = {}) {
  const lines = [], r = noise(seed), total = before + seconds + after;
  for (let i = 0; (i * each) / 1000 < total; i++) {
    const t = (i * each) / 1000, down = Math.min(1, Math.max(0, Math.min(t - before, before + seconds - t) / 0.12 + 1)), x = Math.min(1, Math.max(0, pace((t - before) / seconds)));
    const lamp = (room * down + air * (1 - down)) * (1 + flicker * Math.sin(i * 1.7)), wave = 1 + jitter * 2 * r();
    // `over` bends anything else: { higher, lamp, wave, line } at this moment.
    const odd = over(t - before, x, i), high = 8 + bumps(x) + (1 - down) * 45 + (odd.higher || 0);
    const one = odd.line || line({ n: first + i, ms: first * each + i * each, half: i % 2, lit: i % 9 !== 8, gain, high, paint: paint(x), lamp: odd.lamp ?? lamp, wave: wave * (odd.wave ?? 1), r });
    if (r() + 0.5 >= lose) lines.push(one);
  }
  return lines;
}

// A surface with `n` dips, each `deep` mm.
export const waves = (n, deep) => (x) => deep * (0.5 - 0.5 * Math.cos(2 * Math.PI * n * x));
// How well the dips follow the real bumps, from -1 to 1.
export function follows(dips, bumps) {
  const a = dips, b = dips.map((_, i) => bumps(i / (dips.length - 1))), mean = (v) => v.reduce((x, y) => x + y, 0) / v.length, ma = mean(a), mb = mean(b);
  return a.reduce((s, v, i) => s + (v - ma) * (b[i] - mb), 0) / Math.sqrt(a.reduce((s, v) => s + (v - ma) ** 2, 0) * b.reduce((s, v) => s + (v - mb) ** 2, 0));
}

// A Pico on a USB cable, for a browser's navigator.serial. `now` is what it is
// doing when it's plugged in: 'repl', 'program' (somebody's code.py), 'stubborn'
// (ignores the first Ctrl-C), or 'silent' (no Python on it).
export function pretendSerial({ now = 'program', busy = 0, hello = {}, garble = 0, name = 'circuitpython 11.0.1', known = false } = {}) {
  const world = { plugged: true, busy, now, hello, garble, high: 60, paint: 'gray', lamp: 0.5, sent: '', stuck: false, programs: [], allowed: known, opened: 0, lit: false, frozen: false, ears: {} };
  const fire = (kind) => (world.ears[kind] || []).forEach((f) => f({ target: port }));
  const words = new TextEncoder(), letters = new TextDecoder();
  let mode = now, out = null, typed = '', stops = 0, stream = 0, n = 0, start = 0;
  const say = (text) => { try { out?.enqueue(words.encode(text)); } catch { /* closed */ } };
  // Split lines at odd places, the way USB does.
  const print = (text) => { const whole = `${text}\r\n`, cut = 1 + (n * 7) % whole.length; say(whole.slice(0, cut)); say(whole.slice(cut)); };
  const stopStream = () => { clearInterval(stream); stream = 0; world.lit = false; };
  const tick = () => {
    const due = Math.floor((performance.now() - start) / 11.3);
    for (; n < due; n++) {
      if (world.frozen) continue;
      const text = world.stuck ? `S ${n} ${Math.round(n * 11.3)} ${n % 2} 6 ${+(n % 9 !== 8)} 50 50 50 50 300 4 0` : line({ n, ms: n * 11.3, half: n % 2, lit: n % 9 !== 8, gain: 6, high: world.high, paint: world.paint, lamp: world.lamp, wave: 1 + 0.004 * Math.sin(n * 2.3) });
      print(world.garble && n % world.garble === 0 ? text.slice(0, 9 + (n % 20)) : text);
    }
  };
  const order = (text) => {
    let ask;
    try { ask = JSON.parse(text); } catch { print('AS {"trouble": "garbled"}'); return; }
    const reply = { id: ask.id };
    if (ask.cmd === 'on') return;
    if (ask.cmd === 'hello') Object.assign(reply, { version: 3, python: name, board: 'raspberry_pi_pico_w', pins: [4, 5], glow: 900 }, world.hello);
    if (ask.cmd === 'read') { const color = PAINT[world.paint], near = (8 / world.high) ** 2; Object.assign(reply, { counts: LINEN.map((v, b) => +(0.2 * v * color[b] * near * 32 * 50).toFixed(1)), clear: 900 * near, nir: 1, gain: 6, full: false, moved: false, room: 0.05 }); }
    if (ask.cmd === 'go' && world.hello.trouble) { Object.assign(reply, world.hello); stopStream(); stream = setInterval(() => { if (!world.hello.trouble) { n = 0; start = performance.now(); stopStream(); stream = setInterval(tick, 10); } else print(`AS ${JSON.stringify(world.hello)}`); }, 500); } else if (ask.cmd === 'go') { n = 0; start = performance.now(); stopStream(); stream = setInterval(tick, 10); world.lit = true; }
    if (ask.cmd === 'stop') stopStream();
    print(`AS ${JSON.stringify(reply)}`);
  };
  const type = (c) => {
    if (mode === 'silent') return;
    if (c === '\x03') {
      typed = '';
      if (mode === 'stubborn' && ++stops < 5) return;
      if (mode === 'ours') stopStream();
      if (mode !== 'repl' && mode !== 'raw') { say('\r\nKeyboardInterrupt: \r\n\r\nPress any key to enter the REPL. Use CTRL-D to reload.\r\n'); mode = 'key'; }
      return;
    }
    if (mode === 'program' || mode === 'stubborn') return;
    if (mode === 'key') { mode = 'repl'; say('\r\n>>> '); if (c !== '\x01') return; }
    if (mode === 'repl') { if (c === '\x01') { mode = 'raw'; typed = ''; say('raw REPL; CTRL-B to exit\r\n>'); } else if (c === '\x04') mode = world.now; return; }
    if (mode === 'raw') {
      if (c === '\x02') mode = 'repl';
      else if (c === '\x04') { say('OK'); world.programs.push(typed); typed = ''; mode = 'ours'; print(`AS {"version": 3, "python": "${name}"}`); } else typed += c;
      return;
    }
    if (c === '\n') { order(typed); typed = ''; } else if (c !== '\r') typed += c;
  };
  const port = {
    readable: null, writable: null,
    async open() {
      if (!world.plugged) throw new DOMException('gone', 'NetworkError');
      if (world.busy > 0) { world.busy--; throw new DOMException('Failed to open serial port.', 'NetworkError'); }
      if (port.readable) throw new DOMException('already open', 'InvalidStateError');
      world.opened++;
      port.readable = new ReadableStream({ start(c) { out = c; } });
      port.writable = new WritableStream({ write(chunk) { if (!world.plugged) throw new DOMException('gone', 'NetworkError'); const text = letters.decode(chunk); world.sent += text; for (const c of text) type(c); } });
    },
    async close() { out = null; port.readable = null; port.writable = null; },
    getInfo: () => ({ usbVendorId: 0x239a, usbProductId: 0x8120 }),
  };
  world.unplug = () => { stopStream(); world.plugged = false; mode = world.now; stops = 0; try { out?.error(new DOMException('The device has been lost.', 'NetworkError')); } catch { /* closed */ } fire('disconnect'); };
  // A hand sliding the foot across `bumps`, then lifting it. In a browser this
  // plays out in real time.
  world.slide = ({ seconds = 3, bumps = () => 0, paint = () => 'gray', lamp = 0.05 } = {}) => new Promise((done) => {
    const from = performance.now(), before = [world.lamp, world.paint];
    const move = () => {
      const t = (performance.now() - from) / 1000, x = Math.min(1, t / seconds);
      if (t >= seconds) { world.high = 60; [world.lamp, world.paint] = before; clearInterval(timer); setTimeout(done, 700); return; }
      world.high = 8 + bumps(x); world.lamp = lamp; world.paint = paint(x);
    };
    const timer = setInterval(move, 5);
  });
  world.plug = () => { world.plugged = true; fire('connect'); };
  const serial = {
    async requestPort() { if (!world.plugged) throw new DOMException('No port selected by the user.', 'NotFoundError'); world.allowed = true; return port; },
    async getPorts() { return world.allowed && world.plugged ? [port] : []; },
    addEventListener(kind, f) { (world.ears[kind] ||= []).push(f); },
  };
  return { serial, world };
}
