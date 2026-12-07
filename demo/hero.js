// @ts-check
// NEON BLACKOUT — the hero: a small cloaked repair robot (docs/기획서.md §5).
//
// From far off it is three shapes and nothing else: the TRIANGLE of the cloak, the long EYE slit, the TUBE it carries.
// The body is near black so it belongs to the city; only the eye (warm white) and the tube (sick green) take colours
// the signs do not use (pink, cyan, amber, violet). Its character is in the eye, which blinks now and then, and in the
// tube, which flickers weaker than the city's signs: power running out, told by the picture alone.
//
// Drawn from batch primitives every frame, facing right in local px (origin = the feet, -y up) and mirrored for the
// left. Every offset is a whole px and every change is held for whole ticks: no sub-px shimmer, no per-frame noise.
// Painted form tones are allowed for figures (law 3's exception): the top of each part is a step lighter.
//
//   const hero = createRobotHero({ seed });
//   hero.reset(x, y, facing) · hero.update(dt, ctl.anim, wind.sample) each tick · hero.draw(r) in render
//   hero.states.state: 'idle' | 'run' | 'air' | 'land' (for checks and traces) · hero.H: its height in px
import { liveStyle, rampFrom, hexToLinear, hash2, Z } from './engine/pixelcore.js';

// ---- tones (dark -> light) -----------------------------------------------------------------------------------------
export const CLOAK = rampFrom([0x0b0910, 0x15111b, 0x211b29, 0x30283a], 4);
export const SHELL = rampFrom([0x121219, 0x22222d, 0x363644, 0x50505e], 4);
export const EYE = rampFrom([0x7a5e3c, 0xd8b47c, 0xfff0d2], 3);
export const TUBE = rampFrom([0x2c4a22, 0x76b44c, 0xc6ee8a], 3);
/** a glow over the night: the tones the bloom makes between the dark behind the hero and its tube or eye. Without
 * them the palette snaps the green halo to grey, a disc that reads as a stain round the hero. */
const mix = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ k) => {
  const c = (/** @type {number} */ s) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (c(16) << 16) | (c(8) << 8) | c(0);
};
const NIGHT = [0x0e0c18, 0x1c1834, 0x2a2440];
export const GLOW = [TUBE[1], EYE[1]].flatMap((g) => NIGHT.map((n) => rampFrom([n, mix(n, g, 0.18), mix(n, g, 0.36), mix(n, g, 0.55)], 4)));
export const HERO_RAMPS = [CLOAK, SHELL, EYE, TUBE, ...GLOW];
/** the tube's light (linear rgb): it lights the hero's feet and whatever it walks past */
const TUBE_LIGHT = hexToLinear(TUBE[1]);

/** the hero's height, px (head top to feet) */
const H = 24;

/**
 * @param {{ seed?: number, z?: number }} [o]
 */
