/*
 * The river. Someone sends a paper boat down it, once in every season of a life,
 * and in winter the boats come back with lights in them. The name on the water is
 * the page's own h1.
 */
import { INDEX } from './glyphs.js';
import { brightBehind, joint, Lit, paintLand, pen, shade, skinTone } from './lit.js';
import { clamp, hash2, hex, mix, mixRgb, noise2, seeded, smooth } from './math.js';
import { boxesOf, runScene } from './scene.js';

const NAME = document.querySelector("h1").textContent.trim();
const canvas = document.getElementById("scene");
/** The fonts come from the page, where Astro gives them their real names. */
const font = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const SERIF = font("--font-serif"), GLYPHS = font("--font-glyph");
const hush = (s) => s.grid.setQuiet(boxesOf(canvas, ".byline a, .controls > *"), .1, 40);

/* ---------- four seasons, which are also four hours of one day ---------- */
const look = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" ? hex(v) : v]));
const YEAR = [
  look({ top: "#3557ad", mean: "#d08fbd", low: "#ffbd72", far: "#66609f", mid: "#478a74", bank: "#205049", water: "#30507c", light: "#fff8ea", leaf: "#f77f9f", leaf2: "#ffe0e6", stone: "#b3a78f", grass: "#1f3a30", blade: "#6f9a5c", orb: "#ffe2a0", glow: "#ffe2a0", sunX: .56, sunY: .43, leafy: .8, big: .4, snow: 0, star: 0, day: 1 }),
  look({ top: "#1560b0", mean: "#3fb0d8", low: "#fff0b8", far: "#3c668f", mid: "#2f8558", bank: "#124a3c", water: "#0e5580", light: "#fffde8", leaf: "#3f8a3f", leaf2: "#a4cf5a", stone: "#cdbb92", grass: "#17382a", blade: "#7fb04c", orb: "#fffbe0", glow: "#78c8ee", sunX: .5, sunY: .1, leafy: 1, big: 1, snow: 0, star: 0, day: 1 }),
  look({ top: "#372f59", mean: "#a4585c", low: "#ffb15a", far: "#74506a", mid: "#8a4b36", bank: "#5b2f25", water: "#432839", light: "#ffe9b8", leaf: "#d9641f", leaf2: "#ffc04a", stone: "#97755f", grass: "#241722", blade: "#b0713a", orb: "#ffd98a", glow: "#ffd98a", sunX: .5, sunY: .47, leafy: .72, big: .7, snow: 0, star: .25, day: 0 }),
  look({ top: "#0a1430", mean: "#23375c", low: "#7389ab", far: "#8397b3", mid: "#4a5f80", bank: "#22314d", water: "#0f1c38", light: "#e9f2ff", leaf: "#c7d6ea", leaf2: "#f4f8ff", stone: "#b9c6da", grass: "#101a30", blade: "#8da1c2", orb: "#f3f6ff", glow: "#f3f6ff", sunX: .52, sunY: .16, leafy: 0, big: .3, snow: 1, star: 1, day: 0 }),
];
let age = 0, turn = 0, L = YEAR[0]; // Who is coming, and how far the year has turned (0 to 4, then round again).
function season() {
  const i = Math.floor(turn) % 4, t = turn - Math.floor(turn), a = YEAR[i], b = YEAR[(i + 1) % 4], out = {};
  for (const k in a) out[k] = Array.isArray(a[k]) ? mixRgb(a[k], b[k], t) : mix(a[k], b[k], t);
  return out;
}

/* ---------- the place ---------- */
let D = {}, named = new Uint8Array(0), inkAt = -9, lit, tops = [], gtop, land, spit, mask, disp, foam, sky, skyFor = null, tree = [], buds = [], reeds = [];
/** `at` counts bends in the river: 0 is the first, 1 the next. In between, the view floats down with the boat. */
const view = { at: 0, t: 0, on: false, from: 0, turn: 0 }, FAR = .07, MID = .22, BANK = .55, NEAR = .9, TRIP = 17, LOW = 500;
const slide = (k, stop) => k * (stop - view.at) * D.P;
function layout(s) {
  const { width: w, height: h, W, H, cols, rows, ch, sx, sy } = s.grid, low = h < LOW && w > h * 1.2, small = w < 700 && !low, r = seeded(5);
  // On a phone on its side the grass is taller, to hold the links. The river moves up and the sky gives the room.
  const line = Math.round((h * (low ? .43 : small ? .5 : .555)) / ch) * ch, ys = h * (low ? .665 : small ? .665 : .765), shore = w * (small ? .33 : .265), was = D;
  D = { w, h, small, low, line, lr: Math.round(line / ch), ys, shore, H: Math.min(h * .285, w * .42), front: low ? h - 46 : h * (small ? .885 : .925), P: w * (small ? 4 : 3), calm: clamp(w / 1000, .45, 1), gust: 0, placed: null };
  D.lane = line + (h - line) * Math.min(.2, (ys - h * .085 - 22 - line) / (h - line)); // The gravel passes below this, so boats here never run into it.
  D.reed = (4 * (w + 80)) / D.P; // The grass at your feet passes fastest, and is back in place at every bend.
  tops = [0, 1, 2].map(() => new Float32Array(W)); gtop = new Float32Array(W); land = new Uint8Array(W * H);
  // The name, as light on the water.
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const k = c.getContext("2d", { willReadFrequently: true });
  k.scale(1 / sx, 1 / sy); k.font = `800 100px ${SERIF}`;
  const size = (w * (small ? .88 : .52) / k.measureText(NAME).width) * 100;
  k.font = `800 ${size}px ${SERIF}`; k.textAlign = "center"; k.textBaseline = "alphabetic";
  D.name = { x: w * (small ? .5 : .7), y: low ? D.front - h * .055 : h * (small ? .835 : .872), size };
  D.clear = D.name.y - size * .68; // Above this line a boat no longer covers the name.
  k.fillText(NAME, D.name.x, D.name.y);
  const a = k.getImageData(0, 0, W, H).data;
  mask = new Uint8Array(W * H);
  for (let i = 0; i < mask.length; i++) mask[i] = a[i * 4 + 3] > 120 ? 1 : 0;
  // The gravel, worked out once and then moved along. It holds one page to the left of the bend and half a page to the right.
  // On a phone the name is in the way, so the gravel draws in beside it and follows the edge of the page down to the grass.
  const neck = Math.max(h * .05, D.clear - 6 - ys);
  spit = new Uint8Array(((W * 3) >> 1) * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < (W * 3) >> 1; i++) {
    const x = (i - W + .5) * sx, y = (j + .5) * sy, back = (y - ys) / (small ? (y > ys ? neck : h * .085) : h * .16);
    const tip = shore + w * .012 - (back < 0 ? w * .5 * back * back : small ? w * (.305 * smooth(0, 1, back) - .055 * smooth(.95, 2.3, back)) : w * .1 * back ** 1.5) + (noise2(y * .05, 3) - .5) * w * .02;
    if (y > path(x) - 9 - 5 * noise2(x * .04 + 90, 9) && x < tip) spit[j * ((W * 3) >> 1) + i] = 1;
  }
  disp = new Float32Array(cols * rows); foam = new Float32Array(cols * rows);
  // One big tree on the far side. Its branches are grown once and then only sway.
  tree = []; buds = [];
  const tall = Math.min(h * (low ? .345 : .44), w * .62), root = [w * (small ? .76 : .845), line + 3];
  const grow = (x, y, dir, len, rad, depth) => {
    const nx = x + Math.cos(dir) * len, ny = y + Math.sin(dir) * len;
    tree.push([x, y, nx, ny, rad, rad * .68]);
    if (depth > 2) for (let i = 0; i < 9 + depth * 3; i++) { const t = r(), e = tall * (.03 + .035 * depth) * r(), q = r() * 6.283; buds.push({ x: mix(x, nx, t) + Math.cos(q) * e * 1.2, y: mix(y, ny, t) + Math.sin(q) * e, k: r(), q: r(), pale: r() }); }
    if (depth > 5 || len < tall * .03) return;
    const n = depth < 1 ? 3 : r() > .35 ? 2 : 3;
    for (let i = 0; i < n; i++) grow(nx, ny, dir + (n === 1 ? 0 : (i / (n - 1) - .5)) * (1.15 + r() * .5) + (r() - .5) * .35 - Math.cos(dir) * .1, len * (.66 + r() * .18), rad * (.52 + r() * .14), depth + 1);
  };
  grow(root[0], root[1], -1.68, tall * .27, tall * .034, 0);
  D.root = root; D.tall = tall;
  reeds = Array.from({ length: Math.round(w / 15) }, () => { const u = r(), x = (u < .6 ? (r() ** 1.5) * .24 : 1 - (r() ** 1.5) * .2) * w; return { x, n: 3 + Math.floor(r() * 9 * (1 - .6 * Math.min(x, w - x) / (w * .24))), p: r() * 6, head: r() > .6 }; });
  if (was.w) {
    for (const p of [me, mate]) { p.x += shore - was.shore; for (const f of p.feet) f.x += shore - was.shore; }
    const onto = (y) => line + ((y - was.line) / (was.h - was.line)) * (h - line); // Boats keep their place on the water, also when a phone is turned.
    for (const b of boats) { b.x *= w / was.w; b.y = onto(b.y); b.to = onto(b.to); }
  }
  hush(s);
  lit ||= new Lit(s.grid);
  skyFor = null;
}
/** Everything that moves past while the view floats on: hills, far bank, gravel and grass. */
function place(g) {
  if (D.placed === view.at) return;
  D.placed = view.at;
  const { W, H, sx, sy } = g, { w, h, line, front } = D, cam = view.at * D.P, SW = (W * 3) >> 1;
  for (let i = 0; i < W; i++) {
    const x = (i + .5) * sx, xf = x + cam * FAR, xm = x + cam * MID, xb = x + cam * BANK, a = 1 - Math.abs(noise2(xf * .0036 + 5, 3) * 2 - 1), b = 1 - Math.abs(noise2(xf * .018, 8) * 2 - 1);
    let crown = 0; // Trees along the far bank, each a round head.
    for (const [gap, k, seed] of [[34, 1, 3], [23, .72, 40]]) { const q = Math.floor(xb / gap + seed * .37), c = (xb / gap + seed * .37 - q - .5) * 2; crown = Math.max(crown, Math.sqrt(1 - c * c) * k * (.35 + .65 * hash2(q, seed))); }
    tops[0][i] = line - h * (.012 + .062 * crown + .02 * noise2(xb * .01, 4));
    tops[1][i] = line - h * (.06 + .13 * noise2(xm * .0036 + 22, 21) + .012 * (1 - Math.abs(noise2(xm * .018, 8) * 2 - 1)));
    tops[2][i] = line - h * (.1 + .2 * a * a + .045 * b);
    gtop[i] = front - h * .05 * (1 - smooth(0, .34, x / w)) - h * .035 * smooth(.72, 1, x / w) + 7 * noise2((x + cam * D.reed) * .03, 1);
  }
  const stop = slide(NEAR, Math.floor(view.at)) > -w * .5 ? Math.floor(view.at) : Math.floor(view.at) + 1, by = Math.round(slide(NEAR, stop) / sx);
  D.spitBy = by;
  for (let j = 0, q = 0; j < H; j++) { const y = (j + .5) * sy; for (let i = 0; i < W; i++, q++) { const m = i - by + W; land[q] = y > gtop[i] ? 2 : m >= 0 && m < SW && spit[j * SW + m] ? 1 : 0; } }
}
/** Where feet go: down the gravel, then along the bed of the river, which gets deeper. */
function path(x) {
  const e = (D.shore - x) / D.shore;
  if (e <= 0) return D.ys + (x - D.shore) * .3;
  return D.ys - Math.min(1, e) ** 1.4 * D.h * .085 + (e > 1 ? (-x / (D.w * .5)) ** 1.5 * (D.front - D.ys + D.h * .1) : 0); // Off the page the gravel sinks back into the grass.
}

