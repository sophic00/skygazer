/*
 * GlyphGrid: paints a scene as a grid of text characters.
 *
 * Every cell has one character, its colour, and a colour behind it. Shapes are
 * worked out on 2 x 3 samples per cell, and `lut` gives the character whose own
 * ink is laid out most like those six samples, so an edge becomes "/" or "_"
 * and a solid area becomes "#" or "@". One WebGL draw call puts it on screen.
 *
 * Where an edge runs through a cell, the colour behind is split along the same
 * six samples, see split(). `bg` stays the average of the two sides, so whatever
 * reads or tints it doesn't have to know.
 */
const CHARS = [
  ...new Set(
    " .`',-_:;\"~^!|/\\()[]<>+=*?ilrcvxzsnuoaejtfLTYJCVUXOZSQ023689bdpqgkhmw#%&$@BMNWHKAERDPFG"
  ),
];
// Everything printable, for drawing words into the grid.
for (let c = 33; c < 127; c++) {
  const s = String.fromCharCode(c);
  if (!CHARS.includes(s)) CHARS.push(s);
}
export const INDEX = Object.fromEntries(CHARS.map((c, i) => [c, i]));
const LEVELS = 5;
/** How much of a cell a set of samples covers, 0 to 1. Bit k is sample k: left to right, then down. */
const COVER = Float32Array.from({ length: 64 }, (_, m) => [0, 1, 2, 3, 4, 5].filter((k) => (m >> k) & 1).length / 6);