export function createRobotHero(o = {}) {
  const seed = o.seed ?? 1, z = o.z ?? Z.HERO;
  const S_BODY = liveStyle({ z, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
  const S_EYE = liveStyle({ z, occ: 0, emis: 108, emisGI: 0, outline: null, shade: 'flat' });
  const S_TUBE = liveStyle({ z, occ: 0, emis: 100, emisGI: 0, outline: null, shade: 'flat' });
  const L = { x: 0, y: 0, color: TUBE_LIGHT, intensity: 0.35, radius: 28, kind: 'spark', name: 'hero-tube' };

  // state: place, facing, gait distance, timers; the cloak's hem as a held, sprung offset
  const st = {
    x: 0, y: 0, f: 1, dist: 0, tick: 0, air: false, land: 0, state: 'idle',
    trail: 0, trailV: 0, lift: 0, liftV: 0, hemT: 0, hemL: 0,
    blinkAt: 0, tubeLv: 100, armY: 0,
  };
  const states = { state: 'idle' };

  /** the next blink: 2.5 – 5 s from now, seeded by the tick */
  const nextBlink = () => st.tick + 150 + Math.floor(hash2(st.tick, 7, seed) * 150);

  /** the tube's level for this tick: mostly steady, a held dip now and then, a rare dropout (6 held steps a second) */
  const tubeLevel = () => {
    const k = Math.floor(st.tick / 10), h = hash2(k, 3, seed + 11);
    if (h < 0.04) return 22;
    if (h < 0.16) return 62;
    return 92 + Math.floor(hash2(k, 5, seed) * 3) * 4;
  };

  // ---- drawing in local px (facing right), mirrored for the left -----------------------------------------------
  /** @type {any} */ let B = null;
  /** a w x h block at local (lx, ly) */
  const rect = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ c) => {
    if (w <= 0 || h <= 0) return;
    const x = st.f > 0 ? st.x + lx : st.x - lx - w;
    B.rect(x, st.y + ly, w, h, c);
  };

  const hero = {
    H, states,
    /** @param {number} x @param {number} y @param {number} [f] */
    reset(x, y, f = 1) {
      st.x = Math.round(x); st.y = Math.round(y); st.f = f < 0 ? -1 : 1; st.dist = 0; st.tick = 0; st.air = false; st.land = 0;
      st.trail = 0; st.trailV = 0; st.lift = 0; st.liftV = 0; st.hemT = 0; st.hemL = 0; st.blinkAt = 150 + Math.floor(hash2(1, 7, seed) * 150);
      st.state = states.state = 'idle';
    },
    /**
     * @param {number} dt @param {{ x: number, y: number, vx: number, vy: number, grounded: boolean, facing: number }} a
     * @param {(x: number, y: number, out: Float32Array) => void} [wind]
     */
    update(dt, a, wind) {
      st.tick++;
      st.x = Math.round(a.x); st.y = Math.round(a.y);
      if (a.facing) st.f = a.facing < 0 ? -1 : 1;
      if (a.grounded) st.dist += Math.abs(a.vx) * dt;
      if (st.air && a.grounded) st.land = 6;
      st.air = !a.grounded;
      if (st.land > 0) st.land--;
      st.state = st.air ? 'air' : st.land > 0 ? 'land' : Math.abs(a.vx) > 8 ? 'run' : 'idle';
      states.state = st.state;
      // the cloak: it trails behind the motion and the wind, lifts in a fall; a spring, read in whole px every 3 ticks
      let wx = 0;
      if (wind) { wind(a.x, a.y - 12, WIND); wx = WIND[0]; }
      const tTrail = Math.min(4, Math.abs(a.vx) / 28) + Math.max(-1, Math.min(1, -wx * st.f)) * 1.2;
      const tLift = st.air ? Math.max(-1, Math.min(3, a.vy / 70)) : 0;
      st.trailV += ((tTrail - st.trail) * 40 - st.trailV * 9) * dt; st.trail += st.trailV * dt;
      st.liftV += ((tLift - st.lift) * 60 - st.liftV * 10) * dt; st.lift += st.liftV * dt;
      if (st.tick % 3 === 0) { st.hemT = Math.round(st.trail); st.hemL = Math.round(st.lift); }
      if (st.tick >= st.blinkAt + 9) st.blinkAt = nextBlink();
      st.tubeLv = tubeLevel();
    },
    /** @param {any} r the frame (r.batch; r.addLight when the renderer gives one) */
    draw(r) {
      B = r.batch;
      const run = st.state === 'run', air = st.air;
      // gait: 4 held poses per 14 px of travel; idle: a servo settle of 1 px for 10 ticks every 80
      const ph = Math.floor((st.dist / 14) * 4) & 3;
      const bob = air ? 0 : st.land > 0 ? 1 : run ? (ph & 1 ? -1 : 0) : (st.tick % 80 < 10 ? 1 : 0);
      const top = -H + bob;               // head top
      const legL = air ? 3 : st.land > 0 ? 4 : 5;

      B.style(S_BODY);
      // legs (the far one darker), feet pointing forward
      const swing = run ? (ph === 0 ? 1 : ph === 2 ? -1 : 0) : 0;
      const lift = run && (ph & 1) ? 1 : 0;
      const legs = /** @type {[number, number, number][]} */ ([[-3 - swing, SHELL[0], 0], [1 + swing, SHELL[1], lift]]);
      for (const [lx, c, up] of legs) {
        const ly = air ? -legL - 2 : -legL - up;
        rect(lx, ly, 2, legL, c);
        rect(lx, ly + legL - 1, 3, 1, c === SHELL[1] ? SHELL[2] : SHELL[1]);
      }
      // the torso under the cloak (only its front shows through the opening)
      rect(-2, top + 8, 6, 11 - bob, SHELL[1]);
      rect(3, top + 9, 1, 9, SHELL[2]);
      // the cloak: shoulders to a hem that trails and lifts; a ragged edge that belongs to the cloth, never to the frame
      const cTop = top + 7, hemF = -legL + (air ? -1 : 0), hemB = -1 - st.hemL + (air ? -2 : 0);
      const rows = Math.max(1, hemB - cTop + 1);
      for (let i = 0; i < rows; i++) {
        const ly = cTop + i, t = i / rows;
        const back = -3 - Math.round(t * (4 + st.hemT * t));
        const front = ly <= hemF ? 2 + Math.round(t * 1.6) : -1 + Math.round((1 - t) * 3);
        if (front <= back) continue;
        rect(back, ly, front - back, 1, i === 0 ? CLOAK[3] : CLOAK[1]);
        rect(back, ly, 1, 1, CLOAK[0]);                                 // the back edge in shade
        const fold = back + Math.round((front - back) * 0.45);
        if (i > 2) rect(fold, ly, 1, 1, CLOAK[0]);                      // one fold down the cloth
        if (i > 0 && ly <= hemF) rect(front - 1, ly, 1, 1, CLOAK[2]);   // the front edge catches light
      }
      for (let lx = -3 - (4 + st.hemT); lx < 0; lx++) if (hash2(lx, 2, seed) < 0.4) rect(lx, hemB + 1, 1, 1, CLOAK[1]);   // torn hem
      rect(-3, cTop - 1, 6, 1, CLOAK[2]);                               // the collar
      // the head: an angular box, chamfered at the front top, a bent antenna stub at the back
      const hx = -3, hw = 8;
      rect(hx + 1, top, hw - 3, 1, SHELL[3]);
      rect(hx, top + 1, hw - 1, 1, SHELL[3]);
      rect(hx, top + 2, hw, 4, SHELL[2]);
      rect(hx, top + 1, 1, 5, SHELL[1]);
      rect(hx, top + 6, hw, 1, SHELL[1]);
      rect(hx + 1, top - 2, 1, 2, SHELL[1]); rect(hx, top - 3, 1, 1, SHELL[1]);
      // the visor: a dark slit the eye lives in
      rect(hx + 2, top + 3, hw - 2, 2, 0x07070c);
      // the arm and the tube: held low and forward; up in the air, swinging in the run
      const hy = air ? top + 9 : top + 14 + (run ? (ph === 1 ? -1 : ph === 3 ? 1 : 0) : 0), hxp = 5 + (run ? swing : 0);
      rect(2, top + 9, 2, 2, SHELL[2]);
      rect(3, top + 10, 2, Math.max(1, hy - top - 10), SHELL[1]);
      rect(hxp - 1, hy, 3, 2, SHELL[2]);
      rect(hxp, hy - 4, 2, 1, SHELL[0]); rect(hxp, hy + 4, 2, 1, SHELL[0]);   // the tube's end caps
      // the glowing parts
      const blink = st.tick - st.blinkAt;
      S_EYE.emis = 108; B.style(S_EYE);
      if (blink < 0 || blink >= 9) { rect(hx + 3, top + 3, 4, 1, EYE[2]); rect(hx + 7, top + 3, 1, 1, EYE[1]); }
      else if (blink >= 6) rect(hx + 4, top + 3, 3, 1, EYE[1]);
      S_TUBE.emis = st.tubeLv; B.style(S_TUBE);
      rect(hxp, hy - 3, 2, 7, st.tubeLv > 60 ? TUBE[1] : TUBE[0]);
      if (st.tubeLv > 60) rect(hxp + (st.f > 0 ? 1 : 0), hy - 2, 1, 5, TUBE[2]);
      // the tube's light: steady (what swings is its glow, not the light, or the street would boil through the palette)
      if (typeof r.addLight === 'function') {
        L.x = st.x + st.f * (hxp + 1); L.y = st.y + hy;
        r.addLight(L);
      }
    },
  };
  return hero;
}
const WIND = new Float32Array(2);