/* ---------- the people ---------- */
const AGES = [ // Height, speed, stoop, how deep they go, how long they stand.
  { tall: .6, wide: 1.24, pace: .78, stoop: 0, deep: .15, stay: 7, head: 1.32, hair: hex("#3a2118"), stick: 0 },
  { tall: .93, wide: 1, pace: .6, stoop: .02, deep: .17, stay: 7, head: 1.04, hair: hex("#2c1a16"), stick: 0 },
  { tall: 1, wide: 1.14, pace: .5, stoop: .1, deep: .165, stay: 9.5, head: 1, hair: hex("#7d6f69"), stick: 0 },
  { tall: .9, wide: 1.06, pace: .3, stoop: .34, deep: .13, stay: 13, head: 1.04, hair: hex("#f0f0ee"), stick: 1 },
];
const COMPANY = [ // Who comes along: nobody, someone, a child, nobody.
  null,
  { tall: .87, wide: .96, pace: .62, stoop: .02, deep: 0, head: 1.06, hair: hex("#8a4a26"), stick: 0, gap: .36, coat: ["#7d715c", "#efe3c8", "#ffffff"].map(hex) },
  { tall: .54, wide: 1.2, pace: .9, stoop: 0, deep: 0, head: 1.34, hair: hex("#2c1a16"), stick: 0, gap: .34, coat: ["#0f3a44", "#2f93a0", "#aee6e0"].map(hex) },
  null,
];
const someone = () => ({ x: 0, y: 0, face: 1, bow: 0, reach: 0, swing: 0, out: 0, feet: [{ x: 0, up: 0 }, { x: 0, up: 0 }] });
const me = someone(), mate = someone();
let phase = "come", wait = 0, hurry = false, through = false, here = 0, rings = [], bits = [], boats = [], lead = null, sent = false, lastDip = 0, dragged = null;
const fish = { x: 0, y: -99, vx: 0, vy: 0, from: 0, next: 4 };
const height = () => D.H * AGES[age].tall, goal = () => D.shore + (AGES[age].deep * height()) / .3;

