// A small 3D view: drag to turn, pinch or scroll to zoom, slide the parts apart.

const VERTEX = `#version 300 es
in vec3 at; in vec3 facing;
uniform mat4 eye, sun, pose; uniform float thin;
out vec3 normal, world; out vec4 lit;
void main() {
  vec4 p = pose * vec4(at.xy, at.z * thin, 1.0);
  world = p.xyz; normal = mat3(pose) * vec3(facing.xy, facing.z / thin);
  lit = sun * p; gl_Position = eye * p;
}`;

const FRAGMENT = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 normal, world; in vec4 lit;
uniform vec3 color, from, toSun; uniform sampler2DShadow shade; uniform float floorOnly;
out vec4 ink;
float light(vec3 n) {
  vec3 p = lit.xyz / lit.w * 0.5 + 0.5;
  if (any(lessThan(p, vec3(0.0))) || any(greaterThan(p, vec3(1.0)))) return 1.0;
  float sum = 0.0, lean = 0.002 + 0.006 * (1.0 - max(0.0, dot(n, toSun)));
  for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) sum += texture(shade, vec3(p.xy + vec2(x, y) * 0.0011, p.z - lean));
  return sum / 25.0;
}
void main() {
  vec3 n = normalize(normal), look = normalize(from - world);
  float open = light(n);
  if (floorOnly > 0.5) { ink = vec4(0.0, 0.0, 0.0, 0.26 * (1.0 - open) * smoothstep(1.0, 0.55, length(world.xy) / floorOnly)); return; }
  float key = max(0.0, dot(n, toSun)) * open, sky = 0.5 + 0.5 * n.z, side = max(0.0, dot(n, normalize(vec3(-0.8, -0.35, 0.25))));
  vec3 c = color * (0.30 * sky + 0.16 + 0.78 * key + 0.16 * side);
  c += 0.10 * open * pow(max(0.0, dot(n, normalize(look + toSun))), 26.0);
  ink = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;

const SHADOW = `#version 300 es
in vec3 at; uniform mat4 sun, pose; uniform float thin; void main() { gl_Position = sun * pose * vec4(at.xy, at.z * thin, 1.0); }`;
const NOTHING = `#version 300 es
precision lowp float; void main() {}`;

const SHADOW_SIZE = 2048;
const linear = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);

const times = (a, b) => Float32Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((sum, k) => sum + a[k * 4 + (i % 4)] * b[(i & ~3) + k], 0));
const minus = (a, b) => a.map((v, i) => v - b[i]);
const unit = (a) => { const n = Math.hypot(...a) || 1; return a.map((v) => v / n); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);

