// Drawing the dish with WebGL2: soft glowing specks with short trails,
// like bioluminescent life under a microscope.
//
// Each frame:
//   1. fade the trail picture a little (ping-pong between two buffers)
//   2. add the soft flesh between the joined specks of each creature, then
//      every speck on top: a wide faint halo, then a small bright core
//   3. copy to the screen with gentle tone mapping and a vignette

const VS_PARTICLE = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
layout(location=1) in float aSpecies;
layout(location=2) in vec2 aLook;   // size, light
uniform vec2 uWorld;      // world width, height
uniform vec2 uCenter;     // camera center in world units
uniform vec2 uScale;      // world units -> clip space
uniform float uSize;      // point size in pixels
uniform float uMaxPoint;
uniform vec3 uColors[8];
out vec3 vColor;
void main() {
  vec2 d = aPos - uCenter;
  d = mod(d + 0.5 * uWorld, uWorld) - 0.5 * uWorld;
  gl_Position = vec4(d * uScale, 0.0, 1.0);
  gl_PointSize = min(uSize * aLook.x, uMaxPoint);
  vColor = uColors[int(aSpecies + 0.5)] * aLook.y;
}`;

// Flesh: a soft glowing band between two joined specks.
const VS_FLESH = `#version 300 es
precision highp float;
layout(location=0) in vec4 aBone;   // start x, y, then the way to the other end
layout(location=1) in vec4 aEnds;   // width at each end, color number at each end
uniform vec2 uWorld;
uniform vec2 uCenter;
uniform vec2 uScale;
uniform float uMinWidth;            // thinnest band we draw, in world units
uniform vec3 uColors[8];
out vec3 vColor;
out vec2 vAt;
void main() {
  float t = float(gl_VertexID & 1);
  float side = float(gl_VertexID >> 1) * 2.0 - 1.0;
  float len = max(length(aBone.zw), 1e-6);
  vec2 along = aBone.zw / len;
  float w = max(mix(aEnds.x, aEnds.y, t), uMinWidth);
  float over = w * 0.6;
  vec2 d = aBone.xy - uCenter;
  d = mod(d + 0.5 * uWorld, uWorld) - 0.5 * uWorld;
  d += along * mix(-over, len + over, t) + vec2(-along.y, along.x) * side * w;
  gl_Position = vec4(d * uScale, 0.0, 1.0);
  vColor = uColors[int(mix(aEnds.z, aEnds.w, t) + 0.5)];
  vAt = vec2(mix(-1.0, 1.0, t), side);
}`;

const FS_FLESH = `#version 300 es
precision mediump float;
in vec3 vColor;
in vec2 vAt;
uniform float uGain;
out vec4 o;
void main() {
  float e = 1.0 - smoothstep(0.55, 1.0, abs(vAt.x));
  float g = exp(-vAt.y * vAt.y * 3.2) - 0.04;
  o = vec4(vColor * max(g, 0.0) * e * uGain, 1.0);
}`;

const FS_HALO = `#version 300 es
precision mediump float;
in vec3 vColor;
uniform float uGain;
out vec4 o;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float g = exp(-r2 * 4.0) - 0.0183;
  o = vec4(vColor * g * uGain, 1.0);
}`;

const FS_CORE = `#version 300 es
precision mediump float;
in vec3 vColor;
uniform float uGain;
out vec4 o;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float g = smoothstep(1.0, 0.15, r2);
  vec3 c = mix(vColor, vec3(1.0), 0.22 * g * g);
  o = vec4(c * g * uGain, 1.0);
}`;

const VS_QUAD = `#version 300 es
precision highp float;
const vec2 P[3] = vec2[3](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0));
out vec2 vUv;
void main() {
  vec2 p = P[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FS_FADE = `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uFade;
uniform float uFloor;
out vec4 o;
void main() {
  vec3 c = texture(uTex, vUv).rgb;
  o = vec4(max(c * uFade - uFloor, 0.0), 1.0);
}`;

// Scent trails: a faint glow where creatures have been laying them.
const FS_SCENT = `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uWorld;
uniform vec2 uCenter;
uniform vec2 uSpan;       // how much of the world the screen shows
uniform float uGain;
out vec4 o;
void main() {
  vec2 at = uCenter + (vUv - 0.5) * vec2(uSpan.x, -uSpan.y);
  o = vec4(texture(uTex, at / uWorld).rgb * uGain, 1.0);
}`;

const FS_SHOW = `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uExposure;
uniform float uFadeIn;
uniform vec2 uAspect;
out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = texture(uTex, vUv).rgb * uExposure;
  // Soft highlights that keep their color: compress brightness, not hue.
  float m = max(max(c.r, c.g), c.b);
  float t = 1.0 - exp(-m);
  c = m > 1e-5 ? c * (t / m) : c;
  c += vec3(max(t - 0.82, 0.0)) * 0.6;      // only the very brightest cores lean white
  vec2 q = (vUv - 0.5) * uAspect;
  float vig = smoothstep(1.25, 0.25, length(q));
  vec3 bg = mix(vec3(0.006, 0.012, 0.022), vec3(0.018, 0.04, 0.06), vig);
  c = bg + c * mix(0.55, 1.0, vig);
  c *= uFadeIn;
  c += (hash(gl_FragCoord.xy) - 0.5) / 255.0; // dither to avoid color banding
  o = vec4(c, 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(p, i);
    const name = info.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

// Size and light of every speck. Loose specks are small, and dim until the
// light has charged them up again. Specks in a body are bigger and brighter.
function fillLook(sim, out) {
  const n = sim.n;
  const { own, id, size, charge, flare, wild } = sim;
  if (!sim.life) {
    for (let i = 0; i < n; i++) {
      const f = Math.max(0, flare[id[i]]);
      out[i * 2] = 1 + 0.5 * f;
      out[i * 2 + 1] = 1 + f;
    }
    return;
  }
  const byNum = sim.life.byNum;
  for (let i = 0; i < n; i++) {
    const k = id[i], f = flare[k] > 0 ? flare[k] : 0;
    if (own[i]) {
      const c = byNum[own[i]];
      out[i * 2] = 0.75 + 0.55 * size[k];
      out[i * 2 + 1] = 0.95 + 0.7 * f + (c ? c.hurt * 0.8 + c.glow * 0.8 + c.shine - (c.stun > 0 ? 0.65 : 0) : 0);
    } else if (wild[k]) {
      out[i * 2] = 1 + 0.5 * f; // as bright as in the first version
      out[i * 2 + 1] = 0.95 + f;
    } else {
      const q = charge[k] < 1 ? charge[k] : 1;
      out[i * 2] = 0.62 + 0.2 * q + 0.6 * f;
      out[i * 2 + 1] = 0.16 + 0.44 * q + 1.5 * f;
    }
  }
}

export class GLRenderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('no webgl2');
    this.gl = gl;
    this.canvas = canvas;
    this.kind = 'webgl2';
    this.halfFloat = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.progHalo = program(gl, VS_PARTICLE, FS_HALO);
    this.progCore = program(gl, VS_PARTICLE, FS_CORE);
    this.progFlesh = program(gl, VS_FLESH, FS_FLESH);
    this.progScent = program(gl, VS_QUAD, FS_SCENT);
    this.scentTex = null;
    this.progFade = program(gl, VS_QUAD, FS_FADE);
    this.progShow = program(gl, VS_QUAD, FS_SHOW);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.spBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.UNSIGNED_BYTE, false, 0, 0);
    this.lookBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lookBuf);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    this.fleshVao = gl.createVertexArray();
    gl.bindVertexArray(this.fleshVao);
    this.fleshBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fleshBuf);
    for (const k of [0, 1]) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 32, k * 16);
      gl.vertexAttribDivisor(k, 1);
    }
    gl.bindVertexArray(null);
    this.fleshData = new Float32Array(0);
    this.lookData = new Float32Array(0);
    this.quadVao = gl.createVertexArray();
    this.posData = new Float32Array(0);
    this.targets = [];
    this.cur = 0;
    this.w = 0;
    this.h = 0;
    this.colors = new Float32Array(24);
    this.maxPoint = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1] || 64;
    this.clearTrails = true;
  }

  _makeTarget(w, h) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (this.halfFloat) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok && this.halfFloat) {
      this.halfFloat = false;
      gl.deleteTexture(tex);
      gl.deleteFramebuffer(fb);
      return this._makeTarget(w, h);
    }
    return { tex, fb };
  }

  resize(w, h) {
    if (w === this.w && h === this.h) return;
    const gl = this.gl;
    for (const t of this.targets) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    this.w = w;
    this.h = h;
    this.targets = [this._makeTarget(w, h), this._makeTarget(w, h)];
    this.clearTrails = true;
  }

  setColors(rgbList) {
    this.colors.fill(0);
    rgbList.forEach((c, i) => { this.colors[i * 3] = c[0]; this.colors[i * 3 + 1] = c[1]; this.colors[i * 3 + 2] = c[2]; });
  }

  // One soft band for every joint of every creature.
  _fleshBones(sim, speck) {
    if (!sim.life) return 0;
    let need = 0;
    for (const c of sim.life.list) need += (c.count + c.body.linkLen.length) * 8;
    if (!need) return 0;
    if (this.fleshData.length < need) this.fleshData = new Float32Array(Math.round(need * 1.5));
    const out = this.fleshData, { x, y, sp, where, W, H } = sim;
    let k = 0;
    for (const c of sim.life.list) {
      const { parent, size, links, linkLen, N } = c.body, slots = c.slots;
      const band = (a, b, wide) => {
        const i = where[slots[a]], j = where[slots[b]];
        let dx = x[i] - x[j]; if (dx > W * 0.5) dx -= W; else if (dx < -W * 0.5) dx += W;
        let dy = y[i] - y[j]; if (dy > H * 0.5) dy -= H; else if (dy < -H * 0.5) dy += H;
        if (dx * dx + dy * dy > 0.004) return; // a new piece still on its way
        out[k] = x[j]; out[k + 1] = y[j]; out[k + 2] = dx; out[k + 3] = dy;
        out[k + 4] = size[b] * speck * wide; out[k + 5] = size[a] * speck * wide;
        out[k + 6] = sp[j]; out[k + 7] = sp[i];
        k += 8;
      };
      for (let s = 1; s < N; s++) if (slots[s] >= 0 && slots[parent[s]] >= 0) band(s, parent[s], 1.55);
      for (let q = 0; q < linkLen.length; q++) if (slots[links[q * 2]] >= 0 && slots[links[q * 2 + 1]] >= 0) band(links[q * 2], links[q * 2 + 1], 1.7);
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fleshBuf);
    gl.bufferData(gl.ARRAY_BUFFER, out.subarray(0, k), gl.STREAM_DRAW);
    return k / 8;
  }

  // Paint the trail map into a small picture. Returns false if there are no trails.
  _scent(sim) {
    const m = sim.life && sim.life.scent;
    if (!m || !m.live.some((v) => v)) return false;
    const gl = this.gl, px = this.scentData && this.scentData.length === m.size * 4 ? this.scentData : (this.scentData = new Uint8Array(m.size * 4));
    for (let i = 0; i < m.size; i++) {
      let r = 0, g = 0, b = 0;
      for (let l = 0; l < m.lines; l++) {
        if (!m.live[l]) continue;
        const v = m.data[l * m.size + i];
        if (v < 0.004) continue;
        const k = (v / (v + 0.7)) * 255, c = m.colors[l] * 3;
        r += this.colors[c] * k; g += this.colors[c + 1] * k; b += this.colors[c + 2] * k;
      }
      px[i * 4] = Math.min(255, r); px[i * 4 + 1] = Math.min(255, g); px[i * 4 + 2] = Math.min(255, b); px[i * 4 + 3] = 255;
    }
    gl.activeTexture(gl.TEXTURE0);
    if (!this.scentTex) {
      this.scentTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.scentTex);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT);
    }
    gl.bindTexture(gl.TEXTURE_2D, this.scentTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, m.gx, m.gy, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return true;
  }

  // view: { centerX, centerY, zoom, pxPerUnit, fadeIn, dt }
  draw(sim, view) {
    const gl = this.gl;
    const n = sim.n;
    if (this.posData.length < n * 2) {
      this.posData = new Float32Array(Math.max(n * 2, 4096));
      this.lookData = new Float32Array(Math.max(n * 2, 4096));
    }
    const pd = this.posData, x = sim.x, y = sim.y;
    for (let i = 0; i < n; i++) { pd[i * 2] = x[i]; pd[i * 2 + 1] = y[i]; }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pd.subarray(0, n * 2), gl.STREAM_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spBuf);
    gl.bufferData(gl.ARRAY_BUFFER, sim.sp.subarray(0, n), gl.STREAM_DRAW);
    fillLook(sim, this.lookData);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lookBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.lookData.subarray(0, n * 2), gl.STREAM_DRAW);
    const bones = this._fleshBones(sim, view.speckSize);

    const src = this.targets[this.cur], dst = this.targets[1 - this.cur];
    gl.viewport(0, 0, this.w, this.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.disable(gl.BLEND);
    if (this.clearTrails) {
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.clearTrails = false;
    } else {
      // 1. fade old trails
      const fade = Math.pow(view.trail, Math.min(4, view.dt * 60));
      gl.useProgram(this.progFade.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(this.progFade.u.uTex, 0);
      gl.uniform1f(this.progFade.u.uFade, fade);
      gl.uniform1f(this.progFade.u.uFloor, this.halfFloat ? 0.0015 : 1.5 / 255);
      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 2. add specks
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const ppu = view.pxPerUnit * view.zoom;
    const sx = (2 * ppu) / this.w, sy = (-2 * ppu) / this.h;
    const core = Math.max(2.2, view.speckSize * ppu);
    const halo = core * 4.2;
    const energy = view.glow;
    if (this._scent(sim)) {
      const s = this.progScent;
      gl.useProgram(s.p);
      gl.uniform1i(s.u.uTex, 0);
      gl.uniform2f(s.u.uWorld, sim.W, sim.H);
      gl.uniform2f(s.u.uCenter, view.centerX, view.centerY);
      gl.uniform2f(s.u.uSpan, this.w / ppu, this.h / ppu);
      gl.uniform1f(s.u.uGain, 0.3 * (1 - view.trail));
      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (bones) {
      const f = this.progFlesh;
      gl.bindVertexArray(this.fleshVao);
      gl.useProgram(f.p);
      gl.uniform2f(f.u.uWorld, sim.W, sim.H);
      gl.uniform2f(f.u.uCenter, view.centerX, view.centerY);
      gl.uniform2f(f.u.uScale, sx, sy);
      gl.uniform1f(f.u.uMinWidth, 1.3 / ppu);
      gl.uniform3fv(f.u.uColors, this.colors);
      gl.uniform1f(f.u.uGain, 0.17 * energy);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bones);
    }
    gl.bindVertexArray(this.vao);
    for (const [prog, size, gain] of [[this.progHalo, halo, 0.13 * energy], [this.progCore, core, 0.42]]) {
      gl.useProgram(prog.p);
      gl.uniform2f(prog.u.uWorld, sim.W, sim.H);
      gl.uniform2f(prog.u.uCenter, view.centerX, view.centerY);
      gl.uniform2f(prog.u.uScale, sx, sy);
      gl.uniform1f(prog.u.uSize, size);
      gl.uniform1f(prog.u.uMaxPoint, this.maxPoint);
      gl.uniform3fv(prog.u.uColors, this.colors);
      gl.uniform1f(prog.u.uGain, gain);
      gl.drawArrays(gl.POINTS, 0, n);
    }
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);

    // 3. to the screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.progShow.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, dst.tex);
    gl.uniform1i(this.progShow.u.uTex, 0);
    gl.uniform1f(this.progShow.u.uExposure, 1.6);
    gl.uniform1f(this.progShow.u.uFadeIn, view.fadeIn);
    const m = Math.max(this.w, this.h);
    gl.uniform2f(this.progShow.u.uAspect, this.w / m, this.h / m);
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    this.cur = 1 - this.cur;
  }
}

// A simple fallback for devices without WebGL2: plain glowing dots on a 2D canvas.
export class CanvasRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.kind = 'canvas2d';
    this.colors = [];
    this.w = 0;
    this.h = 0;
  }
  resize(w, h) { this.w = w; this.h = h; this.ctx.fillStyle = '#03070c'; this.ctx.fillRect(0, 0, w, h); }
  setColors(rgbList) {
    this.colors = rgbList.map((c) => `rgb(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0})`);
  }
  draw(sim, view) {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1 - view.trail * 0.85;
    ctx.fillStyle = '#03070c';
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.globalAlpha = view.fadeIn;
    ctx.globalCompositeOperation = 'lighter';
    const ppu = view.pxPerUnit * view.zoom;
    const size = Math.max(2, view.speckSize * ppu * 1.6);
    const cx = this.w / 2, cy = this.h / 2, W = sim.W, H = sim.H;
    for (let s = 0; s < sim.S; s++) {
      ctx.fillStyle = this.colors[s];
      ctx.beginPath();
      for (let i = 0; i < sim.n; i++) {
        if (sim.sp[i] !== s) continue;
        let dx = sim.x[i] - view.centerX; dx -= Math.round(dx / W) * W;
        let dy = sim.y[i] - view.centerY; dy -= Math.round(dy / H) * H;
        const px = cx + dx * ppu, py = cy + dy * ppu;
        ctx.rect(px - size / 2, py - size / 2, size, size);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}

export function createRenderer(canvas) {
  try {
    return new GLRenderer(canvas);
  } catch (e) {
    return new CanvasRenderer(canvas);
  }
}