function ring(x, y, max, a = 1) { rings.push({ x, y, r: 3, max, a, k: a }); if (rings.length > 26) rings.shift(); }
function enter(p) { phase = p; wait = 0; }
/** Put someone at x, standing still. */
function set(p, x) { p.x = x; p.face = 1; p.bow = p.reach = p.swing = p.out = 0; for (const f of p.feet) { f.x = x; f.up = 0; } }
function walk(p, A, vx, dt, ox) {
  const { ys, shore } = D, H = D.H * A.tall, before = p.x;
  p.x += vx * dt;
  p.swing += (clamp(Math.abs(p.x - before) / dt / (H * .45)) - p.swing) * .07;
  p.y = path(p.x) - H * (.47 - .05 * A.stoop) + Math.sin(p.x / (H * .14)) * H * .008;
  const S = (A.stick ? .34 : .56) * H, dir = p.face < 0 ? -1 : 1;
  p.feet.forEach((f, i) => {
    let fx, up = 0;
    if (p.swing < .05) fx = p.x + (i ? .06 : -.06) * H;
    else { const k = (dir * p.x) / S + i * .5, n = Math.floor(k), go = clamp((k - n - .58) / .42); fx = dir * ((n - i * .5) * S + .15 * H + smooth(0, 1, go) * S); up = Math.sin(go * Math.PI) * H * .06; }
    const was = f.up;
    f.x += (fx - f.x) * .28; f.up += (up - f.up) * .4;
    if (f.x > shore + 6 && was > H * .012 && f.up <= H * .012) ring(f.x + ox, ys + 2, H * 1.5);
  });
}
function step(s, dt) {
  const { time, pointer } = s, { w, h, ys, shore, line } = D, A = AGES[age], H = height(), fast = hurry ? 2.4 : 1;
  wait += dt * fast;
  let vx = 0;
  if (phase === "come") {
    const left = goal() - me.x;
    vx = A.pace * H * (me.x > shore ? .62 : 1) * smooth(-6, H * .3, left) * fast;
    if (left < 3) { enter("stand"); hurry = through; through = sent = false; }
  } else if (phase === "stand") {
    if (!sent && wait > 2.1) { sent = true; lead = { x: me.x + H * .42, y: ys + 7, to: D.lane, vx: 6, q: Math.random() * 9, a: 0, k: 1 }; boats.push(lead); ring(lead.x, lead.y, 120, 1); }
    if (sent && (wait > A.stay || hurry)) enter("leave");
  } else if (phase === "leave") {
    vx = -A.pace * H * (me.x > shore ? .7 : 1.05) * smooth(0, .8, wait) * fast;
    if (!view.on && wait > 1.4) { Object.assign(view, { on: true, t: 0, from: here, turn: age }); if (age === 2) lights(); }
    if (view.on && view.t > .5) enter("years");
  }
  // The view floats after the boat, and a part of the year goes by.
  if (view.on) {
    view.t = Math.min(1, view.t + (dt / TRIP) * (hurry ? 2.2 : 1));
    view.at = view.from + smooth(0, 1, view.t);
    turn = view.turn + clamp((view.t - .06) / .82);
    if (phase === "years" && view.t > .88) { // The next time. They have grown, and so has the river.
      age = (age + 1) % 4; here++; if (!age) { turn -= 4; view.turn -= 4; }
      set(me, -slide(NEAR, here) - height() * .5); set(mate, me.x - height() * .5); enter("come");
    }
    if (view.t >= 1) { view.on = false; view.at = here; turn = age; }
  }

  const ox = slide(NEAR, here), turned = phase === "leave" && wait > .2 ? -1 : 1, bend = phase === "stand" ? smooth(.5, 1.9, wait) * (1 - smooth(2.3, 3.8, wait)) : 0;
  me.face += (turned - me.face) * .07;
  me.bow += ((phase === "stand" && wait > .8 ? 1 : me.x > shore - H * .3 ? .45 : 0) - me.bow) * .03;
  me.reach += (bend - me.reach) * .12;
  me.out += (((age === 0 || age === 3) && me.x > shore - 10 ? 1 : 0) * me.swing - me.out) * .05; // Arms out for balance.
  walk(me, A, vx, dt, ox);
  const C = COMPANY[age];
  if (C) {
    const pace = D.H * .75 * fast; // Always a step behind.
    mate.face += (turned - mate.face) * .055;
    mate.bow += (me.bow * .8 - mate.bow) * .02;
    walk(mate, C, clamp((me.x - C.gap * D.H - mate.x) * 2.2, -pace, pace), dt, ox);
  }
  if (me.x > shore + 8 && me.x + ox > 0 && time - lastDip > 1.5) { lastDip = time; ring(me.x + ox, ys + 2, H * (phase === "stand" ? 1.9 : 1.1), .7); }
  // Your cursor trails in the water.
  if (pointer.active && pointer.y > line + 8) { if (!dragged || Math.hypot(pointer.x - dragged[0], pointer.y - dragged[1]) > 34) { dragged = [pointer.x, pointer.y]; ring(pointer.x, pointer.y, 80 + 120 * depth(pointer.y), .8); } } else dragged = null;
  for (const q of rings) { q.x += flow(q.y) * .55 * dt; q.r += (34 + 62 * depth(q.y)) * dt; q.a = q.k * Math.max(0, 1 - q.r / q.max); }
  rings = rings.filter((q) => q.a > .02);

  // Boats ride the current. The view keeps the newest one near the middle.
  for (const b of boats) {
    if (b.wait !== undefined) b.k += ((view.on && view.t < .9 ? 1.25 : age === 3 && phase !== "leave" ? .2 : .9) - b.k) * .02; // In winter they linger.
    const near = b === lead && b.y > D.clear; // A push sends it out past the name first, and then the current takes it.
    const to = view.on || b.x < shore * 1.4 ? Math.min(b.to, D.lane) : b.to; // Round the gravel, not through it.
    let go = flow(b.y) * b.k * (near ? .1 : 1);
    if (b === lead && view.on) go = clamp((w * .57 - b.x) * .7, -50 * D.calm, 240);
    else if (b === lead && sent && phase !== "come") { // A narrow river has little room, so it gets to the edge only when the view sets off after it.
      const left = (phase === "stand" ? A.stay - wait : -wait) + 1.4;
      go = Math.min(go, Math.max(0, ((w * .86 - b.x) * 1.5) / Math.max(.3, left)));
    }
    b.vx += (go - b.vx) * .03; b.x += b.vx * dt; b.y += (to - b.y) * (near ? .75 : D.small ? .24 : .16) * dt; b.a += ((b.wait > 0 ? 0 : 1) - b.a) * (b.wait === undefined ? .2 : .012);
    if (b.wait > 0) b.wait -= dt;
  }
  boats = boats.filter((b) => b.x < w + 60);
  // In summer the fish jump.
  if (fish.y > -90) {
    fish.x += fish.vx * dt; fish.y += fish.vy * dt; fish.vy += 330 * dt;
    if (fish.y > fish.from && fish.vy > 0) { ring(fish.x, fish.from, 170, 1.1); ring(fish.x, fish.from, 90, .8); fish.y = -99; s.cut(fish); }
  } else if (turn % 4 > .7 && turn % 4 < 1.4) fish.next -= dt;
  if (fish.y <= -90 && fish.next < 0) {
    fish.next = 4 + Math.random() * 5; fish.x = w * (D.small ? .4 + .35 * Math.random() : .42 + .3 * Math.random()); fish.from = fish.y = line + (h - line) * (.12 + .16 * Math.random()); fish.vx = 70 + 40 * Math.random(); fish.vy = -150 - 40 * Math.random(); ring(fish.x, fish.y, 120, 1); s.cut(fish);
  }

  // Petals, then leaves, then snow. What lands on the water leaves with it.
  const drift = (view.at - (D.was ?? view.at)) * D.P * BANK, stand = slide(BANK, Math.round(view.at)); D.was = view.at;
  const now = Math.round(turn) % 4, many = [.1, .012, .16, .75][now] * (D.small ? .5 : 1);
  if (Math.random() < many && bits.length < 260) {
    if (now === 3) bits.push({ kind: 3, x: Math.random() * w * 1.1, y: -6, vx: 0, vy: 26 + Math.random() * 30, land: line + Math.random() ** .7 * (h - line), wet: 0, q: Math.random() * 9 });
    else { const b = buds[(Math.random() * buds.length) | 0]; if (b.k < L.leafy + .1) bits.push({ kind: now, x: b.x + stand, y: b.y, vx: 0, vy: 10, land: line + 8 + Math.random() ** 1.2 * (h * .34), wet: 0, q: Math.random() * 9 }); }
  }
  for (const b of bits) {
    if (b.wet) { b.wet += dt; b.x += flow(b.y) * dt; b.y += Math.sin(time * .8 + b.q) * 3 * dt; continue; }
    const wind = Math.sin(time * .5) * 14 - 16 + Math.sin(time * 1.9 + b.q) * (b.kind === 3 ? 12 : 34);
    b.vx += (wind - b.vx) * .04; b.x += b.vx * dt - drift;
    b.y += (b.kind === 3 ? b.vy : 30 + 16 * Math.sin(time * 2.3 + b.q)) * dt;
    if (b.y > b.land) { b.wet = .01; if (b.kind !== 3) ring(b.x, b.y, 26 + 40 * depth(b.y), .5); }
  }
  bits = bits.filter((b) => b.x < w + 20 && b.y < h && !(b.kind === 3 && b.wet > .25) && b.x > -60);
}
/** In winter all the boats come back, with lights in them. They catch up with the view as it gets dark. */
function lights() {
  const { w, h, line } = D, n = D.small || D.low ? 9 : 13; // Besides the newest one, which is already on its way.
  for (let i = 0; i < n; i++) {
    const to = line + (h - line) * (.035 + .25 * Math.random()), y = Math.min(to, D.lane), k = 1.25, x = w * (.04 + .9 * ((i + Math.random()) / n));
    boats.push({ x: x - flow(y) * k * TRIP, y, to, vx: flow(y) * k, q: Math.random() * 9, a: 0, k, wait: 3 + Math.random() * 9 });
  }
}
/** 0 at the far bank, 1 at your feet. Near water moves faster and has longer waves. On a narrow screen it is all slower. */
function depth(y) { return clamp((y - D.line) / (D.h - D.line)); }
function flow(y) { return (24 + 96 * depth(y)) * D.calm; }

/* ---------- drawing ---------- */
/** The buttons are pale, so where the sky behind them is bright it is darkened a little, only there. */
let behind = 1, veiled = 1, veilAt = 0;
function veil(g, time) {
  veiled += (Math.min(1, (.11 / Math.max(.01, behind)) ** (1 / 2.2)) - veiled) * (1 - Math.exp(-Math.abs(time - veilAt) * 9)); veilAt = time;
  if (Math.abs(veiled - 1) < .01) return;
  const b = document.querySelector(".controls").getBoundingClientRect();
  shade(g, b.left + b.width / 2, b.top + b.height / 2, b.width * 1.1, b.height * 1.9, veiled);
}
const COAT = [hex("#5a1512"), hex("#d3402b"), hex("#ffb48c")], SKIN = [hex("#5c2f20"), hex("#c98a62"), hex("#ffe0bd")], CLOTH = [hex("#14171f"), hex("#3c4254"), hex("#8b94a8")], WOOD = [hex("#1c1413"), hex("#54403a"), hex("#a58c79")];
const up = (c, k) => [c[0] + k, c[1] + k, c[2] + k];

