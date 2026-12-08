// @ts-check
// NEON BLACKOUT — the epilogue: the city outside, after the tube went into its socket. No words of the robot's, one of
// the city's. The street seen from its far end, in the rain, nobody on it; high on a dark block one window burns
// steady green (the power room's, the one light the tube now keeps). A patrol drone comes in, stops at the window and
// scans it: "인가된 광원." (an authorized light: the light it hunted all game, now let be). It flies on. Black, then the
// title, lit this time (menu.js, ending).
//
//   const ep = createEpilogue(W, H);   ep.update() → true when it is over · ep.draw(B, r, camX, camY) · ep.drawUi(ui)
import { liveStyle, hexToLinear, Z } from './engine/pixelcore.js';
import { NEON } from './art.js';
import { SHELL, LEGS, TUBE } from './hero.js';
import { sound } from './sound.js';
import { say } from './speech.js';

const PINK = NEON.pink, INK = 0x08070c;
/** the timeline (ticks): fade in, the drone in, its scan, the line, away, fade out */
const T = { IN: 70, ENTER: 110, STOP: 300, SCAN: 320, SAY: 360, LEAVE: 470, OUT: 640, END: 720 };
/** the drone's scale: its local px are K screen px (as in combat.js) */
const K = 2;

/** @param {number} W @param {number} H */
export function createEpilogue(W, H) {
  const S_BODY = liveStyle({ z: Z.HERO + 0.002, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
  const S_LENS = liveStyle({ z: Z.HERO + 0.001, occ: 0, emis: 110, emisGI: 0, outline: null, shade: 'flat' });
  const S_WIN = liveStyle({ z: Z.WALL + 0.01, occ: 0, emis: 96, emisGI: 0, outline: null, shade: 'flat' });
  const S_FRAME = liveStyle({ z: Z.WALL + 0.009, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
  const WIN_LIGHT = { kind: 'point', x: 0, y: 0, z: 30, color: hexToLinear(TUBE[1]), intensity: 0.4, radius: 46, soft: true, name: 'ep-window' };
  const LENS_LIGHT = { kind: 'point', x: 0, y: 0, z: 20, color: hexToLinear(PINK[2]), intensity: 0.3, radius: 26, soft: true, name: 'ep-lens' };
  let t = 0;
  /** the drone, screen px from the camera (set in draw) */
  const d = { x: -30, y: 0 };
  /** where the drone is at tick t, relative to the window @returns {number[]} */
  const droneAt = () => {
    const sx = -W * 0.62 - 30, hx = -34, ex = W * 0.5;
    if (t < T.ENTER) return [sx, -16];
    if (t < T.STOP) { const u = (t - T.ENTER) / (T.STOP - T.ENTER), e = 1 - (1 - u) * (1 - u); return [Math.round(sx + (hx - sx) * e), -16 + Math.round(Math.sin(u * 6) * 2)]; }
    if (t < T.LEAVE) return [hx, -16 + ((t >> 4) & 1)];
    const u = (t - T.LEAVE) / (T.OUT - T.LEAVE);
    return [Math.round(hx + (ex - hx) * u * u), -16 - Math.round(u * 20)];
  };
  return {
    get t() { return t; },
    /** @returns {boolean} over */
    update() {
      t++;
      if (t === T.SCAN) sound.play('laser_charge');
      if (t === T.SAY) say('인가된 광원.', { sfx: 'speaker', hold: 2.4 });
      return t >= T.END;
    },
    /** @param {any} B @param {any} r @param {number} camX @param {number} camY */
    draw(B, r, camX, camY) {
      // the window: high on the dark block across the street, four panes burning steady green behind a cross of bars
      const wx = Math.round(camX + W * 0.66), wy = Math.round(camY + H * 0.24);
      B.style(S_FRAME);
      B.rect(wx - 1, wy - 1, 12, 14, INK); B.rect(wx - 2, wy + 13, 14, 1, SHELL[1]);   // the frame, its sill
      B.style(S_WIN);
      B.rect(wx + 1, wy + 1, 4, 5, TUBE[1]); B.rect(wx + 6, wy + 1, 4, 5, TUBE[1]);
      B.rect(wx + 1, wy + 7, 4, 5, TUBE[1]); B.rect(wx + 6, wy + 7, 4, 5, TUBE[2]);
      B.rect(wx + 2, wy + 2, 1, 2, TUBE[2]);
      if (typeof r.addLight === 'function') { WIN_LIGHT.x = wx + 5; WIN_LIGHT.y = wy + 6; r.addLight(WIN_LIGHT); }
      // the drone
      const [ox, oy] = droneAt(), cx = wx + ox, cy = wy + oy, dir = t < T.LEAVE ? 1 : 1;
      d.x = cx; d.y = cy;
      if (t >= T.ENTER && t < T.OUT) sound.loop('ep-drone', 'drone_hum', cx, cy);
      const R = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ c) => B.rect(dir > 0 ? cx + lx * K : cx - (lx + w) * K, cy + ly * K, w * K, h * K, c);
      B.style(S_BODY);
      R(-6, -2, 12, 4, SHELL[2]); R(-5, -3, 10, 1, SHELL[3]); R(-5, 2, 10, 1, SHELL[0]); R(-6, 1, 12, 1, SHELL[1]);
      R(-10, -3, 4, 1, SHELL[1]); R(6, -3, 4, 1, SHELL[1]); R(-4, -6, 1, 3, SHELL[1]);
      const spin = (t >> 1) & 1;
      for (const rx of [-9, 8]) { R(rx, -4, 1, 1, LEGS[1]); if (spin) R(rx - 3, -5, 7, 1, LEGS[2]); else { R(rx, -5, 1, 1, LEGS[3]); R(rx - 1, -5, 3, 1, LEGS[1]); } }
      R(-2, 2, 5, 2, 0x07070c);
      const scanning = t >= T.SCAN && t < T.LEAVE;
      S_LENS.emis = scanning ? 120 : 80; B.style(S_LENS);
      R(1, 3, 2, 1, scanning ? PINK[3] : PINK[2]);
      if (typeof r.addLight === 'function') { LENS_LIGHT.x = cx + 4; LENS_LIGHT.y = cy + 8; LENS_LIGHT.intensity = scanning ? 0.4 : 0.2; r.addLight(LENS_LIGHT); }
      // the scan: a dotted line from the lens sweeping down the window and back, then still on it while it speaks
      if (scanning) {
        const bx = cx + 4, by = cy + 8, k = t < T.SAY ? Math.abs(((t - T.SCAN) % 40) - 20) / 20 : 0.5;
        const tx = wx + 5, ty = wy + 1 + Math.round(k * 11), ex = tx - bx, ey = ty - by, n = Math.max(1, Math.round(Math.hypot(ex, ey)));
        S_LENS.emis = 70; B.style(S_LENS);
        for (let i = 3; i < n; i += 2) B.rect(Math.round(bx + (ex * i) / n), Math.round(by + (ey * i) / n), 1, 1, PINK[2]);
      }
    },
    /** the fade in from the power room's black and out to the title @param {any} ui */
    drawUi(ui) {
      const a = t < T.IN ? 1 - t / T.IN : t > T.OUT ? Math.min(1, (t - T.OUT) / (T.END - T.OUT - 20)) : 0;
      if (a > 0) ui.rect(0, 0, W, H, INK, a);
    },
  };
}
