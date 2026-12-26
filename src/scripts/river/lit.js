/*
 * Two ways of drawing. In both, the letters are the picture.
 *
 * Lit: solid, rounded bodies with light on them. Bright skin gets dense letters
 * and shaded skin gets thin ones. Bodies have depth, so they can pass in front
 * of each other.
 *
 * paintLand: hills and sky in layers. Each layer has its own colour and its own
 * small vocabulary of characters.
 */
import { INDEX } from './glyphs.js';
import { clamp, mix } from './math.js';

export class Lit {
  constructor(grid) {
    this.grid = grid;
    this.light = [-0.24, -0.34];
  }
  begin() {
    const n = this.grid.W * this.grid.H;
    if (this.depth?.length !== n) {
      for (const k of ["depth", "lum", "u", "v"]) this[k] = new Float32Array(n);
      this.id = new Uint8Array(n);
      this.rgb = new Float32Array(n * 3);
      this.depth.fill(-1e6);
    } else for (let j = this.y0; j <= this.y1; j++) this.depth.fill(-1e6, j * this.grid.W + this.x0, j * this.grid.W + this.x1 + 1); // Only what the last bodies touched.
    this.x0 = this.y0 = 1e6;
    this.x1 = this.y1 = -1;
  }
  span(x, y, rx, ry) {
    const { sx, sy, W, H } = this.grid;
    const b = [Math.max(0, Math.floor((x - rx) / sx)), Math.min(W - 1, Math.ceil((x + rx) / sx)), Math.max(0, Math.floor((y - ry) / sy)), Math.min(H - 1, Math.ceil((y + ry) / sy))];
    if (b[0] <= b[1] && b[2] <= b[3]) {
      this.x0 = Math.min(this.x0, b[0]); this.x1 = Math.max(this.x1, b[1]);
      this.y0 = Math.min(this.y0, b[2]); this.y1 = Math.max(this.y1, b[3]);
    }
    return b;
  }
  /**
   * A round body. With `s` it is one bead of a limb: u is the way along and v the
   * way across. Without it u and v are the position on the face of the ball.
   */
  ball(x, y, r, z, id, s, nx = 0, ny = 0) {
    const { sx, sy, W } = this.grid, { depth, lum, u, v, light } = this, b = this.span(x, y, r, r);
    for (let j = b[2]; j <= b[3]; j++) for (let i = b[0]; i <= b[1]; i++) {
      const dx = ((i + 0.5) * sx - x) / r, dy = ((j + 0.5) * sy - y) / r, d2 = dx * dx + dy * dy;
      if (d2 > 1) continue;
      const h = Math.sqrt(1 - d2), top = z + h * r, q = j * W + i;
      if (top <= depth[q]) continue;
      depth[q] = top;
      lum[q] = clamp(0.34 + h * 0.42 + dx * light[0] + dy * light[1]);
      if (s === undefined) { u[q] = dx; v[q] = dy; } else { u[q] = s; v[q] = dx * nx + dy * ny; }
      this.id[q] = id;
    }
  }
  /** One sample of a flat shape that the page works out for itself. */
  spot(i, j, z, id, u, v, light) {
    const { W, H } = this.grid, q = j * W + i;
    if (i < 0 || j < 0 || i >= W || j >= H || z <= this.depth[q]) return;
    this.depth[q] = z; this.id[q] = id; this.u[q] = u; this.v[q] = v; this.lum[q] = light;
    this.x0 = Math.min(this.x0, i); this.x1 = Math.max(this.x1, i); this.y0 = Math.min(this.y0, j); this.y1 = Math.max(this.y1, j);
  }
  /** A small ragged square of samples, for a leaf or a blossom far away. */
  dab(i, j, n, z, id, u, light) {
    const { W, H } = this.grid, { depth } = this;
    if (i < 0 || j < 0 || i + n > W || j + n > H) return;
    if (i < this.x0) this.x0 = i; if (i + n - 1 > this.x1) this.x1 = i + n - 1; if (j < this.y0) this.y0 = j; if (j + n - 1 > this.y1) this.y1 = j + n - 1;
    for (let q = 0; q < n; q++) for (let p = 0, o = (j + q) * W + i; p < n; p++, o++) {
      if ((n > 2 && (p + q) % 4 === 0) || z <= depth[o]) continue;
      depth[o] = z; this.id[o] = id; this.u[o] = u; this.v[o] = 0; this.lum[o] = light;
    }
  }
  /** A tapering limb from one point to another. */
  limb(ax, ay, bx, by, r0, r1, z, id, s0 = 0, s1 = 1) {
    const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1, n = Math.max(2, Math.ceil(d / Math.max(1.6, Math.min(r0, r1) * 0.45)));
    for (let k = 0; k <= n; k++) { const t = k / n; this.ball(ax + dx * t, ay + dy * t, mix(r0, r1, t), z, id, mix(s0, s1, t), -dy / d, dx / d); }
  }
  /** `skin(id, u, v, light, out, x, y)` sets the colour and may return its own brightness for the letters. */
  paint(skin) {
    const { grid: { W, sx, sy }, depth, lum, u, v, id, rgb } = this, out = [0, 0, 0];
    for (let j = this.y0; j <= this.y1; j++) for (let i = this.x0, q = j * W + i; i <= this.x1; i++, q++) {
      if (depth[q] < -1e5) continue;
      const l = skin(id[q], u[q], v[q], lum[q], out, (i + 0.5) * sx, (j + 0.5) * sy) ?? lum[q], k = q * 3;
      rgb[k] = out[0]; rgb[k + 1] = out[1]; rgb[k + 2] = out[2];
      lum[q] = 0.4 + clamp(l) * 0.6;
    }
  }
  /** Lay the bodies over the cells that are already painted. `under` shows between the letters. */
  over(under, fill = 0.6) {
    const { grid } = this, { cols, rows, W, glyph, fg, bg, lut, quiet } = grid, { depth, lum, rgb } = this;
    if (this.x1 < 0) return;
    for (let y = (this.y0 / 3) | 0; y <= Math.min(rows - 1, (this.y1 / 3) | 0); y++) for (let x = this.x0 >> 1; x <= Math.min(cols - 1, this.x1 >> 1); x++) {
      let r = 0, g = 0, b = 0, n = 0, key = 0, mul = 1, part = 0;
      for (let k = 0; k < 6; k++, mul *= 5) {
        const q = (y * 3 + (k >> 1)) * W + x * 2 + (k & 1);
        if (depth[q] < -1e5) continue;
        n++; part |= 1 << k; r += rgb[q * 3]; g += rgb[q * 3 + 1]; b += rgb[q * 3 + 2];
        key += ((lum[q] * 4 + 0.5) | 0) * mul;
      }
      if (!n) continue;
      const i = y * cols + x, o = i * 4, h = Math.imul((x * 73856093) ^ (y * 19349663), 1274126177) >>> 28, back = bg[o + 3] / 255;
      r /= n; g /= n; b /= n;
      const a = (n / 6) * quiet[i], all = a + back * (1 - a), w = a / all;
      grid.split(i, part, (mix(under[0], r, fill) - bg[o]) * quiet[i], (mix(under[1], g, fill) - bg[o + 1]) * quiet[i], (mix(under[2], b, fill) - bg[o + 2]) * quiet[i]);
      bg[o] = mix(bg[o], mix(under[0], r, fill), w); bg[o + 1] = mix(bg[o + 1], mix(under[1], g, fill), w); bg[o + 2] = mix(bg[o + 2], mix(under[2], b, fill), w);
      bg[o + 3] = 255 * all;
      glyph[i] = lut[key * 3 + (h % 3)];
      fg[o] = r; fg[o + 1] = g; fg[o + 2] = b; fg[o + 3] = 255 * quiet[i];
    }
  }
}
/** Dark, base and pale tone, chosen by m (0 to 1) and then lit. */
export const skinTone = ([dark, base, pale], m, light, out) => {
  for (let i = 0; i < 3; i++) {
    const c = m < 0.5 ? mix(dark[i], base[i], m * 2) : mix(base[i], pale[i], m * 2 - 1);
    out[i] = light > 0.62 ? mix(c, pale[i], (light - 0.62) * 1.1) : c * mix(0.36, 1, light / 0.62);
  }
};