function draw(s) {
  const { grid: g, time } = s, { cols, rows, W, cw, ch, sx, sy, glyph, fg, bg, quiet, lut } = g, { w, h, line, lr, ys, shore } = D, IX = INDEX, n = cols * rows;
  L = season();
  place(g);
  g.opts.fade = view.on ? 20 + 26 * Math.sin(Math.PI * view.t) : 20; // Less trailing while everything moves.
  const cam = view.at * D.P, on = (k) => Math.round((cam * k) / cw), farX = on(FAR), midX = on(MID), bankX = on(BANK), ox = slide(NEAR, here);
  const orb = { x: w * (D.small ? .3 : L.sunX), y: h * (D.small ? Math.max(.13, L.sunY) : D.low ? L.sunY * .78 : L.sunY), r: h * mix(.052, .04, L.snow) };
  if (sky?.length !== n * 3) { sky = new Float32Array(n * 3); skyFor = null; }
  if (skyFor === null || Math.abs(skyFor - turn) > .004) {
    skyFor = turn;
    const across = Float32Array.from({ length: cols }, (_, x) => Math.exp(-((((x + .5) * cw - orb.x) / (w * .24)) ** 2)) * mix(.55, .22, L.snow));
    for (let y = 0; y < lr; y++) {
      const py = (y + .5) * ch, t = clamp(py / (line - h * .08)) ** 1.2, down = Math.exp(-(((py - orb.y) / (h * .26)) ** 2)), row = t < .55 ? mixRgb(L.top, L.mean, t / .55) : mixRgb(L.mean, L.low, (t - .55) / .45);
      for (let c = 0; c < 3; c++) for (let x = 0, i = y * cols * 3 + c, a = row[c], b = L.glow[c] - a; x < cols; x++, i += 3) sky[i] = a + b * across[x] * down;
    }
  }
  let c0 = 0, c1 = 0, cy = -1; // Clouds are soft, so every fourth cell is enough.
  const tint = [0, 0, 0], r2 = orb.r * orb.r, white = L.leaf2;
  paintLand(g, sky, (x, y, px, py) => {
    const i = (y * cols + x) * 3; tint[0] = sky[i]; tint[1] = sky[i + 1]; tint[2] = sky[i + 2];
    if (py > line) return " ";
    if ((px - orb.x) ** 2 + (py - orb.y) ** 2 < r2) { pen.set(mixRgb(L.orb, L.low, .35)); return "@O0"[(x * 7 + y * 3) % 3]; }
    const star = hash2(x, y * 7);
    if (star > 1 - .013 * L.star) { pen.set([238, 244, 255], 0, .35 + .65 * Math.abs(Math.sin(time * .6 + star * 900))); return star > .997 ? "*" : "."; }
    if (x % 4 === 0 || y !== cy) { cy = y; const at = (x - x % 4 + .5) * cw + time * 8; c0 = noise2(at * .0052, py * .031); c1 = noise2((at + 4 * cw) * .0052, py * .031); }
    const cloud = mix(c0, c1, (x % 4) / 4);
    if (cloud > .6) { pen.set(tint, 14 + cloud * 30); return cloud > .76 ? "=" : cloud > .67 ? "~" : "-"; }
    return " ";
  }, [
    { top: tops[0], tone: L.bank, mark(x, y, _px, py, d) { if (py > line) return " "; const q = hash2(x + bankX, y); if (L.snow > .4 && d < ch * 1.3) { pen.set(mixRgb(L.bank, white, .75 * L.snow)); return q > .5 ? "^" : "~"; } pen.set(L.bank, d < ch * 1.6 ? 40 : 20); return q > .75 ? "%" : q > .5 ? "&" : q > .3 ? "n" : q > .15 ? "|" : " "; } },
    { top: tops[1], tone: L.mid, mark(x, y) { const q = hash2(x + midX, y); pen.set(L.mid, 20); return q > .66 ? "n" : q > .4 ? "\"" : q > .2 ? "," : " "; } },
    { top: tops[2], tone: L.far, mark(x, y, _px, _py, d) { const q = hash2(x + farX, y); pen.set(L.far, d < h * .045 ? 32 : 14); return q > .7 ? "^" : q > .45 ? "/" : q > .25 ? "\\" : " "; } },
  ]);
  for (let y = Math.max(0, ((orb.y - orb.r) / ch) | 0); y <= (orb.y + orb.r) / ch; y++) for (let x = ((orb.x - orb.r) / cw) | 0; x <= (orb.x + orb.r) / cw; x++) {
    const px = (x + .5) * cw, py = (y + .5) * ch, i = y * cols + x, o = i * 4;
    let part = 0, k = 0;
    for (let q = 0; q < 6; q++) if (Math.hypot(px + ((q & 1) - .5) * sx - orb.x, py + ((q >> 1) - 1) * sy - orb.y) < orb.r) { part |= 1 << q; k += 1 / 6; }
    if (!part || py + ch * .5 >= Math.min(tops[0][x * 2], tops[1][x * 2], tops[2][x * 2])) continue;
    g.split(i, part, L.orb[0] - bg[o], L.orb[1] - bg[o + 1], L.orb[2] - bg[o + 2]);
    for (let c = 0; c < 3; c++) bg[o + c] = mix(bg[o + c], L.orb[c], k);
  }
  geese(g, time);
  const bend = Math.floor(view.at);
  const half = slide(BANK, bend + .4);
  mill(g, time, w * .5 + half);
  for (const stop of [bend, bend + 1]) { const by = slide(BANK, stop); if (D.root[0] + by > -D.tall * .75 && D.root[0] + by < w + D.tall * .75) bigTree(g, time, by); }
  water(g, time);
  angler(g, time, w * .5 + slide(BANK * 1.05, bend + .62));
  if (fish.y > -90) leap(g);
  for (const b of boats) if (b.y < ys) paper(g, time, b);
  const seen = me.x + ox > -height() && me.x + ox < w + height();
  if (seen) reflection(g, time, ox);
  ground();
  if (seen) {
    if (me.x < shore + 20) shade(g, me.x + ox, path(me.x) + 4, height() * .3, height() * .05, .62);
    if (COMPANY[age] && mate.x < shore + 20) shade(g, mate.x + ox, path(mate.x) + 4, D.H * .22, D.H * .04, .66);
    people(false, time, ox); paintPeople(1);
    lit.over(mixRgb(L.water, [10, 12, 16], .4), .66);
  }
  for (const b of boats) if (b.y >= ys) paper(g, time, b);
  if (Math.abs(time - inkAt) > .4) { inkAt = time; behind = brightBehind(g, ".controls"); }
  veil(g, time);
  floating(g, time);
  grass(g, time);

  /* ----- the water: what is above it, upside down and always moving ----- */
  function water(g, time) {
    disp.fill(0); foam.fill(0);
    if (named.length !== cols * rows) named = new Uint8Array(cols * rows); else named.fill(0);
    for (const q of rings) {
      const wide = q.r + 14, X0 = Math.max(0, ((q.x - wide) / cw) | 0), X1 = Math.min(cols - 1, ((q.x + wide) / cw) | 0), Y0 = Math.max(lr, ((q.y - wide * .3) / ch) | 0), Y1 = Math.min(rows - 1, ((q.y + wide * .3) / ch) | 0);
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        const dx = (x + .5) * cw - q.x, dy = ((y + .5) * ch - q.y) / .3, d = Math.sqrt(dx * dx + dy * dy), e = (d - q.r) / 13, i = y * cols + x;
        if (e > -2.6 && e < 1) { const k = Math.sin(e * 2.4) * q.a; disp[i] += k * (dx > 0 ? 1 : -1) * 20; if (e > -.9) foam[i] = Math.max(foam[i], q.a * (1 - Math.abs(e))); }
      }
    }
    // Water splits round the legs and closes again further down.
    const wake = seenIn() ? smooth(shore, shore + 60, me.x) : 0, meX = me.x + ox;
    const base = [0, 0, 0];
    for (let y = lr; y < rows; y++) {
      const py = (y + .5) * ch, d = depth(py), p = .26 + .74 * d, run = time * flow(py), from = (y - lr) * .9, dark = mix(.86, .74, d), deep = .26 + .22 * d;
      let s0 = 0, s1 = 0;
      const swell = (x) => noise2(((x + .5) * cw - run) * .013 / p, y * .5 + time * .22) - .5;
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x, o = i * 4, px = (x + .5) * cw;
        if (x % 2 === 0) { s0 = x ? s1 : swell(0); s1 = swell(x + 2); }
        if (land[(y * 3 + 1) * W + x * 2] && land[(y * 3) * W + x * 2 + 1] && land[(y * 3 + 2) * W + x * 2]) continue;
        const slow = x % 2 ? (s0 + s1) / 2 : s0, push = slow * (5 + 34 * d) + disp[i];
        const X = clamp(((px + push) / cw) | 0, 0, cols - 1), Y = clamp(Math.round(lr - 1 - from + slow * 5 * d), 0, lr - 1), f = (Y * cols + X) * 4;
        for (let c = 0; c < 3; c++) base[c] = mix(bg[f + c] * dark, L.water[c], deep);
        // An edge up there is an edge down here, with its three rows of samples the other way up.
        const m = g.part[f >> 2], e = (f >> 2) * 3, kept = dark * (1 - deep);
        if (m) g.split(i, (m >> 4) | (m & 12) | ((m & 3) << 4), g.step[e] * kept, g.step[e + 1] * kept, g.step[e + 2] * kept); else g.part[i] = 0;
        const v = noise2((px - run) * .021 / p, y * 1.31 + 5) * .62 + noise2((px - run * 1.25) * .06 / p, y * 2.17 + 60) * .38;
        let mark = " ", k = 0, fill = 0, key = 0, part = 0;
        if (v > .57) { mark = v > .7 ? "=" : v > .63 ? "~" : "-"; k = 16 + (v - .57) * 190; }
        else if (v < .3) { mark = "_"; k = -16; }
        // The name lies on the surface and moves with it.
        if (py > D.name.y - D.name.size && py < D.name.y + D.name.size * .3) for (let q = 0, mul = 1; q < 6; q++, mul *= 5) {
          const yy = y * 3 + (q >> 1), at = (yy + .5) * sy, xx = ((px + ((q & 1) - .5) * sx + slow * 13 + disp[i] * 1.5 + Math.sin(at * .1 - time * 1.7) * 2.4) / sx) | 0;
          if (xx >= 0 && xx < W && mask[clamp(yy + (disp[i] * .16 | 0), 0, g.H - 1) * W + xx]) { fill++; part |= 1 << q; key += 4 * mul; }
        }
        if (fill) {
          if (fill > 1) named[i] = 1;
          const full = (v < .3 ? .52 : 1) * (1 - .5 * foam[i]), a = (fill / 6) * full;
          g.split(i, part, (L.light[0] - base[0]) * full * .56, (L.light[1] - base[1]) * full * .56, (L.light[2] - base[2]) * full * .56);
          for (let c = 0; c < 3; c++) base[c] = mix(base[c], L.light[c], a * .56);
          fg[o] = L.light[0]; fg[o + 1] = L.light[1]; fg[o + 2] = L.light[2]; fg[o + 3] = 255 * (.55 + .45 * a);
          // A sliver of a letter is clear from its colour alone. A character there would stick out of it.
          glyph[i] = fill < 3 ? 0 : fill < 6 ? lut[key * 3 + ((x * 7 + y) % 3)] : IX[v > .57 ? "=" : v > .4 ? "~" : "-"];
        } else {
          let light = 0;
          if (wake && px > meX) { const dx = px - meX, dy = Math.abs(py - ys - 3), arm = dx * .1 + 3; light = Math.exp(-(((dy - arm) / (3 + dx * .03)) ** 2)) * Math.max(0, 1 - dx / (height() * 1.9)) * wake * (.5 + v); }
          light = Math.max(light, foam[i] * .9);
          // The sun or moon leaves a broken path.
          const glint = Math.exp(-(((px - orb.x) / (22 + (py - line) * .34)) ** 2)) * (v > .5 ? (v - .42) * 3 : 0) * (1 - d) * mix(.9, .6, L.day);
          if (light > .3) { mark = light > .62 ? "=" : light > .45 ? "~" : "-"; }
          else if (glint > .22) mark = glint > .5 ? "=" : "~";
          glyph[i] = IX[mark];
          const t = clamp(Math.max(light, glint) * 1.1);
          for (let c = 0; c < 3; c++) fg[o + c] = mix(base[c] + k, L.light[c], t);
          fg[o + 3] = 255 * quiet[i];
          for (let c = 0; c < 3; c++) base[c] = mix(base[c], L.light[c], t * .2);
        }
        bg[o] = base[0]; bg[o + 1] = base[1]; bg[o + 2] = base[2]; bg[o + 3] = 255;
      }
    }
  }

  /* ----- gravel and near grass ----- */
  function ground() {
    const wet = mixRgb(L.stone, L.water, .55), grassX = on(D.reed), spitX = -Math.round(D.spitBy / 2);
    for (let y = lr; y < rows; y++) for (let x = 0; x < cols; x++) {
      let a = 0, b = 0, key = 0, part = 0, blades = 0;
      for (let q = 0, mul = 1; q < 6; q++, mul *= 5) { const t = land[(y * 3 + (q >> 1)) * W + x * 2 + (q & 1)]; if (t === 1) a++; else if (t === 2) { b++; blades |= 1 << q; } if (t) { part |= 1 << q; key += 4 * mul; } }
      if (!(a + b)) continue;
      const i = y * cols + x, o = i * 4, wx = x + (b ? grassX : spitX), px = (wx + .5) * cw, py = (y + .5) * ch, q = hash2(wx, y), k = (a + b) / 6;
      const light = .78 + .22 * noise2(px * .02, py * .05), stony = (c) => [c[0] * light, c[1] * light, c[2] * light];
      // Gravel is wet for a few cells from the water. Edge cells go by their middle, whole ones by each sample.
      let dry = 0;
      if (!b) for (let q = 0; q < 6; q++) if (land[(y * 3 + (k < 1 ? 1 : q >> 1)) * W + Math.min(cols - 1, x + 5) * 2 + (k < 1 ? 0 : q & 1)]) dry |= 1 << q;
      let tone = b ? L.grass : stony(dry ? L.stone : wet), back = null, cover = k;
      if (k === 1 && a && b) { back = stony(L.stone); part = blades; cover = b / 6; } // Grass in front of gravel.
      else if (k === 1 && dry && dry < 63) { back = stony(wet); part = dry; cover = 0; for (let q = 0; q < 6; q++) cover += ((dry >> q) & 1) / 6; } // Dry gravel in front of wet.
      // Where the gravel slides under the name, the letters stay as wet stones.
      if (!b && view.on && py > D.name.y - D.name.size && py < D.name.y + D.name.size * .3) {
        let fill = 0; for (let q = 0; q < 6; q++) fill += mask[(y * 3 + (q >> 1)) * W + x * 2 + (q & 1)] ? 1 : 0;
        if (fill) { tone = mixRgb(tone, L.water, .62 * fill / 6); back &&= mixRgb(back, L.water, .62 * fill / 6); }
      }
      if (back) { bg[o] = back[0]; bg[o + 1] = back[1]; bg[o + 2] = back[2]; }
      g.split(i, part, tone[0] - bg[o], tone[1] - bg[o + 1], tone[2] - bg[o + 2]);
      for (let c = 0; c < 3; c++) bg[o + c] = mix(bg[o + c], tone[c], cover);
      if (k < 1) { glyph[i] = lut[key * 3 + ((x * 7 + y) % 3)]; const e = b ? L.blade : mixRgb(L.light, L.stone, .5); fg[o] = e[0]; fg[o + 1] = e[1]; fg[o + 2] = e[2]; fg[o + 3] = 255 * quiet[i]; continue; }
      if (b) { glyph[i] = IX[q > .86 ? "\"" : q > .74 ? "," : q > .64 ? "." : q > .6 ? "/" : " "]; const e = mixRgb(L.grass, L.blade, .5); fg[o] = e[0]; fg[o + 1] = e[1]; fg[o + 2] = e[2]; }
      else { glyph[i] = IX[q > .86 ? "O" : q > .66 ? "o" : q > .48 ? "." : q > .4 ? "c" : " "]; const e = up(tone, q > .75 ? 44 : L.snow > .5 ? -26 : -30); fg[o] = e[0]; fg[o + 1] = e[1]; fg[o + 2] = e[2]; }
      fg[o + 3] = 255 * quiet[i];
    }
  }
  function grass(g, time) {
    const wrap = w + 80, by = cam * D.reed;
    for (const q of reeds) {
      const at = ((((q.x + 40 - by) % wrap) + wrap) % wrap) - 40, foot = Math.floor(gtop[clamp((at / sx) | 0, 0, W - 1)] / ch);
      for (let k = 0; k < q.n; k++) {
        const t = k / 11, bend = Math.sin(time * 1.1 + at * .01 + q.p) * t * t * 26 + t * t * 18, x = ((at + bend) / cw) | 0, y = foot - k, tip = k === q.n - 1;
        const c = mixRgb(L.grass, L.blade, .35 + .65 * (k / q.n)), i = y * cols + x;
        if (x >= 0 && y >= 0 && x < cols) g.cell(x, y, tip && q.head && q.n > 6 ? "#" : bend > 9 * t + 3 ? "/" : "|", ...(tip && L.snow > .5 ? L.leaf2 : c), quiet[i] ?? 1);
      }
    }
  }
  function floating(g, time) {
    for (const b of bits) {
      const x = (b.x / cw) | 0, y = (b.y / ch) | 0, i = y * cols + x;
      if (x < 0 || y < 0 || x >= cols || y >= rows || (b.wet && land[(y * 3 + 1) * W + x * 2])) continue;
      const flip = Math.sin(time * 3 + b.q * 5), near = b.y > line + h * .1;
      const c = b.kind === 3 ? [245, 249, 255] : mixRgb(YEAR[b.kind].leaf, YEAR[b.kind].leaf2, .5 + .4 * flip), a = quiet[i] * (b.kind === 3 && b.wet ? 1 - b.wet * 4 : 1);
      g.cell(x, y, b.kind === 3 ? (b.vy > 46 ? "*" : ".") : b.kind === 0 ? (flip > 0 ? "o" : "c") : flip > .3 ? "%" : flip > -.4 ? "&" : "~", ...c, clamp(a));
      if (b.kind === 2 && near && x + 1 < cols) g.cell(x + 1, y, flip > 0 ? "&" : "-", ...c, clamp(a));
    }
  }
}

