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
//   hero.states.state: 'idle' | 'run' | 'air' | 'land' | 'dash' | 'attack' | 'guard' | 'hurt' | 'out' · hero.H: its height
//   hero.act: what the fight asks of the figure (combat.js sets it before update):
//     attack  ticks left of the punch (ATTACK at its start, 0 = none): the free hand, not the tube, shoots out of the
//             cloak; the tube hand pulls back
//     guard   crouched, the tube held up in front like a shield, burning brighter (it throws lasers back)
//     glint   ticks left of the flare when the guard throws something back
//     energy  the tube's charge 0..1 (the guard spends it): its glow and light sink with it
//     broken  ticks left of a broken guard (the charge ran out): the tube stutters
//     sit     0..7 px: sitting on the ground (7), knees up, the tube hand resting on the floor; between: getting up
//     hurt    ticks left of the flinch: a lean back, the eye and the tube stutter
//     out     ticks since the tube went out (0 = it has not): the robot sinks, the eye fades, no light
//     inv     ticks of grace after a hit (no new hit lands; the tube stutters while it lasts)
//     notube  the hand is empty: no tube, no glow, no light (the flashback before it was given; the end, plugged in)
import { liveStyle, rampFrom, hexToLinear, hash2, Z } from './engine/pixelcore.js';
import { sound } from './sound.js';

// ---- tones (dark -> light) -----------------------------------------------------------------------------------------
export const CLOAK = rampFrom([0x0b0910, 0x15111b, 0x211b29, 0x30283a], 4);
export const SHELL = rampFrom([0x121219, 0x22222d, 0x363644, 0x50505e], 4);
/** the legs: bare steel, a step lighter than the shell, so each step reads under the cloak in the dark street */
export const LEGS = rampFrom([0x2a2a36, 0x464656, 0x6a6a7c, 0x9494a6], 4);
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
export const HERO_RAMPS = [CLOAK, SHELL, LEGS, EYE, TUBE, ...GLOW];
/** the tube's light (linear rgb): it lights the hero's feet and whatever it walks past */
const TUBE_LIGHT = hexToLinear(TUBE[1]);

/** the hero's height, px (head top to feet) */
const H = 24;
/** the punch, in ticks: wind-up to 3, out from 3 to 8, back to ATTACK */
export const ATTACK = 16;
/** the walk: hips this far above the feet, a thigh and a shin of LEG px, CYCLE px of travel per two steps, feet
 * reaching HALF px ahead of and behind the hip. 12 px a step at the walk speed in main.js is about four steps a second. */
const HIP = -8, LEG = 5, CYCLE = 24, HALF = 6;

/**
 * @param {{ seed?: number, z?: number }} [o]
 */