/** What a mark function sets before it returns its character. */
export const pen = { c: [0, 0, 0], a: 1, set(c, k = 0, a = 1) { this.c[0] = c[0] + k; this.c[1] = c[1] + k; this.c[2] = c[2] + k; this.a = a; } };
/**
 * `sky` holds r, g, b per cell. `layers` run from front to back; each has `top`
 * (its upper edge in pixels for every half cell), `tone`, `mark(x, y, px, py, depth)`
 * and perhaps `rim`, a colour that catches the light along its edge. `tones`
 * can hold a colour for every column instead of one `tone`. Without a
 * `sky` the cells above the land are left as they are.
 */
export const paintLand = (g, sky, skyMark, layers) => {
  const { cols, rows, cw, ch, sy, glyph, fg, bg, lut, quiet } = g, IX = INDEX, L = layers.length;
  g.part.fill(0);
  const toneOf = (k, x) => (layers[k].tones ? layers[k].tones[x] : layers[k].tone);
  for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {
    const y0 = y * ch, y1 = y0 + ch, a = x * 2, px = (x + 0.5) * cw, py = y0 + ch * 0.5, o = i * 4;
    let full = -1, edge = false, solid = 1, r = sky?.[i * 3], gg = sky?.[i * 3 + 1], b = sky?.[i * 3 + 2];
    for (let k = 0; k < L; k++) {
      const t = layers[k].top, t0 = t[a], t1 = t[a + 1];
      if (y1 <= t0 && y1 <= t1) continue;
      full = k; edge = y0 < t0 || y0 < t1;
      break;
    }
    if (!sky && full < 0) continue;
    if (full >= 0) {
      const c = toneOf(full, x);
      if (!edge) { r = c[0]; gg = c[1]; b = c[2]; }
      else {
        // The front layer covers part of this cell. Whatever is behind shows in the rest.
        let n = 0, key = 0, mul = 1, part = 0, br = r, bg2 = gg, bb = b;
        for (let k = full + 1; k < L; k++) if (py > layers[k].top[a]) { [br, bg2, bb] = toneOf(k, x); break; }
        for (let k = 0; k < 6; k++, mul *= 5) if (y0 + ((k >> 1) + 0.5) * sy > layers[full].top[a + (k & 1)]) { n++; part |= 1 << k; key += 4 * mul; }
        n /= 6;
        if (br === undefined) { [br, bg2, bb] = c; solid = n; }
        g.split(i, part, c[0] - br, c[1] - bg2, c[2] - bb);
        r = mix(br, c[0], n); gg = mix(bg2, c[1], n); b = mix(bb, c[2], n);
        const rim = layers[full].rim;
        if (rim && n > 0.1) {
          glyph[i] = lut[key * 3 + ((x * 7 + y) % 3)];
          fg[o] = rim[0]; fg[o + 1] = rim[1]; fg[o + 2] = rim[2]; fg[o + 3] = 255 * quiet[i];
          bg[o] = r; bg[o + 1] = gg; bg[o + 2] = b; bg[o + 3] = 255;
          continue;
        }
      }
    }
    pen.a = 1;
    const s = full < 0 ? skyMark(x, y, px, py) : layers[full].mark(x, y, px, py, py - layers[full].top[a]);
    glyph[i] = IX[s];
    fg[o] = pen.c[0]; fg[o + 1] = pen.c[1]; fg[o + 2] = pen.c[2]; fg[o + 3] = 255 * pen.a * quiet[i];
    bg[o] = r; bg[o + 1] = gg; bg[o + 2] = b; bg[o + 3] = 255 * solid;
    if (solid < 1) fg[o + 3] *= solid;
  }
};
/** Darken (k below 1) or brighten what is painted, inside a soft oval and only below `top`. */
export const shade = (g, x, y, rx, ry, k, top) => {
  const { cols, rows, cw, ch, fg, bg, step } = g;
  for (let j = Math.max(0, ((y - ry) / ch) | 0); j < Math.min(rows, (y + ry) / ch); j++) for (let i = Math.max(0, ((x - rx) / cw) | 0); i < Math.min(cols, (x + rx) / cw); i++) {
    const d = (((i + 0.5) * cw - x) / rx) ** 2 + (((j + 0.5) * ch - y) / ry) ** 2;
    if (d >= 1 || (top && (j + 0.5) * ch < top[i * 2])) continue;
    const m = mix(k, 1, d), o = (j * cols + i) * 4;
    for (let c = 0; c < 3; c++) { fg[o + c] *= m; bg[o + c] *= m; step[(o >> 2) * 3 + c] *= m; }
  }
};
/** Knee or elbow between two points, for a limb in two parts. */
export const joint = (ax, ay, bx, by, l1, l2, side) => {
  const dx = bx - ax, dy = by - ay, d = clamp(Math.hypot(dx, dy), 1, (l1 + l2) * 0.999);
  const a = Math.atan2(dy, dx) + side * Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [ax + Math.cos(a) * l1, ay + Math.sin(a) * l1];
};
/** How bright the scene behind some text is right now, 0 to 1. */
export const brightBehind = (g, selector) => {
  const b = document.querySelector(selector).getBoundingClientRect(), y = clamp(((b.top + b.height * 0.6) / g.ch) | 0, 0, g.rows - 1);
  const seen = [];
  for (let px = b.left; px < b.right; px += 20) {
    const o = (y * g.cols + clamp((px / g.cw) | 0, 0, g.cols - 1)) * 4;
    seen.push(0.2126 * (g.bg[o] / 255) ** 2.2 + 0.7152 * (g.bg[o + 1] / 255) ** 2.2 + 0.0722 * (g.bg[o + 2] / 255) ** 2.2);
  }
  // The middle value, so that a moon behind one word doesn't decide for all of them.
  return seen.sort((p, q) => p - q)[seen.length >> 1];
};