function bigTree(g, time, by) {
  const { root, tall } = D, { sx, sy } = g, wind = (x, y) => { const t = clamp((root[1] - y) / tall); return (Math.sin(time * .9 + y * .01) * 3.2 + Math.sin(time * 2.1 + x * .03) * 1.3) * t * t * 1.6 + (D.gust && D.gust * t * 14 * Math.sin(time * 9 + y * .05)); };
  const year = Math.floor(((turn % 4) + 4) % 4), turned = year === 3 ? 1 : year === 2 ? 0 : smooth(.1, .85, turn - Math.floor(turn)); // Each blossom and leaf changes by itself.
  lit.begin(); lit.light = [-.28, -.3];
  for (const [ax, ay, bx, cy, r0, r1] of tree) lit.limb(ax + by + wind(ax, ay), ay, bx + by + wind(bx, cy), cy, Math.max(1.5, r0), Math.max(1.3, r1), 0, 1);
  for (const b of buds) {
    if (b.k > L.leafy || b.x + by < -20 || b.x + by > D.w + 20) continue;
    const x = b.x + wind(b.x, b.y) + Math.sin(time * 2.4 + b.q * 20) * 1.2, i = Math.floor((x + by) / sx), j = (b.y / sy) | 0, light = clamp(.62 - (x - root[0]) / tall * .5 + (root[1] - b.y - tall * .55) / tall * .5 + (b.q - .5) * .3), n = b.q < .4 + .6 * L.big ? 3 : 2;
    lit.dab(i, j, n, 20 + b.q * 30, b.q < turned ? 3 : 2, b.pale, light);
  }
  const leaves = [YEAR[year], YEAR[(year + 1) % 4]].map((Y) => [Y.leaf.map((c) => c * .5), Y.leaf, Y.leaf2]);
  lit.paint((id, u, v, light, out) => {
    if (id > 1) { skinTone(leaves[id - 2], .3 + u * .7, light, out); return .3 + light * .7; }
    skinTone(WOOD, .4, light, out);
    if (v < -.1 && L.snow > .05) for (let c = 0; c < 3; c++) out[c] = mix(out[c], L.leaf2[c], L.snow * .85);
    return light;
  });
  lit.over(mixRgb(L.bank, L.mid, .3), .55);
}