function lookAt(from, to) {
  const z = unit(minus(from, to)), x = unit(cross([0, 0, 1], z)), y = cross(z, x);
  return Float32Array.from([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, from), -dot(y, from), -dot(z, from), 1]);
}
function perspective(angle, aspect, near, far) {
  const f = 1 / Math.tan(angle / 2);
  return Float32Array.from([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}
const flat = (r, near, far) => Float32Array.from([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1]);

export class View {
  constructor(canvas, { onSpin } = {}) {
    this.canvas = canvas;
    this.onSpin = onSpin || (() => {});
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.gl = gl;
    this.works = !!gl;
    if (!gl) return;
    this.main = this.program(VERTEX, FRAGMENT);
    this.dark = this.program(SHADOW, NOTHING);
    this.shade = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shade);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shade, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.parts = [];
    this.apart = 0;
    this.round = 1;             // 0 shows the blobs as flat shapes
    this.spin = 0.42;
    this.lift = 0.3;
    this.zoom = 1;
    this.floor = this.load(new Float32Array([-1, -1, 0, 0, 0, 1, 1, -1, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, -1, -1, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, -1, 1, 0, 0, 0, 1]));
    this.listen();
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  program(vertex, fragment) {
    const { gl } = this, p = gl.createProgram();
    for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, code);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'at');
    gl.bindAttribLocation(p, 1, 'facing');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return { p, at: (name) => gl.getUniformLocation(p, name) };
  }

  load(mesh) {
    const { gl } = this, vao = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
    for (const [slot, from] of [[0, 0], [1, 12]]) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, 3, gl.FLOAT, false, 24, from);
    }
    return { vao, buffer, count: mesh.length / 6 };
  }

  // parts: [{ mesh, hex, turn, move, pull }], meshes as mesh.js makes them.
  show(parts) {
    if (!this.works) return;
    const { gl } = this;
    this.parts.forEach((p) => { gl.deleteVertexArray(p.vao); gl.deleteBuffer(p.buffer); });
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    this.parts = parts.map((p) => {
      for (let i = 0; i < p.mesh.length; i += 18) {
        p.turn.forEach((row, k) => {
          const v = row[0] * p.mesh[i] + row[1] * p.mesh[i + 1] + row[2] * p.mesh[i + 2] + p.move[k];
          low[k] = Math.min(low[k], v);
          high[k] = Math.max(high[k], v);
        });
      }
      return { ...p, ...this.load(p.mesh), whole: p.color < 0, color: linear(p.hex) };
    });
    if (parts.length) {
      this.center = low.map((v, k) => (v + high[k]) / 2);
      this.radius = Math.hypot(...minus(high, low)) / 2;
    }
    this.draw();
  }

  // One part again with a new surface, while someone slides the sensor over it.
  swap(index, mesh) {
    const { gl } = this, part = this.parts[index];
    if (!this.works || !part) return;
    gl.deleteVertexArray(part.vao);
    gl.deleteBuffer(part.buffer);
    Object.assign(part, this.load(mesh));
    this.draw();
  }

  recolor(hexes) {
    this.parts.forEach((p, i) => { p.color = linear(hexes[i]); });
    this.draw();
  }

  look(spin, lift, zoom = 1) {
    Object.assign(this, { spin, lift, zoom });
    this.draw();
  }

  puff(round) {
    this.round = round;
    this.draw();
  }

  pull(apart) {
    this.apart = apart;
    this.draw();
  }

  draw() {
    if (!this.works || this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.paint(); });
  }

  paint() {
    // `rough` is for slow computers while the shape changes under someone's hand.
    const { gl, canvas } = this, scale = this.rough ? 0.5 : Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale);
    if (!w || !h || !this.parts.length) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const spread = 0.55 * this.radius * this.apart, reach = this.radius + 1.2 * spread;
    const poses = this.parts.map(({ turn, move, pull }) => Float32Array.from([
      turn[0][0], turn[1][0], turn[2][0], 0, turn[0][1], turn[1][1], turn[2][1], 0, turn[0][2], turn[1][2], turn[2][2], 0,
      move[0] + pull[0] * spread, move[1] + pull[1] * spread, move[2] + pull[2] * spread, 1]));

    const thin = (p) => (p.whole ? 1 : 0.06 + 0.94 * this.round);
    const angle = 0.48, aspect = w / h, far = (reach / Math.sin((angle / 2) * Math.min(1, aspect))) * 0.92 * this.zoom;
    const from = [this.center[0] + far * Math.sin(this.spin) * Math.cos(this.lift), this.center[1] - far * Math.cos(this.spin) * Math.cos(this.lift), this.center[2] + far * Math.sin(this.lift)];
    const eye = times(perspective(angle, aspect, far * 0.05, far * 6), lookAt(from, this.center));
    // The light comes over the left shoulder and turns with the view.
    const turned = this.spin - 0.75, toSun = unit([Math.sin(turned), -Math.cos(turned), 1.15]), wide = reach * 1.7;
    const sun = times(flat(wide, 0, 6 * reach), lookAt(this.center.map((v, k) => v + 3 * reach * toSun[k]), this.center));

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.dark.p);
    gl.uniformMatrix4fv(this.dark.at('sun'), false, sun);
    this.parts.forEach((p, i) => {
      gl.uniformMatrix4fv(this.dark.at('pose'), false, poses[i]);
      gl.uniform1f(this.dark.at('thin'), thin(p));
      gl.bindVertexArray(p.vao);
      gl.drawArrays(gl.TRIANGLES, 0, p.count);
    });

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const { p, at } = this.main;
    gl.useProgram(p);
    gl.bindTexture(gl.TEXTURE_2D, this.shade);
    gl.uniformMatrix4fv(at('eye'), false, eye);
    gl.uniformMatrix4fv(at('sun'), false, sun);
    gl.uniform3fv(at('from'), from);
    gl.uniform3fv(at('toSun'), toSun);
    gl.uniform1f(at('floorOnly'), 0);
    this.parts.forEach((part, i) => {
      gl.uniformMatrix4fv(at('pose'), false, poses[i]);
      gl.uniform1f(at('thin'), thin(part));
      gl.uniform3fv(at('color'), part.color);
      gl.bindVertexArray(part.vao);
      gl.drawArrays(gl.TRIANGLES, 0, part.count);
    });
    const ground = 2.4 * reach;
    gl.uniform1f(at('thin'), 1);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(at('floorOnly'), ground);
    gl.uniformMatrix4fv(at('pose'), false, Float32Array.from([ground, 0, 0, 0, 0, ground, 0, 0, 0, 0, 1, 0, 0, 0, -0.6 * spread - 0.05, 1]));
    gl.bindVertexArray(this.floor.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
  }

  listen() {
    const { canvas } = this, fingers = new Map();
    let gap = 0;
    const turn = (dx, dy) => {
      this.spin -= dx * 0.008;
      this.lift = Math.min(1.5, Math.max(-0.1, this.lift + dy * 0.006));
      this.onSpin();
      this.draw();
    };
    const zoom = (by) => { this.zoom = Math.min(2.5, Math.max(0.3, this.zoom * by)); this.draw(); };
    canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; });
    canvas.addEventListener('pointermove', (e) => {
      const was = fingers.get(e.pointerId);
      if (!was) return;
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size === 1) return turn(e.clientX - was[0], e.clientY - was[1]);
      const [a, b] = [...fingers.values()], now = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (gap) zoom(gap / now);
      gap = now;
    });
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, (e) => { fingers.delete(e.pointerId); gap = 0; });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: [18, 0], ArrowRight: [-18, 0], ArrowUp: [0, 14], ArrowDown: [0, -14] }[e.key];
      if (step) { e.preventDefault(); turn(...step); }
      if (e.key === '+' || e.key === '=') zoom(0.9);
      if (e.key === '-') zoom(1.1);
    });
  }
}
