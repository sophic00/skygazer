/*
 * runScene: everything around the drawing code.
 * Fixed time step, resize, pointer and pausing. It always starts moving, even
 * if the system is set to reduce motion. The Pause button is there for that.
 *
 * Movement is worked out 60 times a second and blended in between, so it is
 * even on any screen. `track` lists what to blend: arrays, or [object, keys].
 * List each object once, with all its keys: values are remembered per object.
 * When something jumps to a new place, call `scene.cut(object)` in that step,
 * or it is drawn halfway there for a moment.
 *
 * `fonts` lists the other fonts that `setup` or `resize` draws with.
 * `onLive` runs after the first picture, `onFail` when there is no WebGL 2.
 * The browser can take the graphics away at any time, for example when the driver
 * restarts. Then `onLost` runs, and `onLive` again once the picture is back.
 */
import { GlyphGrid } from './glyphs.js';
import { mix } from './math.js';

const STEP = 1 / 60;

export async function runScene({ canvas, grid: opts, settle = 4, fonts = [], setup, resize, step, draw, click, track, onLive, onLost, onFail }) {
  await Promise.all([`${opts.weight || 500} 16px ${opts.family}`, ...fonts].map((f) => document.fonts.load(f).catch(() => {})));
  let grid;
  try {
    grid = new GlyphGrid(canvas, opts);
  } catch (err) {
    console.error(err);
    canvas.remove();
    onFail?.();
    return;
  }
  const pointer = { x: -9999, y: -9999, active: false, speed: 0, moved: 0 };
  const scene = { grid, pointer, time: 0, paused: false, alpha: 1 };
  let raf = 0, last = 0, acc = 0, lost = false;
  // Weak, so that petals, ripples and boats are forgotten once they are gone.
  const before = new WeakMap(), after = new WeakMap(), jumped = new Set();
  scene.cut = (...objects) => {
    for (const o of objects) jumped.add(o);
  };

  const each = (fn) => {
    for (const t of track?.(scene) || []) Array.isArray(t) && Array.isArray(t[1]) ? fn(t[0], t[1]) : fn(t, null);
  };
  const copy = (store) => each((o, keys) => {
    const n = keys ? keys.length : o.length;
    let p = store.get(o);
    if (p?.length !== n) {
      p = new Float64Array(n);
      store.set(o, p);
    }
    if (keys) for (let i = 0; i < n; i++) p[i] = o[keys[i]];
    else for (let i = 0; i < n; i++) p[i] = o[i];
  });
  const tick = () => {
    copy(before);
    scene.time += STEP;
    step(scene, STEP);
    for (const o of jumped) before.delete(o); // Nothing to blend from.
    jumped.clear();
  };
  const paint = (alpha = 1, dt) => {
    const time = scene.time;
    scene.alpha = alpha;
    if (alpha < 1) {
      copy(after);
      scene.time -= (1 - alpha) * STEP;
      each((o, keys) => {
        const p = before.get(o), q = after.get(o);
        if (p && p.length === q.length) for (let i = 0; i < q.length; i++) o[keys ? keys[i] : i] = mix(p[i], q[i], alpha);
      });
    }
    draw(scene);
    if (alpha < 1) each((o, keys) => {
      const q = after.get(o);
      for (let i = 0; i < q.length; i++) o[keys ? keys[i] : i] = q[i];
    });
    scene.time = time;
    grid.flush(dt);
  };
  const advance = (seconds) => {
    for (let t = 0; t < seconds; t += STEP) tick();
    paint();
  };
  /** Show the result of a change when nothing is animating. */
  scene.refresh = (seconds = 2) => {
    if (scene.paused) advance(seconds);
  };
  // Even pacing matters more than raw speed. If a frame takes too long for this
  // screen, draw every second one; if that is still too much, use bigger cells.
  const pace = { every: 1, beat: 0, work: 0, gap: 99, seen: 0, last: 0, strain: 0 };
  const keepUp = (work) => {
    pace.work += (work - pace.work) * 0.06;
    if (++pace.seen < 50) return;
    if (pace.gap < 50) pace.beat = pace.gap; // How often this screen refreshes.
    if (pace.every === 2 && pace.beat > 12) pace.every = 1; // Moved to a slower screen.
    const room = pace.gap * pace.every;
    if (pace.every === 1 && pace.gap < 10 && pace.work > room * 0.62) pace.every = 2;
    pace.strain = pace.work > room * 0.8 ? pace.strain + 1 : 0;
    if (pace.strain >= 4 && (opts.grow || 1) < grid.maxGrow) { // Slow for a few seconds, not just a hiccup.
      pace.strain = 0;
      opts.grow = grid.opts.grow = Math.min(grid.maxGrow, (opts.grow || 1) * 1.2);
      grid.resize();
      resize?.(scene);
    }
    pace.seen = 0;
    pace.gap = 99;
  };
  scene.pace = pace;
  const frame = (now) => {
    if (now - pace.last > 3) pace.gap = Math.min(pace.gap, now - pace.last);
    pace.last = now;
    // Go by time, not by counting refreshes: if the browser skipped one, draw now and don't wait for another.
    if (now - last < pace.beat * (pace.every - 0.5)) {
      raf = requestAnimationFrame(frame);
      return;
    }
    const started = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    let n = 0;
    while (acc >= STEP && n++ < 4) {
      tick();
      acc -= STEP;
    }
    if (acc >= STEP) acc = 0;
    pointer.speed *= 0.9;
    // A cursor left lying still is forgotten, and the scene goes back to its own life.
    if (pointer.active && now - pointer.moved > 6000) pointer.active = false;
    paint(acc / STEP, dt);
    keepUp(performance.now() - started);
    raf = requestAnimationFrame(frame);
  };
  const schedule = () => {
    cancelAnimationFrame(raf);
    if (scene.paused || lost || document.hidden) return;
    if (scene.time < 1) advance(Math.min(settle, 3));
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault(); // Without this the browser never gives it back.
    lost = true;
    cancelAnimationFrame(raf);
    onLost?.(scene);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    grid.start();
    resize?.(scene);
    lost = false;
    paint();
    schedule();
    onLive?.(scene);
  });

  setup?.(scene);
  resize?.(scene);
  let w = innerWidth, h = innerHeight;
  new ResizeObserver(() => {
    if (w === innerWidth && h === innerHeight) return;
    w = innerWidth;
    h = innerHeight;
    grid.resize();
    resize?.(scene);
    if (scene.paused) paint();
  }).observe(canvas);

  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  addEventListener("pointermove", (e) => {
    const [x, y] = at(e);
    if (pointer.active) pointer.speed = Math.min(80, pointer.speed + Math.hypot(x - pointer.x, y - pointer.y) * 0.2);
    Object.assign(pointer, { x, y, active: true, moved: performance.now() });
  }, { passive: true });
  const gone = () => (pointer.active = false);
  document.documentElement.addEventListener("pointerleave", gone);
  addEventListener("blur", gone);
  addEventListener("pointerup", (e) => e.pointerType === "touch" && gone());
  addEventListener("click", (e) => {
    if (e.target.closest("a, button, input, label, form") || String(getSelection())) return;
    const [x, y] = at(e);
    click?.(scene, x, y);
    scene.refresh(1);
  });

  const button = document.querySelector("[data-pause]");
  const label = () => {
    if (button) button.textContent = scene.paused ? "Play" : "Pause";
  };
  button?.addEventListener("click", () => {
    scene.paused = !scene.paused;
    label();
    schedule();
  });
  document.addEventListener("visibilitychange", schedule);
  label();
  schedule();
  scene.advance = advance;
  onLive?.(scene);
  return scene;
}

/** Page elements as boxes in canvas pixels. */
export const boxesOf = (canvas, selector) => {
  const o = canvas.getBoundingClientRect();
  return [...document.querySelectorAll(selector)]
    .map((n) => n.getBoundingClientRect())
    .filter((b) => b.width && b.height)
    .map((b) => ({ left: b.left - o.left, right: b.right - o.left, top: b.top - o.top, bottom: b.bottom - o.top }));
};