/** Is someone standing in the water, where the view can see it? */
const seenIn = () => me.x > D.shore + 6 && me.x + slide(NEAR, here) > 0;
/** Everyone who is here. `flip` draws them upside down for the water. */
function people(flip, time, ox) {
  lit.begin(); lit.light = [-.2, flip ? .3 : -.3];
  if (COMPANY[age]) person(mate, COMPANY[age], flip, time, ox, 16, -90);
  person(me, AGES[age], flip, time, ox, 0, 0);
  // Below the surface there is only water.
  const { W, sx: qx, sy: qy } = lit.grid, { depth: z } = lit, { ys, shore } = D;
  for (let j = Math.max(0, lit.y0); j <= lit.y1; j++) for (let i = lit.x0, q = j * W + i; i <= lit.x1; i++, q++) {
    if (z[q] < -1e5) continue;
    const y = (j + .5) * qy, wet = !land[q];
    if (flip ? !wet || y < ys : wet && y > ys + 2 + Math.sin(i * .5 + time * 3) * 1.5 && (i + .5) * qx > shore + ox - 8) z[q] = -1e6;
  }
}
/** One person in a long coat, at any age. */
function person(p, A, flip, time, ox, ids, back) {
  const H = D.H * A.tall, F = p.face, side = F < 0 ? -1 : 1, { ys } = D;
  const Y = (y) => (flip ? 2 * ys - y + 3 : y), X = (x, y) => (flip ? x + Math.sin(y * .11 - time * 2.1) * (2 + (ys - y) * .03) : x) + ox;
  const B = A.wide, limb = (ax, ay, bx, by, r0, r1, z, id) => lit.limb(X(ax, ay), Y(ay), X(bx, by), Y(by), r0 * B, r1 * B, z + back, id + ids), ball = (x, y, r, z, id) => lit.ball(X(x, y), Y(y), r, z + back, id + ids, .5, 1, 0);
  const lean = Math.min(1.12, A.stoop + p.bow * .1 + p.swing * .05 + p.reach * .8), hip = [p.x - F * H * .07 * p.reach, p.y + H * .03 * p.reach], sx = hip[0] + Math.sin(lean) * F * H * .3, sy = hip[1] - Math.cos(lean) * H * .3;
  p.feet.forEach((f, i) => {
    const z = i ? -26 : 14, fy = path(f.x) - f.up - H * .02, [kx, ky] = joint(hip[0], hip[1], f.x, fy, H * .245, H * .245, -side);
    limb(hip[0], hip[1], kx, ky, H * .056, H * .042, z, i ? 6 : 3);
    limb(kx, ky, f.x, fy, H * .04, H * .022, z, i ? 9 : 2);
    limb(f.x - side * H * .015, fy + H * .01, f.x + side * H * .085, fy + H * .012, H * .02, H * .016, z, i ? 9 : 2);
  });
  // A long coat: shoulders, back, and a hem that swings.
  const mx = mix(hip[0], sx, .5) - F * H * (.012 + A.stoop * .09), my = mix(hip[1], sy, .5) - H * .03 * p.reach, hem = Math.sin(p.x / (H * .09)) * H * .014 * p.swing;
  limb(hip[0] - F * H * .01 - hem, hip[1] + H * .1, mx, my, H * .083, H * .068, 24, 5);
  limb(mx, my, sx, sy, H * .068, H * .06, 24, 5);
  const nod = lean + A.stoop * .5 + p.bow * .42 * (1 - .7 * p.reach), hr = H * .062 * A.head, hx = sx + Math.sin(nod) * F * H * .13 * A.head, hy = sy - Math.cos(nod) * H * .128 * A.head;
  limb(sx, sy, hx, hy, H * .03, H * .03, 20, 2);
  ball(hx, hy, hr, 30, 2);
  ball(hx - F * hr * .36, hy - hr * .3, hr * .98, 33, 4);
  for (const i of [0, 1]) {
    const z = i ? -24 : 46, swing = Math.sin((p.x / (H * .56)) * 6.283 + (i ? Math.PI : 0)) * .5 * p.swing + lean * .4 * (1 - p.reach), wide = p.out * (i ? 1 : -1);
    let gx = sx + (Math.sin(swing) + .2 + .22 * p.bow) * F * H * .32 + wide * H * .2, gy = sy + Math.cos(swing) * H * .33 - p.out * H * .15;
    if (A.stick && !i) { gx = sx + F * H * .21; gy = sy + H * .25; }
    else { gx = mix(gx, p.x + F * H * .42, p.reach); gy = mix(gy, ys - H * .015, p.reach); }
    const [ex, ey] = joint(sx, sy, gx, gy, H * .18, H * .175, side);
    limb(sx - F * H * .008, sy + H * .012, ex, ey, H * .04, H * .033, z, i ? 8 : 10); limb(ex, ey, gx, gy, H * .033, H * .026, z, i ? 8 : 10); ball(gx, gy, H * .03, z + 2, i ? 9 : 2);
    if (A.stick && !i) { const tap = gx + F * H * (.06 + .05 * Math.sin((p.x / (H * .34)) * 6.283) * p.swing); limb(gx, gy - H * .03, tap, path(tap), H * .013, H * .011, z - 1, 7); }
  }
}
function paintPeople(clear) {
  const tones = (hair) => [hair.map((c) => c * .5), hair, hair.map((c) => Math.min(255, c * 1.3 + 20))], HAIR = [tones(AGES[age].hair), tones((COMPANY[age] || AGES[age]).hair)], COATS = [COAT, COMPANY[age]?.coat], dim = mix(.78, 1.08, L.day);
  lit.paint((n, _u, _v, light, out) => {
    const id = n & 15, who = n >> 4, far = id === 6 || id === 8 || id === 9;
    skinTone(id === 5 || id === 8 || id === 10 ? COATS[who] : id === 3 || id === 6 ? CLOTH : id === 4 ? HAIR[who] : id === 7 ? WOOD : SKIN, id === 7 ? .7 : id === 10 ? .74 : id === 5 ? .46 : .56, light * dim * (far ? .66 : 1.1), out);
    if (clear < 1) for (let c = 0; c < 3; c++) out[c] = mix(L.water[c], out[c], clear);
    return light;
  });
}
function reflection(g, time, ox) {
  if (me.x < D.shore - height() * .1) return;
  people(true, time, ox); paintPeople(.5);
  // The name is on the surface, so the reflection stays underneath it.
  for (let i = 0; i < named.length; i++) if (named[i]) { const x = i % g.cols, y = (i / g.cols) | 0; for (let q = 0; q < 6; q++) lit.depth[(y * 3 + (q >> 1)) * g.W + x * 2 + (q & 1)] = -1e9; }
  lit.over(L.water, .7);
}