const VERT = `#version 300 es
  void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAG = `#version 300 es
  precision highp float; precision highp int;
  uniform sampler2D uGlyph, uFg, uBg, uAtlas, uBack;
  uniform ivec2 uCell; uniform int uHeight;
  out vec4 o;
  void main(){
    ivec2 p = ivec2(int(gl_FragCoord.x), uHeight - 1 - int(gl_FragCoord.y));
    ivec2 c = p / uCell;
    ivec2 l = p - c * uCell;
    int g = int(texelFetch(uGlyph, c, 0).r * 255.0 + 0.5);
    float ink = texelFetch(uAtlas, ivec2(g * uCell.x + l.x, l.y), 0).a;
    vec4 f = texelFetch(uFg, c, 0), b = texelFetch(uBg, c, 0), k = texelFetch(uBack, c, 0);
    ivec2 q = l * ivec2(2, 3) / uCell;
    int part = int(k.a * 255.0 + 0.5);
    if (part != 0 && ((part >> (q.y * 2 + q.x)) & 1) == 0) b.rgb = k.rgb;
    float a = ink * f.a;
    o = vec4(f.rgb * a + b.rgb * b.a * (1.0 - a), a + b.a * (1.0 - a));
  }`;

export class GlyphGrid {
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.opts = Object.assign({ family: "monospace", weight: 500, cell: [8, 12], size: 13, set: null, fade: 16, hold: 0.07 }, opts);
    this.gl = canvas.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!this.gl) throw new Error("This page needs WebGL 2.");
    this.start();
  }

  /** Everything that lives on the graphics card. Called again if the browser took that away and gave it back. */
  start() {
    const { gl } = this;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    gl.useProgram(prog);
    gl.bindVertexArray(gl.createVertexArray());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.uCell = gl.getUniformLocation(prog, "uCell");
    this.uHeight = gl.getUniformLocation(prog, "uHeight");
    ["uGlyph", "uFg", "uBg", "uAtlas", "uBack"].forEach((name, i) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(prog, name), i);
    });
    this.pw = 0; // The characters are gone too, so resize() draws them again.
    this.resize();
  }

  resize() {
    const { gl, canvas, opts } = this;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3); // Phones have 3. Only the graphics card notices, the number of cells is the same.
    this.width = rect.width;
    this.height = rect.height;
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    // Characters grow a little on big screens, so the work per frame stays the same.
    // `low` is the height under which a wide screen, like a phone on its side, gets small characters too.
    const small = rect.width < 640 || (rect.height < (opts.low || 0) && rect.width > rect.height * 1.2);
    // On a slow device they `grow`, see keepUp() in scene.js. On a phone only one step, or the name can't be read.
    this.maxGrow = small ? 1.2 : 1.7;
    const scale = (small ? 0.8 : Math.min(2, Math.max(1, Math.sqrt((rect.width * rect.height) / 1.3e6)))) * Math.min(opts.grow || 1, this.maxGrow);
    const pw = Math.round(opts.cell[0] * scale * dpr);
    const ph = Math.round(opts.cell[1] * scale * dpr);
    this.cw = pw / dpr;
    this.ch = ph / dpr;
    this.cols = Math.ceil(canvas.width / pw);
    this.rows = Math.ceil(canvas.height / ph);
    // Samples: 2 x 3 in every cell.
    this.W = this.cols * 2;
    this.H = this.rows * 3;
    this.sx = this.cw / 2;
    this.sy = this.ch / 3;
    const n = this.cols * this.rows;
    this.glyph = new Uint8Array(n);
    this.fg = new Uint8ClampedArray(n * 4);
    this.bg = new Uint8ClampedArray(n * 4);
    this.part = new Uint8Array(n); // Which samples are in front, one bit each. 0 is a cell without an edge.
    this.step = new Float32Array(n * 3); // The colour in front minus the colour behind.
    this.quiet = new Float32Array(n).fill(1);
    // What is on screen now. It eases towards the arrays above, see flush().
    this.seen = { glyph: new Uint8Array(n), fg: new Uint8ClampedArray(n * 4), bg: new Uint8ClampedArray(n * 4), back: new Uint8ClampedArray(n * 4) };
    this.now = new Float32Array(n * 11);
    this.age = new Float32Array(n);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2i(this.uCell, pw, ph);
    gl.uniform1i(this.uHeight, canvas.height);
    if (this.pw !== pw || this.ph !== ph) this.buildAtlas(pw, ph, opts.size * scale * dpr);
  }

  buildAtlas(pw, ph, size) {
    this.pw = pw;
    this.ph = ph;
    const { gl, opts } = this;
    const c = document.createElement("canvas");
    c.width = pw * CHARS.length;
    c.height = ph;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.font = `${opts.weight} ${size}px ${opts.family}`;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillStyle = "#fff";
    CHARS.forEach((s, i) => {
      g.save();
      g.beginPath();
      g.rect(i * pw, 0, pw, ph);
      g.clip();
      g.fillText(s, (i + 0.5) * pw, Math.round(ph * 0.8));
      g.restore();
    });
    gl.activeTexture(gl.TEXTURE3);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);

    // How much ink does each character put in each of the six parts of its cell?
    const allowed = [...(opts.set || CHARS.slice(0, 88).join(""))].map((s) => INDEX[s]);
    if (!allowed.includes(0)) allowed.unshift(0);
    const shapes = allowed.map((gi) => {
      const d = g.getImageData(gi * pw, 0, pw, ph).data;
      const v = [0, 0, 0, 0, 0, 0], count = [0, 0, 0, 0, 0, 0];
      for (let y = 0; y < ph; y++)
        for (let x = 0; x < pw; x++) {
          const k = Math.min(2, ((y * 3) / ph) | 0) * 2 + Math.min(1, ((x * 2) / pw) | 0);
          v[k] += d[(y * pw + x) * 4 + 3] / 255;
          count[k]++;
        }
      return v.map((a, k) => a / count[k]);
    });
    const top = Math.max(...shapes.map((v) => v.reduce((a, b) => a + b) / 6));
    for (const v of shapes) for (let k = 0; k < 6; k++) v[k] = Math.min(1.15, v[k] / top);

    // Look-up table from quantised samples to the best three characters.
    const size6 = LEVELS ** 6;
    this.lut = new Uint8Array(size6 * 3);
    const want = [0, 0, 0, 0, 0, 0];
    for (let i = 1; i < size6; i++) {
      let n = i;
      for (let k = 0; k < 6; k++) {
        want[k] = (n % LEVELS) / (LEVELS - 1);
        n = (n / LEVELS) | 0;
      }
      let b0 = 9, b1 = 9, b2 = 9, i0 = 0, i1 = 0, i2 = 0;
      for (let s = 0; s < shapes.length; s++) {
        const v = shapes[s];
        let e = 0;
        for (let k = 0; k < 6; k++) e += (v[k] - want[k]) * (v[k] - want[k]);
        if (e < b0) { b2 = b1; i2 = i1; b1 = b0; i1 = i0; b0 = e; i0 = s; }
        else if (e < b1) { b2 = b1; i2 = i1; b1 = e; i1 = s; }
        else if (e < b2) { b2 = e; i2 = s; }
      }
      this.lut[i * 3] = allowed[i0];
      this.lut[i * 3 + 1] = allowed[b1 < b0 + 0.12 ? i1 : i0];
      this.lut[i * 3 + 2] = allowed[b2 < b0 + 0.12 ? i2 : i0];
    }
  }

  /** Fade the picture behind page text. Boxes are in canvas pixels. */
  setQuiet(boxes, floor = 0.15, soft = 40) {
    const { cols, rows, cw, ch, quiet } = this;
    for (let y = 0, i = 0; y < rows; y++)
      for (let x = 0; x < cols; x++, i++) {
        let m = 1;
        const px = (x + 0.5) * cw, py = (y + 0.5) * ch;
        for (const b of boxes) {
          const dx = Math.max(b.left - px, 0, px - b.right), dy = Math.max(b.top - py, 0, py - b.bottom);
          const t = Math.min(1, Math.hypot(dx, dy) / soft);
          m = Math.min(m, floor + (1 - floor) * t * t * (3 - 2 * t));
        }
        quiet[i] = m;
      }
  }

  /** An edge runs through cell i: the samples in `part` differ from the rest by this much. All or none of them is no edge. */
  split(i, part, r, g, b) {
    this.part[i] = part === 63 ? 0 : part;
    this.step[i * 3] = r;
    this.step[i * 3 + 1] = g;
    this.step[i * 3 + 2] = b;
  }

  /** Set one character directly. */
  cell(x, y, s, r, g, b, a = 1) {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return;
    const i = y * this.cols + x, o = i * 4;
    this.glyph[i] = INDEX[s] ?? 0;
    this.fg[o] = r;
    this.fg[o + 1] = g;
    this.fg[o + 2] = b;
    this.fg[o + 3] = 255 * a;
  }

  /**
   * Ease the screen towards the new picture. Colours and edges cross-fade, and
   * a character stays put for a moment before it may change, so a moving shape
   * glides over the grid without flickering.
   */
  ease(dt) {
    const { glyph, fg, bg, part, step, seen, now, age, opts } = this;
    const k = 1 - Math.exp(-dt * opts.fade), n = glyph.length;
    for (let i = 0; i < n; i++) {
      const o = i * 4, p = i * 11, a = fg[o + 3], b = bg[o + 3], m = part[i];
      // Nothing here, and nothing coming.
      if (!a && !b && !now[p + 3] && !now[p + 7]) continue;
      age[i] += dt;
      if (a > 0 && glyph[i] !== seen.glyph[i] && (age[i] > opts.hold || now[p + 3] < 40)) {
        seen.glyph[i] = glyph[i];
        age[i] = 0;
      }
      // A cell that was empty takes its colour at once and only fades in.
      const kf = now[p + 3] < 6 ? 1 : k, kb = now[p + 7] < 6 ? 1 : k;
      if (a > 0) for (let c = 0; c < 3; c++) now[p + c] += (fg[o + c] - now[p + c]) * kf;
      if (b > 0) {
        if (m || seen.back[o + 3]) {
          const cover = COVER[m];
          let apart = 0;
          for (let c = 0; c < 3; c++) {
            if (!seen.back[o + 3]) now[p + 8 + c] = now[p + 4 + c]; // A new edge opens in what was one colour.
            const d = m ? step[i * 3 + c] : 0;
            now[p + 4 + c] += (bg[o + c] + d * (1 - cover) - now[p + 4 + c]) * kb;
            now[p + 8 + c] += (bg[o + c] - d * cover - now[p + 8 + c]) * kb;
            seen.back[o + c] = now[p + 8 + c];
            apart += Math.abs(now[p + 4 + c] - now[p + 8 + c]);
          }
          // An edge that has gone keeps its place until both sides have faded into one.
          if (m) seen.back[o + 3] = m; else if (apart < 3) seen.back[o + 3] = 0;
        } else for (let c = 0; c < 3; c++) now[p + 4 + c] += (bg[o + c] - now[p + 4 + c]) * kb;
      }
      now[p + 3] += (a - now[p + 3]) * k;
      now[p + 7] += (b - now[p + 7]) * k;
      if (!a && now[p + 3] < 1) now[p + 3] = 0;
      if (!b && now[p + 7] < 1) now[p + 7] = 0;
      for (let c = 0; c < 4; c++) {
        seen.fg[o + c] = now[p + c];
        seen.bg[o + c] = now[p + 4 + c];
      }
    }
  }

  flush(dt = 1e3) {
    this.ease(dt);
    const { gl, cols, rows, seen } = this;
    const up = (unit, internal, format, data) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, cols, rows, 0, format, gl.UNSIGNED_BYTE, data);
    };
    up(0, gl.R8, gl.RED, seen.glyph);
    up(1, gl.RGBA, gl.RGBA, seen.fg);
    up(2, gl.RGBA, gl.RGBA, seen.bg);
    up(4, gl.RGBA, gl.RGBA, seen.back);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