export function createRobotHero(o = {}) {
  const seed = o.seed ?? 1, z = o.z ?? Z.HERO;
  const S_BODY = liveStyle({ z, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
  const S_EYE = liveStyle({ z, occ: 0, emis: 108, emisGI: 0, outline: null, shade: 'flat' });
  const S_TUBE = liveStyle({ z, occ: 0, emis: 100, emisGI: 0, outline: null, shade: 'flat' });
  const L = { x: 0, y: 0, color: TUBE_LIGHT, intensity: 0.32, radius: 30, kind: 'point', soft: true, name: 'hero-tube' };

  // state: place, facing, gait distance, timers; the cloak's hem as a held, sprung offset
  const st = {
    x: 0, y: 0, f: 1, dist: 0, tick: 0, air: false, land: 0, state: 'idle',
    trail: 0, trailV: 0, lift: 0, liftV: 0, hemT: 0, hemL: 0,
    blinkAt: 0, tubeLv: 100, armY: 0, dash: 0, moving: false,
  };
  const act = { attack: 0, guard: false, glint: 0, energy: 1, broken: 0, guardT: 0, sit: 0, hurt: 0, out: 0, inv: 0, notube: false, rest: 0 };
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
  /** the lean: everything above the hips (LEAN_Y) is drawn LEAN px forward (the dash) */
  let LEAN = 0, LEAN_Y = 0;
  const rect = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ c) => {
    if (w <= 0 || h <= 0) return;
    if (ly < LEAN_Y) lx += LEAN;
    const x = st.f > 0 ? st.x + lx : st.x - lx - w;
    B.rect(x, st.y + ly, w, h, c);
  };

  /** a 2 px stroke from (x0, y0) to (x1, y1), local px */
  const seg = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ c) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) rect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 2, 1, c);
  };
  /**
   * One leg from the hip (hx, hy) to the foot at (fx, ground + fy): thigh and shin of LEG px, the knee bent forward,
   * a foot pointing forward. c: the leg, k: the knee and the foot's top.
   */
  const leg = (/** @type {number} */ hx, /** @type {number} */ hy, /** @type {number} */ fx, /** @type {number} */ fy, /** @type {number} */ c, /** @type {number} */ k) => {
    const ax = fx, ay = fy - 1, dx = ax - hx, dy = ay - hy, d = Math.min(Math.hypot(dx, dy), LEG * 2 - 0.01) || 1;
    const h = Math.sqrt(Math.max(0, LEG * LEG - (d / 2) * (d / 2)));
    let nx = -dy / d, ny = dx / d;
    if (nx < 0) { nx = -nx; ny = -ny; }                    // the knee bends forward
    const kx = Math.round(hx + dx / 2 + nx * h), ky = Math.round(hy + dy / 2 + ny * h);
    seg(hx, hy, kx, ky, c);
    seg(kx, ky, ax, ay, c);
    rect(kx, ky, 2, 1, k);
    rect(ax, ay, 3, 1, k);
  };

  const hero = {
    H, states, act,
    /** @param {number} x @param {number} y @param {number} [f] */
    reset(x, y, f = 1) {
      st.x = Math.round(x); st.y = Math.round(y); st.f = f < 0 ? -1 : 1; st.dist = 0; st.tick = 0; st.air = false; st.land = 0;
      st.trail = 0; st.trailV = 0; st.lift = 0; st.liftV = 0; st.hemT = 0; st.hemL = 0; st.blinkAt = 150 + Math.floor(hash2(1, 7, seed) * 150);
      st.state = states.state = 'idle';
      act.attack = 0; act.guard = false; act.glint = 0; act.energy = 1; act.broken = 0; act.guardT = 0; act.sit = 0; act.hurt = 0; act.out = 0; act.inv = 0; act.notube = false; act.rest = 0;
    },
    /**
     * @param {number} dt @param {{ x: number, y: number, vx: number, vy: number, grounded: boolean, facing: number }} a
     * @param {(x: number, y: number, out: Float32Array) => void} [wind]
     * @param {number} [dash] the dash's progress (dash.js k: 1 at its start, 0 = none)
     */
    update(dt, a, wind, dash = 0) {
      st.dash = dash;
      st.tick++;
      st.x = Math.round(a.x); st.y = Math.round(a.y);
      if (a.facing) st.f = a.facing < 0 ? -1 : 1;
      if (a.grounded) {   // a footfall each half cycle (each foot plants once per CYCLE px)
        const was = Math.floor(st.dist / (CYCLE / 2));
        st.dist += Math.abs(a.vx) * dt;
        if (Math.floor(st.dist / (CYCLE / 2)) !== was && Math.abs(a.vx) > 8 && !o.silent) sound.play('step', a.x, a.y);
      }
      st.moving = Math.abs(a.vx) > 8;
      if (st.air && a.grounded) st.land = 6;
      st.air = !a.grounded;
      if (st.land > 0) st.land--;
      st.state = act.out > 0 ? 'out' : act.hurt > 0 ? 'hurt' : act.attack > 0 ? 'attack' : dash > 0 ? 'dash' : st.air ? 'air' : st.land > 0 ? 'land' : act.guard ? 'guard' : Math.abs(a.vx) > 8 ? 'run' : 'idle';
      states.state = st.state;
      // the cloak: it trails behind the motion and the wind, lifts in a fall; a spring, read in whole px every 3 ticks
      let wx = 0;
      if (wind) { wind(a.x, a.y - 12, WIND); wx = WIND[0]; }
      const tTrail = Math.min(4, Math.abs(a.vx) / 28) + Math.max(-1, Math.min(1, -wx * st.f)) * 1.2;
      const tLift = st.air ? Math.max(-1, Math.min(3, a.vy / 70)) : 0;
      st.trailV += ((tTrail - st.trail) * 40 - st.trailV * 9) * dt; st.trail += st.trailV * dt;
      st.liftV += ((tLift - st.lift) * 60 - st.liftV * 10) * dt; st.lift += st.liftV * dt;
      if (dash > 0) { st.trail = 7; st.trailV = 0; st.lift = 1; st.liftV = 0; st.hemT = 7; st.hemL = 1; }   // the cloak streams out behind
      else if (st.tick % 3 === 0) { st.hemT = Math.round(st.trail); st.hemL = Math.round(st.lift); }
      if (st.tick >= st.blinkAt + 9) st.blinkAt = nextBlink();
      st.tubeLv = act.out > 0 ? Math.max(0, 40 - act.out * 4) : act.hurt > 0 || (act.inv > 0 && (st.tick >> 3) % 3 === 0) ? (st.tick & 2 ? 30 : 70) : tubeLevel();
      // the tube's charge (the guard spends it): the glow sinks with it; broken, it stutters
      if (act.out === 0) st.tubeLv = act.broken > 0 ? (st.tick & 4 ? 22 : 55) : Math.round(12 + (st.tubeLv - 12) * act.energy);
    },
    /** @param {any} r the frame (r.batch; r.addLight when the renderer gives one) */
    draw(r) {
      B = r.batch;
      const walk = st.state === 'run' || (st.state === 'guard' && st.moving), air = st.air;
      // ---- the legs: a walk cycle driven by distance (CYCLE px = two steps), read in 8 held poses so each foot
      // plants, slides back under the body while it carries it, lifts and swings through: one step at a time.
      // Each leg is a thigh and a shin of LEG px with a knee that bends forward (two-bone reach from the hip).
      /** feet [front x, front y, back x, back y], local px from each hip's x and from the ground */
      let ff = 2, fy = 0, bf = -2, by = 0, bob = 0;
      if (st.dash > 0) { ff = HALF - 1; fy = air ? -2 : 0; bf = -HALF; by = -1; bob = 1; }   // the dash: a long low stride, the back foot pushing off
      else if (air) { ff = 3; fy = -4; bf = -2; by = -1; }
      else if (st.land > 0) { ff = 3; bf = -3; bob = 1; }
      else if (walk) {
        const p = (Math.floor(((st.dist / CYCLE) % 1) * 8) + 0.5) / 8;
        const foot = (/** @type {number} */ q) => {
          q = q % 1;
          if (q < 0.5) return [Math.round(HALF - (q / 0.5) * 2 * HALF), 0];
          const s = (q - 0.5) / 0.5;
          return [Math.round(-HALF + s * 2 * HALF), -Math.round(3 * Math.sin(Math.PI * s))];
        };
        [ff, fy] = foot(p); [bf, by] = foot(p + 0.5);
        bob = Math.abs(ff) >= HALF - 1 && Math.abs(bf) >= HALF - 1 ? 1 : 0;   // both feet down and spread: the hips sink
      } else bob = st.tick % 80 < 10 ? 1 : 0;                               // idle: a servo settle
      if (act.guard && !air) { bob += 3; ff = Math.max(ff, 3); bf = Math.min(bf, -3); }   // crouched behind the tube, feet set
      if (act.out > 0) { const s = Math.min(6, act.out >> 2); bob = s; ff = 3; bf = -3; fy = 0; by = 0; }   // sinking as the light goes
      if (act.sit > 0 && !air) { const k = Math.min(1, act.sit / 7); bob = Math.max(bob, Math.round(act.sit)); ff = Math.round(3 + 5 * k); bf = Math.round(-3 + 6 * k); fy = 0; by = 0; }   // sat on the floor, knees up
      const top = -H + bob, hipY = HIP + bob;
      const punch = ATTACK - act.attack, out = act.attack > 0 && punch >= 3 && punch < 9;
      LEAN = st.dash > 0 || out ? 1 : act.hurt > 0 ? -1 : 0; LEAN_Y = hipY;

      B.style(S_BODY);
      leg(-1, hipY, -1 + bf, by, LEGS[2], LEGS[2]);   // one step up from the old darkest: the legs read against a dark ground
      // the torso under the cloak (only its front shows through the opening)
      rect(-2, top + 8, 6, hipY - top - 7, SHELL[1]);
      rect(3, top + 9, 1, hipY - top - 9, SHELL[2]);
      leg(1, hipY, 1 + ff, fy, LEGS[2], LEGS[2]);
      // the cloak: shoulders to just above the knees at the front, longer at the back, trailing and lifting
      const cTop = top + 7, hemF = hipY + 1, hemB = hipY + 4 - st.hemL + (air ? -2 : 0);
      const rows = Math.max(1, hemB - cTop + 1);
      for (let i = 0; i < rows; i++) {
        const ly = cTop + i, t = i / rows;
        const back = -3 - Math.round(t * (4 + st.hemT * t));
        const front = ly <= hemF ? 2 + Math.round(t * 1.6) : -1 - Math.round((ly - hemF) * 1.2);
        if (front <= back) continue;
        rect(back, ly, front - back, 1, i === 0 ? CLOAK[3] : CLOAK[1]);
        rect(back, ly, 1, 1, CLOAK[0]);                                 // the back edge in shade
        const fold = back + Math.round((front - back) * 0.45);
        if (i > 2) rect(fold, ly, 1, 1, CLOAK[0]);                      // one fold down the cloth
        if (i > 0 && ly <= hemF) rect(front - 1, ly, 1, 1, CLOAK[2]);   // the front edge catches light
      }
      for (let lx = -3 - (4 + st.hemT); lx < -2; lx++) if (hash2(lx, 2, seed) < 0.4) rect(lx, hemB + 1, 1, 1, CLOAK[1]);   // torn hem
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
      // the arm and the tube: held low and forward, swinging against the near leg; raised in the air
      const swing = walk ? -Math.round(ff / 3) : 0;
      const guard = act.guard && act.attack === 0 && act.out === 0;
      const hy = guard ? top + 8 : air ? top + 9 : top + 14, hxp = act.attack > 0 ? 2 : guard ? 8 : 5 + swing;
      if (guard) {   // the arm straight out at chest height, the tube upright in the fist like a shield
        rect(2, top + 9, 2, 2, SHELL[2]);
        rect(3, top + 9, hxp - 3, 2, SHELL[1]);
        rect(hxp - 1, hy, 3, 2, SHELL[2]);
        rect(hxp, hy - 5, 2, 1, SHELL[0]); rect(hxp, hy + 5, 2, 1, SHELL[0]);
      } else {
        rect(2, top + 9, 2, 2, SHELL[2]);
        rect(Math.min(3, hxp - 1), top + 10, 2, Math.max(1, hy - top - 10), SHELL[1]);
        rect(hxp - 1, hy, 3, 2, SHELL[2]);
        if (!act.notube) { rect(hxp, hy - 4, 2, 1, SHELL[0]); rect(hxp, hy + 4, 2, 1, SHELL[0]); }   // the tube's end caps
      }
      // the punch: the free arm out of the cloak at chest height, a fist of bare shell (pulled back, out, back again)
      if (act.attack > 0) {
        const reach = punch < 3 ? -1 : punch < 9 ? 10 : Math.max(2, 10 - (punch - 8) * 2), ay = top + 10;
        if (reach > 2) rect(2, ay, reach - 1, 2, SHELL[2]);
        rect(reach, ay - 1, 3, 3, SHELL[3]);
        rect(reach, ay + 1, 3, 1, SHELL[1]);
      }
      // the glowing parts
      const blink = st.tick - st.blinkAt;
      S_EYE.emis = act.out > 0 ? Math.max(0, 108 - act.out * 2) : 108; B.style(S_EYE);
      if (act.out > 50 || (act.hurt > 0 && act.hurt & 4)) { /* the eye goes dark */ }
      else if (act.rest > 0) {   // resting at the end: the eye narrows slowly and closes to a dim line
        if (act.rest < 60) { rect(hx + 3, top + 3, 4, 1, EYE[2]); rect(hx + 7, top + 3, 1, 1, EYE[1]); }
        else if (act.rest < 120) rect(hx + 4, top + 3, 3, 1, EYE[1]);
        else rect(hx + 4, top + 3, 2, 1, EYE[0]);
      }
      else if (blink < 0 || blink >= 9) { rect(hx + 3, top + 3, 4, 1, EYE[2]); rect(hx + 7, top + 3, 1, 1, EYE[1]); }
      else if (blink >= 6) rect(hx + 4, top + 3, 3, 1, EYE[1]);
      if (act.notube) { /* an empty hand */ }
      else if (guard) {   // held up, the tube burns steady and bright; a white flare when it throws something back
        S_TUBE.emis = act.glint > 0 ? 130 : Math.round(62 + 56 * act.energy); B.style(S_TUBE);
        const lowC = act.energy < 0.35 && act.glint === 0;   // nearly spent: the tube goes to its dim tone
        rect(hxp, hy - 4, 2, 9, lowC ? TUBE[0] : TUBE[1]);
        if (!lowC || st.tick & 8) rect(hxp + (st.f > 0 ? 1 : 0), hy - 3, 1, 7, act.glint > 0 ? 0xffffff : lowC ? TUBE[1] : TUBE[2]);
        if (act.glint > 4) { rect(hxp + 2, hy - 1, 2, 1, TUBE[2]); rect(hxp + 2, hy + 1, 1, 1, TUBE[2]); }
      } else {
        S_TUBE.emis = st.tubeLv; B.style(S_TUBE);
        rect(hxp, hy - 3, 2, 7, st.tubeLv > 60 ? TUBE[1] : TUBE[0]);
        if (st.tubeLv > 60) rect(hxp + (st.f > 0 ? 1 : 0), hy - 2, 1, 5, TUBE[2]);
      }
      // the tube's light: steady (what swings is its glow, not the light, or the street would boil through the palette);
      // held up as a guard, brighter and wider; out, none
      if (typeof r.addLight === 'function' && act.out < 12 && !act.notube) {
        L.x = st.x + st.f * (hxp + 1); L.y = st.y + hy;
        L.intensity = act.out > 0 ? 0.4 * (1 - act.out / 12) : act.broken > 0 ? 0.1 : (guard ? (act.glint > 0 ? 0.8 : 0.55) : 0.4) * (act.glint > 0 ? 1 : 0.15 + 0.85 * act.energy); L.radius = guard ? 40 : 34;
        r.addLight(L);
      }
    },
  };
  return hero;
}
const WIND = new Float32Array(2);