/* ---------- what you pass, and what floats by ---------- */
/** Calls fn(i, j, x, y) for every sample in a box, so a flat shape can be worked out in place. */
function each(x0, y0, x1, y1, fn) {
  const { sx, sy, W, H } = lit.grid;
  for (let j = Math.max(0, Math.floor(y0 / sy)); j <= Math.min(H - 1, y1 / sy); j++) for (let i = Math.max(0, Math.floor(x0 / sx)); i <= Math.min(W - 1, x1 / sx); i++) fn(i, j, (i + .5) * sx, (j + .5) * sy);
}
/** Warm light, added to what is painted. */
function glow(g, x, y, rx, ry, c, k) {
  const { cols, rows, cw, ch, fg, bg } = g;
  for (let j = Math.max(0, ((y - ry) / ch) | 0); j < Math.min(rows, (y + ry) / ch); j++) for (let i = Math.max(0, ((x - rx) / cw) | 0); i < Math.min(cols, (x + rx) / cw); i++) {
    const d = (((i + .5) * cw - x) / rx) ** 2 + (((j + .5) * ch - y) / ry) ** 2, a = d < 1 ? (1 - d) ** 2 * k : 0, o = (j * cols + i) * 4;
    if (a) for (let q = 0; q < 3; q++) { bg[o + q] += c[q] * a; fg[o + q] += c[q] * a * 1.3; }
  }
}
const LAMP = [255, 176, 84], dark = () => clamp(1 - L.day);

/** A water mill on the far bank. In winter its wheel is frozen. */
let wheel = 0, wheelAt = 0;
function mill(g, time, x) {
  const { h, w, line } = D, S = Math.min(h * .2, w * .3), foot = line + 2, cx = x - S * .56, cy = line - S * .2, R = S * .36;
  wheel += clamp(time - wheelAt, 0, .1) * .7 * (1 - smooth(.5, .9, L.snow)); wheelAt = time;
  if (x < -S * 1.2 || x > w + S * 1.2) return;
  lit.begin();
  each(x - S, line - S * 1.25, x + S * .7, line, (i, j, px, py) => {
    const u = (px - x) / S, v = (foot - py) / S, a = Math.abs(u - .08), q = hash2(i >> 1, (j / 3) | 0);
    if (v < .56 && a < .42) {
      const pane = v > .27 && v < .42 && (Math.abs(u + .12) < .055 || Math.abs(u - .1) < .055 || Math.abs(u - .32) < .055);
      lit.spot(i, j, 1, pane ? 13 : 11, q, v, pane ? .95 : .42 + .16 * q + (u > .3 ? -.14 : 0));
    } else if (v >= .56 && a < .52 - (v - .56) * .95) lit.spot(i, j, 2, 12, q, clamp((.52 - (v - .56) * .95 - a) * 6), .5 + .2 * ((j >> 1) & 1));
    else if (v > .6 && v < 1.13 && Math.abs(u - .3) < .05) lit.spot(i, j, 1.5, 11, q, v, .5);
    const dx = (px - cx) / R, dy = (py - cy) / R, d = Math.sqrt(dx * dx + dy * dy); if (d > 1.08) return; const t = Math.atan2(dy, dx) + wheel, rim = (d > .76 && d < .9) || (d > .5 && d < .58), arm = Math.abs(((t / .785 % 1) + 1.5) % 1 - .5) * d * .785;
    if (rim || arm < .055 || d < .13) lit.spot(i, j, 6, 14, q, 0, .4 + .3 * (d > .76) + (d > .88 && arm < .1 ? .2 : 0));
  });
  const day = mix(.5, 1, L.day), night = dark(), body = mixRgb([176, 150, 124], L.mid, .22).map((c) => c * day), roof = mixRgb([120, 62, 50], L.mid, .25).map((c) => c * day), wood = mixRgb([84, 60, 48], L.bank, .2).map((c) => c * day), pane = mixRgb([44, 56, 64], [255, 206, 120], night);
  lit.paint((id, u, _v, light, out) => {
    const c = id === 11 ? body : id === 12 ? roof : id === 13 ? pane : wood;
    for (let q = 0; q < 3; q++) out[q] = c[q] * (id === 13 ? 1 : .62 + light * .75);
    if (L.snow > .05 && (id === 12 || (id === 14 && u > .55))) for (let q = 0; q < 3; q++) out[q] = mix(out[q], L.leaf2[q] * .92, L.snow * (id === 12 ? .85 : .6));
    return light;
  });
  lit.over(mixRgb(L.bank, body, .4), .6);
  if (night > .1) glow(g, x + S * .08, line - S * .34, S * .62, S * .34, LAMP, night * .26);
  // Smoke, bending with the wind.
  const c = mixRgb(L.mean, L.light, .55);
  for (let k = 0; k < 16; k++) {
    const t = ((k + time * .55) % 16) / 16, sx = x + S * .3 - t * t * S * .7 + Math.sin(t * 9 + time * .4) * S * .05 * t * 2, sy = line - S * (1.15 + t * .95), spread = 1 + t * 2.4;
    for (let q = -1; q <= 1; q++) { const X = ((sx + q * spread * g.cw) / g.cw) | 0, Y = (sy / g.ch) | 0; if (X < 0 || Y < 0 || X >= g.cols) continue; g.cell(X, Y, t < .3 ? "o" : t < .65 ? "~" : "-", ...c, (1 - t) * .75 * (q ? .7 : 1)); }
  }
}

/** Someone fishing from a boat. In winter only the boat is left. */
function angler(g, time, x) {
  const { h, w, line, small } = D, S = Math.min(h * .15, w * .27), y = line + h * (small ? .018 : .04) + Math.sin(time * .9) * 1.4;
  if (x < -S || x > w + S) return;
  for (const flip of [1, 0]) {
    const Y = (v) => (flip ? y + S * .06 + v * .8 : y - v), sway = flip ? Math.sin(time * 2) * 1.6 : 0;
    lit.begin(); lit.light = [-.2, flip ? .3 : -.3];
    each(x - S * .55, y - S * .2, x + S * .55, y + S * .3, (i, j, px, py) => {
      const u = (px + sway - x) / (S * .5), v = (flip ? (py - y - S * .06) / .8 : y - py) / S, top = .06 + .09 * u * u, low = -.05 + .11 * u ** 4;
      if (Math.abs(u) < 1 && v < top && v > low) lit.spot(i, j, 40, v > top - .035 ? 21 : 20, u, v, .35 + .3 * (v > top - .035) + .1 * (((px / 7) | 0) % 2));
    });
    if (L.snow < .5) {
      const bx = x - S * .12 + sway, L1 = (ax, av, cx, cv, r0, r1, z, id) => lit.limb(ax, Y(av * S), cx, Y(cv * S), r0 * S, r1 * S, z, id);
      L1(bx, .06, bx + S * .02, .27, .075, .058, 10, 22); L1(bx + S * .02, .24, bx + S * .17, .17, .028, .022, 20, 22);
      lit.ball(bx + S * .035, Y(S * .345), S * .05, 14, 23, .5, 1, 0); L1(bx - S * .06, .372, bx + S * .13, .372, .017, .017, 24, 24); L1(bx, .385, bx + S * .07, .385, .035, .03, 22, 24);
      const tip = bx + S * .74, tv = .5 + .012 * Math.sin(time * 1.3); L1(bx + S * .16, .17, tip, tv, .013, .009, 30, 25);
      if (!flip) for (let v = tv * S; v > -S * .05; v -= g.ch) { const X = (tip / g.cw) | 0, Yc = ((y - v) / g.ch) | 0; g.cell(X, Yc, ":", ...L.light, .5); }
    }
    const day = mix(.55, 1, L.day), tones = { 20: [92, 62, 48], 21: [150, 110, 82], 22: [58, 84, 104], 23: [196, 140, 104], 24: [222, 190, 118], 25: [120, 92, 70] };
    lit.paint((id, _u, _v, light, out) => {
      const c = tones[id];
      for (let q = 0; q < 3; q++) { out[q] = c[q] * day * (.55 + light * .8); if (id === 21) out[q] = mix(out[q], L.leaf2[q], L.snow * .9); if (flip) out[q] = mix(L.water[q], out[q], .45); }
      return light;
    });
    lit.over(L.water, .65);
  }
}

/** Geese leave in autumn. */
function geese(g, time) {
  const k = clamp(1.25 - Math.abs((((turn % 4) + 4) % 4) - 2) * 2);
  if (k < .02) return;
  const { w, h } = D, lead = ((time * 40) % (w * 1.7)) - w * .15, c = mixRgb(L.top, [20, 14, 26], .55);
  for (let i = 0; i < 11; i++) {
    const row = Math.ceil(i / 2), side = i % 2 ? 1 : -.55, x = lead - row * w * .021 + Math.sin(time * .7 + i) * 3, y = h * .2 - lead * .035 + side * row * h * .017 + Math.sin(time * .9 + i * 2) * 2, X = Math.round(x / g.cw), Y = Math.round(y / g.ch), f = Math.sin(time * 7 + i * 1.3);
    if (Y < 1) continue;
    if (f > .25) { g.cell(X - 1, Y, "\\", ...c, k); g.cell(X, Y, "v", ...c, k); g.cell(X + 1, Y, "/", ...c, k); }
    else if (f > -.35) { g.cell(X - 1, Y, "-", ...c, k); g.cell(X, Y, "o", ...c, k); g.cell(X + 1, Y, "-", ...c, k); }
    else { g.cell(X - 1, Y, "/", ...c, k); g.cell(X, Y, "^", ...c, k); g.cell(X + 1, Y, "\\", ...c, k); }
  }
}

function leap(g) {
  const { h } = D, S = h * .05, a = Math.atan2(fish.vy, fish.vx), c = Math.cos(a), n = Math.sin(a);
  lit.begin(); lit.light = [-.2, -.34];
  const at = (u, v) => [fish.x + u * S * c - v * S * n, fish.y + u * S * n + v * S * c];
  const L1 = (u0, v0, u1, v1, r0, r1) => { const p = at(u0, v0), q = at(u1, v1); lit.limb(p[0], p[1], q[0], q[1], r0 * S, r1 * S, 5, 1); };
  L1(.5, 0, .1, -.03, .1, .19); L1(.1, -.03, -.5, 0, .19, .05); L1(-.5, 0, -.74, -.2, .05, .07); L1(-.5, 0, -.74, .2, .05, .07);
  for (let j = lit.y0; j <= lit.y1; j++) for (let i = lit.x0; i <= lit.x1; i++) if ((j + .5) * g.sy > fish.from) lit.depth[j * g.W + i] = -1e6;
  lit.paint((_id, _u, _v, light, out) => { for (let q = 0; q < 3; q++) out[q] = [214, 232, 232][q] * (.35 + light * .8); return light; });
  lit.over(L.water, .6);
}

/** A paper boat. After dark there is a light in it. */
function paper(g, time, b) {
  if (b.a < .03 || b.x < -50) return;
  const { small, low } = D, S = (small ? 23 : low ? 27 : 39) * (.55 + depth(b.y)), y = b.y + Math.sin(time * 1.7 + b.q) * 1.6, tilt = Math.sin(time * 1.2 + b.q * 3) * .07, lamp = dark() * b.a, flick = .88 + .12 * Math.sin(time * 9 + b.q * 7) * Math.sin(time * 5.3 + b.q);
  if (lamp > .05) { glow(g, b.x, y + S * .15, S * 3.4, S * 1.25, LAMP, lamp * .36 * flick); glow(g, b.x, y - S * .3, S * 1.5, S * 1.3, LAMP, lamp * .4 * flick); }
  lit.begin();
  each(b.x - S * 1.1, y - S, b.x + S * 1.1, y + S * .95, (i, j, px, py) => {
    const under = py > y + S * .2, v0 = (y - py) / S, dx = (px - b.x) / S + (under ? Math.sin(py * .5 - time * 3) * .06 : 0), v = under ? -.4 - v0 * 1.15 : v0 - dx * tilt, a = Math.abs(dx);
    const sail = v > .02 && a < (.78 - v) * .56, top = .1 + .24 * a * a, hull = v <= top && v > -.2 && a < .98 - (top - v) * .85;
    if (!sail && !hull) return;
    lit.spot(i, j, under ? 1 : 3, under ? 31 : hull ? 30 : 29, dx, v, hull ? .72 - (v < -.05 ? .16 : 0) : dx < 0 ? .95 : .7);
  });
  const paperTone = mixRgb([255, 252, 244], L.mean, .2).map((c) => c * mix(.6, 1, L.day)), warm = mixRgb([255, 205, 128], [255, 244, 214], .3), k = b.a;
  lit.paint((id, _u, _v, light, out) => {
    const lit2 = lamp * (id === 30 ? .55 : id === 31 ? .75 : 1) * flick;
    for (let q = 0; q < 3; q++) { out[q] = mix(paperTone[q] * (.5 + light * .5), warm[q], lit2); if (id === 31) out[q] = mix(L.water[q], out[q], .42); }
    return id === 31 ? light * .6 : light;
  });
  lit.over(L.water, .74 * (k > .96 ? 1 : k));
}

export const scene = runScene({
  canvas, step(s, dt) { D.gust = Math.max(0, (D.gust || 0) - dt * .8); step(s, dt); }, draw, settle: 2, fonts: [`800 100px ${SERIF}`],
  grid: { family: GLYPHS, weight: 700, size: 10, cell: [5, 9], low: LOW, set: " .`',-_:;\"~^!|/\\()[]<>+=*?coeszxvnOQ0S8%&$@#", fade: 20, hold: .04 },
  track: () => [[view, ["at"]], [fish, ["x", "y"]], ...[me, mate].flatMap((p) => [[p, ["x", "y", "face", "bow", "reach", "swing", "out"]], ...p.feet.map((f) => [f, ["x", "up"]])]), ...boats.map((b) => [b, ["x", "y"]]), ...rings.map((r) => [r, ["x", "r", "a"]]), ...bits.map((b) => [b, ["x", "y"]])],
  setup(s) {
    layout(s);
    set(me, D.shore - height() * 1.5);
    document.getElementById("next").addEventListener("click", () => {
      if (phase === "come" && !view.on) through = true; // Still walking in: don't stop at this season.
      hurry = true;
      if (!s.paused) return;
      // Nothing is moving, so go straight to the next picture: in the water, with the boat sent.
      const from = here;
      for (let t = 0; t < 60 && (here === from || phase !== "stand" || wait < 4.5); t++) s.advance(.5);
    });
  },
  resize: layout,
  onLive: () => document.body.classList.add("live"),
  onLost: () => document.body.classList.remove("live"), // Back to the plain h1 and links from before the scene started.
  onFail() {
    // No WebGL 2. The page has a still picture ready for browsers without JavaScript, so use that.
    document.head.insertAdjacentHTML("beforeend", document.getElementById("still").textContent);
  },
  click(_s, x, y) {
    if (y > D.line) { ring(x, y, 170 + 170 * depth(y), 1.2); ring(x, y, 90 + 90 * depth(y), .9); return; }
    D.gust = 1; // Shake the tree.
    const kind = Math.round(turn) % 4;
    if (kind < 3) for (let i = 0; i < 40; i++) { const b = buds[(Math.random() * buds.length) | 0]; if (b.k < L.leafy) bits.push({ kind, x: b.x, y: b.y, vx: (Math.random() - .5) * 60, vy: 10, land: D.line + 8 + Math.random() * D.h * .3, wet: 0, q: Math.random() * 9 }); }
  },
});
