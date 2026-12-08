// @ts-check
// NEON BLACKOUT — the fight (docs/기획서.md §5 전투, roadmap 3–4): the security drone, the hero's punch and guard.
//
// The fight turns on the light the robot carries. A drone patrols with its searchlight sweeping the floor. When the
// hero comes into its sight (near enough, nothing solid between), its beam LOCKS on the hero: a dotted pink line,
// the only sign of being spotted. Then it fights from a distance:
//   LASER  it hangs back and aims: the beam goes solid and blinks faster, then holds still for a moment, then a pink
//          bolt flies down the line. Hit, the hero is thrown back.
//   RAM    if the hero gets under it, it shakes, then drops straight at the hero.
// The hero answers with two things:
//   GUARD  hold ↓ on the ground: the robot crouches and holds its neon tube up in front like a shield; the tube
//          burns brighter. A laser that meets the tube from the front is THROWN BACK, now green (the tube's light),
//          straight at the drone that fired it: that hurts it, but ONLY when ↓ went down just before the bolt
//          arrived (G.PARRY ticks). A guard already held only blocks it, and that costs the tube its charge.
//          Holding the guard drains the tube too; let go, it fills again. Empty, the guard breaks: the tube
//          stutters, the robot cannot guard for a moment, and the next bolt goes through. The tube's own glow is
//          the only gauge. A ram into the guard is blocked and leaves the drone dazed. The guard only covers the
//          front, and the robot can only shuffle while it holds it.
//   PUNCH  X or J: one short punch with the free hand. A drone that is dazed, or stalled after its ram, is open.
// A drone falls after three hurts (bolts or punches). The hero's tube goes out after three hits: the robot sinks and
// the room starts again from where it came in. There is no health bar and no hearts.
//
// While any drone hunts, the room's ways out are shut (`locked`): the scene does not switch while it is true.
//
//   const fight = createCombat({ grid, hero, ctl, dash, ps, seed, walk: 64, drones: [...] });
//   each tick:  fight.step(dt, input, cam, (inp) => { world.update(dt); ctl.update(dt, dash.update(inp, ctl.anim)); });
//               if (fight.restart) sim.reset();   // the tube went out: back to the room's entrance
//   render:     fight.draw(r) (after the hero) · fight.lights(r)
import { liveStyle, hexToLinear, hash2, defineEmitters, Z } from './engine/pixelcore.js';
import { NEON } from './art.js';
import { SHELL, LEGS, TUBE, EYE, ATTACK } from './hero.js';
import { run } from './save.js';
import { sound } from './sound.js';
import { say, curtain } from './speech.js';

const PINK = NEON.pink, PINK_LIGHT = hexToLinear(PINK[2]), GREEN_LIGHT = hexToLinear(TUBE[1]);
const HOT = [0xffffff, NEON.cyan[NEON.cyan.length - 1], PINK[PINK.length - 1]];
const HOT_GREEN = [0xffffff, TUBE[2], TUBE[1]];
/** ticks: alert, aim (the last HOLD of it the aim stands still), after a shot, ram wind-up, ram, after a ram,
 *  dazed, how long unseen before it gives up, between attacks */
const T = { ALERT: 18, AIM: 48, HOLD: 12, SHOT: 26, WIND: 26, RAM: 18, RECOVER: 44, STUN: 60, LOSE: 120, COOL: 40 };
/** px/s: patrol, chase, ram, a bolt, a thrown-back bolt · px: how far it sees, how far it keeps, nearer than this it rams */
const V = { PATROL: 28, CHASE: 66, RAM: 220, BOLT: 210, BACK: 300, SIGHT: 170, KEEP: 78, NEAR: 40 };
const HUNTING = new Set(['lesson', 'alert', 'chase', 'aim', 'shot', 'windup', 'ram', 'recover', 'stun']);
/** hits the hero takes before the tube goes out; hurts a drone takes before it falls */
const HERO_HITS = 3, DRONE_HP = 3;
/** ticks the tube takes to go out before the room starts again */
const OUT_T = 80;
/** the guard: ticks after ↓ goes down in which a bolt is thrown back (later it is only blocked); the tube's charge
 *  lost per tick held and per block, gained per tick let go; ticks the guard stays broken when the charge runs out */
const G = { PARRY: 18, DRAIN: 1 / 240, BLOCK: 0.34, REGEN: 1 / 150, BROKEN: 90 };
/** the drone's drawing scale: local px are doubled */
const K = 2;
/** the first-meeting scenes already played this run (by key): a restart or a return does not play one again */
const TAUGHT = new Set();
/** the practice drone (drones[i].slow): a longer aim, a longer still moment, a slower bolt, no ram, longer between */
const SLOW = { AIM: 72, HOLD: 24, BOLT: 150, COOL: 70 };

/**
 * @param {{ grid: any, hero: any, ctl: any, dash: any, ps: any, seed: number, walk?: number, demo?: boolean,
 *   drones: { x0: number, x1: number, y: number, yMin: number, yMax: number, floor: number, slow?: boolean }[],
 *   lesson?: { key: string, x: number, y: number, mentor: any } }} o
 *   drones: patrol from x0 to x1 at height y, kept between yMin and yMax, the floor its beam sweeps (scene px);
 *     slow: the practice drone (SLOW) ·
 *   lesson: the first meeting, shown and not told. A broken robot like the hero sits slumped at (x, y) (`mentor`:
 *     a second createRobotHero). When the hero comes near, the hero stops and a "!" pops over its head; the drone
 *     flies over and aims at the slumped robot instead; it gets up, holds its tube up just before the bolt lands and
 *     throws it back (the drone is dazed); then its tube goes out for good and it sinks. Then the hero has control
 *     and the fight starts. Played once per run (`key`); in the demo, never.
 */
export function createCombat(o) {
  const { grid, hero, ctl, dash, ps, seed } = o, act = hero.act, A = ctl.anim, walk = o.walk ?? 64;
  const EM = defineEmitters(ps, { sparks: { colors: HOT }, greens: { preset: 'sparks', colors: HOT_GREEN } });
  const S_BODY = liveStyle({ z: Z.HERO + 0.002, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
  const S_LENS = liveStyle({ z: Z.HERO + 0.001, occ: 0, emis: 110, emisGI: 0, outline: null, shade: 'flat' });
  const BEAM = { x: 0, y: 0, color: PINK_LIGHT, intensity: 0.3, radius: 24, kind: 'point', soft: true, name: 'drone-beam' };
  const FLASH = { x: 0, y: 0, color: PINK_LIGHT, intensity: 0.9, radius: 40, kind: 'point', soft: true, name: 'hit-flash' };
  const BOLT = { x: 0, y: 0, color: PINK_LIGHT, intensity: 0.5, radius: 22, kind: 'point', soft: true, name: 'bolt' };
  const solid = (/** @type {number} */ x, /** @type {number} */ y) => {
    const tx = x >> 3, ty = y >> 3;
    return tx >= 0 && ty >= 0 && tx < grid.w && ty < grid.h && grid.kinds[ty * grid.w + tx] === 1;
  };
  /** nothing solid between two points (every 4 px) */
  const clear = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4);
    for (let i = 1; i < n; i++) if (solid(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n))) return false;
    return true;
  };
  /** the guard's tube, scene px: in front of the crouched robot at chest height */
  const tubeAt = () => [A.x + A.facing * 8, A.y - 15];
  /** a thing coming from side `dir` (+1 = from the right) meets the guard: the guard faces it */
  const guards = (/** @type {number} */ from) => act.guard && act.out === 0 && act.hurt === 0 && from === (A.facing < 0 ? -1 : 1);
  /** the first meeting (null without one) */
  const L = o.lesson ? { ...o.lesson, phase: 'wait', t: 0, side: 1, A: { x: o.lesson.x, y: o.lesson.y, vx: 0, vy: 0, grounded: true, facing: 1 } } : null;
  const M = L ? L.mentor.act : null;
  /** the slumped robot's tube, scene px (where it holds it up) */
  const mentorTube = () => [L.A.x + L.A.facing * 8, L.A.y - 15];
  /** the hero is held still while the first meeting plays */
  const held = () => !!L && (L.phase === 'notice' || L.phase === 'show' || L.phase === 'after');

  const f = {
    /** the room's ways out are shut while this is true */
    locked: false,
    /** the tube went out and its time is up: the scene starts the room again (and calls reset) */
    restart: false,
    hits: 0, freeze: 0, flash: 0, cool: 0, seen: false, reflects: 0,
    /** @type {any[]} */ drones: [],
    /** @type {{ x: number, y: number, vx: number, vy: number, back: boolean, from: any, t: number }[]} */ bolts: [],
    reset() {
      f.drones = o.drones.map((d, i) => ({ x: (d.x0 + d.x1) >> 1, y: d.y, vx: 0, vy: 0, dir: i % 2 ? -1 : 1, hp: DRONE_HP, state: 'patrol', t: 0, unseen: 0, cd: 0, aimX: d.x0, aimY: d.floor, cvx: 0, cvy: 0, struck: -1, shots: 0, home: d, k: i }));
      f.bolts = [];
      if (L) {
        L.mentor.reset(L.A.x, L.A.y, 1);
        const done = o.demo || TAUGHT.has(L.key);
        L.phase = done ? 'done' : 'wait'; L.t = 0;
        M.out = done ? 70 : 30; M.sit = 7;   // sat on the floor, the eye faint (alive) · after the meeting: dark for good
      }
      act.energy = 1; act.broken = 0; act.guardT = 0;
      f.locked = false; f.restart = false; f.hits = 0; f.freeze = 0; f.flash = 0; f.cool = 0; f.seen = false; f.reflects = 0;
      if (!dash.k) ctl.feel.RUN_MAX = walk;
    },
    /**
     * One tick of the fight around the physics step it wraps.
     * @param {number} dt @param {any} input the player's (or the autopilot's) @param {any} cam
     * @param {(inp: any) => void} physics the scene's world + controller step, given the input the fight lets through
     */
    step(dt, input, cam, physics) {
      const can = (/** @type {string} */ a) => !input.actions || input.actions.includes(a);
      // the hero's own timers
      if (act.out > 0) { act.out++; if (act.out >= OUT_T) f.restart = true; }
      if (act.hurt > 0) act.hurt--;
      if (act.inv > 0) act.inv--;
      if (act.attack > 0) act.attack--;
      if (act.glint > 0) act.glint--;
      if (act.broken > 0) act.broken--;
      if (f.cool > 0) f.cool--;
      if (L) lesson(dt);
      // what the hero asks: a punch, the guard
      const free = act.out === 0 && act.hurt === 0 && !held();
      if (free && act.attack === 0 && f.cool === 0 && can('attack') && input.pressed('attack')) { act.attack = ATTACK; f.cool = ATTACK + 6; f.drones.forEach((d) => { d.struck = -1; }); sound.play('punch', A.x, A.y); }
      act.guard = free && act.attack === 0 && act.broken === 0 && A.grounded && can('down') && input.down('down');
      act.guardT = act.guard ? act.guardT + 1 : 0;
      if (act.guardT === 1) sound.play('guard', A.x, A.y);
      act.energy = act.guard ? act.energy - G.DRAIN : Math.min(1, act.energy + G.REGEN);
      if (act.guard && act.energy <= 0) breakGuard();
      if (!dash.k) ctl.feel.RUN_MAX = act.guard ? Math.round(walk * 0.3) : walk;
      // the hit stop: everything holds for a few ticks
      if (f.freeze > 0) { f.freeze--; return; }
      physics(free ? input : NONE);
      if (act.out > 0) { f.locked = true; return; }
      f.seen = false;
      for (const d of f.drones) {
        drone(d, dt);
        if (d.state === 'dead') sound.stop(`drone${d.k}`); else sound.loop(`drone${d.k}`, 'drone_hum', d.x, d.y);   // its rotors
      }
      bolts(dt);
      f.locked = !o.demo && f.drones.some((d) => HUNTING.has(d.state));   // the autopilot (demo) is never shut in
      if (f.flash > 0) f.flash--;
    },
    /** @param {any} r */
    draw(r) {
      const B = r.batch;
      if (L) { L.mentor.draw(r); drawNotice(B); }
      for (const d of f.drones) drawDrone(B, d);
      drawBolts(B);
    },
    /** @param {any} r */
    lights(r) {
      for (const d of f.drones) {
        if (d.state === 'dead') continue;
        const on = HUNTING.has(d.state);
        BEAM.x = d.aimX; BEAM.y = d.aimY - 4; BEAM.intensity = on ? 0.45 : 0.28; BEAM.radius = on ? 26 : 22;
        r.addLight(BEAM);
      }
      for (const b of f.bolts) { BOLT.x = Math.round(b.x); BOLT.y = Math.round(b.y); BOLT.color = b.back ? GREEN_LIGHT : PINK_LIGHT; r.addLight(BOLT); }
      if (f.flash > 0) { FLASH.intensity = 0.3 + f.flash * 0.12; r.addLight(FLASH); }
    },
    stats() { return { hits: f.hits, locked: f.locked, guard: !!act.guard, energy: act.energy.toFixed(2), broken: act.broken, seen: f.seen, reflects: f.reflects, bolts: f.bolts.length, near: Math.round(Math.min(999, ...f.bolts.filter((b) => !b.back).map((b) => Math.hypot(b.x - A.x, b.y - A.y + 15)))), drones: f.drones.map((d) => `${d.state}:${Math.round(d.x)},${Math.round(d.y)}:${d.hp}`).join(' ') }; },
  };
  const NONE = { down: () => false, pressed: () => false, buffered: () => false, consume: () => {}, axisX: () => 0, axisY: () => 0, actions: [] };

  /** sparks and a flash at (x, y) @param {number} x @param {number} y @param {number} n @param {boolean} [green] */
  const spark = (x, y, n, green) => { ps.burst(green ? EM.greens : EM.sparks, x, y, n); FLASH.x = x; FLASH.y = y; FLASH.color = green ? GREEN_LIGHT : PINK_LIGHT; f.flash = 6; };

  /** the hero is hit from side `dir` */
  const hurt = (/** @type {number} */ dir) => {
    if (o.demo || act.inv > 0 || act.out > 0) return;
    f.hits++;
    act.hurt = 22; act.inv = 70; act.attack = 0; act.guard = false;
    ctl.vx = dir * 140; ctl.vy = -120;
    f.freeze = 6;
    spark(A.x, A.y - 14, 9);
    sound.play('hurt', A.x, A.y);
    if (f.hits >= HERO_HITS) { act.out = 1; run.outs++; sound.play('tube_out', A.x, A.y); curtain(OUT_T / 60, 0.6, 1.0); }   // the tube goes out: black, a beat, the room again
  };

  /** the tube's charge ran out: the guard breaks for a while */
  const breakGuard = () => {
    act.energy = 0; act.broken = G.BROKEN; act.guard = false; act.guardT = 0;
    sound.play('guard_break', A.x, A.y);
    const [tx, ty] = tubeAt(); ps.burst(EM.greens, Math.round(tx), Math.round(ty), 5);
  };
  /** something hit the guard: a block costs charge (thrown back costs nothing) @param {boolean} parry */
  const blocked = (parry) => {
    if (parry) { act.energy = Math.min(1, act.energy + 0.1); return; }
    act.energy -= G.BLOCK;
    if (act.energy <= 0) breakGuard();
  };

  /** a drone is hurt (by a punch or its own bolt thrown back) and knocked toward `dir` */
  const harm = (/** @type {any} */ d, /** @type {number} */ dir, /** @type {boolean} */ green) => {
    d.hp--; d.vx = dir * 150; d.t = 0; d.unseen = 0; d.cd = T.COOL;
    f.freeze = 5;
    spark(Math.round(d.x), Math.round(d.y), 12, green);
    sound.play('punch_hit', d.x, d.y);
    if (d.hp <= 0) { d.state = 'dead'; d.vy = -60; sound.play('drone_fall', d.x, d.y); } else d.state = 'stun';
  };

  /** the bolts in flight */
  const bolts = (/** @type {number} */ dt) => {
    f.bolts = f.bolts.filter((b) => {
      b.t++;
      if (b.back && b.lesson && b.from.state !== 'dead') {   // the first meeting's bolt finds its drone whatever it does
        const e = Math.hypot(b.from.x - b.x, b.from.y - b.y) || 1; b.vx = ((b.from.x - b.x) / e) * V.BACK; b.vy = ((b.from.y - b.y) / e) * V.BACK;
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.t > 180 || solid(Math.round(b.x), Math.round(b.y))) { ps.burst(b.back ? EM.greens : EM.sparks, Math.round(b.x), Math.round(b.y), 4); return false; }
      if (!b.back && b.lesson) {   // the first meeting: the slumped robot throws it back
        const [tx, ty] = mentorTube();
        if (Math.hypot(b.x - tx, b.y - ty) < 44) { M.guard = true; M.out = 0; M.sit = 0; }
        if (Math.abs(b.x - tx) < 7 && Math.abs(b.y - ty) < 12) {
          const d = b.from, e = Math.hypot(d.x - b.x, d.y - b.y) || 1;
          b.back = true; b.vx = ((d.x - b.x) / e) * V.BACK; b.vy = ((d.y - b.y) / e) * V.BACK; b.t = 0;
          M.glint = 10; f.freeze = 6;
          sound.play('reflect', tx, ty);
          spark(Math.round(tx), Math.round(ty), 10, true);
          L.phase = 'after'; L.t = 0;
        }
        return true;
      }
      if (!b.back) {
        // the guard: met at the tube from the front, the bolt goes back the way it came, at its drone
        const [tx, ty] = tubeAt(), from = b.vx > 0 ? -1 : 1;
        if (guards(from) && Math.abs(b.x - tx) < 7 && Math.abs(b.y - ty) < 12) {
          if (act.guardT > G.PARRY) {   // held too long: only blocked, the bolt breaks on the tube
            ctl.vx = -from * 60; act.glint = 3; f.freeze = 2;
            ps.burst(EM.sparks, Math.round(tx), Math.round(ty), 5);
            sound.play('block', tx, ty);
            blocked(false);
            return false;
          }
          blocked(true);
          const d = b.from, aim = d.state === 'dead' ? [b.x - b.vx, b.y - b.vy] : [d.x, d.y], e = Math.hypot(aim[0] - b.x, aim[1] - b.y) || 1;
          b.back = true; b.vx = ((aim[0] - b.x) / e) * V.BACK; b.vy = ((aim[1] - b.y) / e) * V.BACK; b.t = 0;
          act.glint = 10; f.freeze = 4; f.reflects++;
          sound.play('reflect', tx, ty);
          ctl.vx = -from * 40;
          spark(Math.round(tx), Math.round(ty), 8, true);
          return true;
        }
        if (Math.abs(b.x - A.x) < 5 && b.y > A.y - 22 && b.y < A.y) { hurt(b.vx > 0 ? 1 : -1); return false; }
        return true;
      }
      // thrown back: it hurts whichever drone it meets
      for (const d of f.drones) if (d.state !== 'dead' && Math.abs(b.x - d.x) < 13 && Math.abs(b.y - d.y) < 9) {
        if (b.lesson) { d.vx = (b.vx > 0 ? 1 : -1) * 150; d.state = 'stun'; d.t = 0; d.cd = T.COOL; f.freeze = 5; spark(Math.round(d.x), Math.round(d.y), 12, true); }   // dazed, not hurt
        else harm(d, b.vx > 0 ? 1 : -1, true);
        return false;
      }
      return true;
    });
  };

  /** one drone, one tick @param {any} d @param {number} dt */
  const drone = (d, dt) => {
    d.t++;
    if (d.cd > 0) d.cd--;
    const hx = A.x, hy = A.y - 12, dx = hx - d.x, dy = hy - d.y, dist = Math.hypot(dx, dy);
    if (d.state === 'dead') {
      if (!solid(Math.round(d.x), Math.round(d.y) + 7)) { d.vy = Math.min(260, d.vy + 500 * dt); d.y += d.vy * dt; d.x += d.vx * dt; d.vx *= 0.96; }
      else d.vx = 0;
      if (d.t % 50 === 0 && hash2(d.t, d.k, seed) < 0.5) ps.burst(EM.sparks, Math.round(d.x), Math.round(d.y), 3);
      return;
    }
    // does it see the hero this tick? near enough, and nothing solid in between
    const range = HUNTING.has(d.state) ? V.SIGHT * 1.4 : V.SIGHT;
    const sees = act.out === 0 && (!L || L.phase === 'done') && dist < range && clear(d.x, d.y + 6, hx, hy);
    if (sees) f.seen = true;
    d.unseen = sees ? 0 : d.unseen + 1;
    const H = d.home, bob = Math.round(Math.sin(d.t / 18) * 2);
    const toward = (/** @type {number} */ tx, /** @type {number} */ ty, /** @type {number} */ v) => {
      const ex = tx - d.x, ey = ty - d.y, e = Math.hypot(ex, ey);
      if (e > 1) { d.x += (ex / e) * Math.min(e, v * dt); d.y += (ey / e) * Math.min(e, v * dt); }
    };
    const lock = () => { if (d.target) { d.aimX = d.target[0]; d.aimY = d.target[1]; } else { d.aimX = hx; d.aimY = A.y - 10; } };
    const slow = !!H.slow, AIM = slow ? SLOW.AIM : T.AIM, HOLD = slow ? SLOW.HOLD : T.HOLD, COOL = slow ? SLOW.COOL : T.COOL;
    switch (d.state) {
      case 'lesson':   // the first meeting: it comes over to the slumped robot, its beam on it
        toward(L.x + L.side * 52, L.y - 58 + bob, V.CHASE);
        d.dir = -L.side; d.target = mentorTube(); lock();
        break;
      case 'patrol': {
        d.x += d.dir * V.PATROL * dt;
        if (d.x > H.x1) { d.x = H.x1; d.dir = -1; } else if (d.x < H.x0) { d.x = H.x0; d.dir = 1; }
        toward(d.x, H.y + bob, 30);
        // the beam sweeps the floor ahead of it
        d.aimX = Math.round(d.x + d.dir * 26 + Math.sin(d.t / 40) * 34); d.aimY = H.floor;
        if (sees) { d.state = 'alert'; d.t = 0; sound.play('drone_alert', d.x, d.y); }
        break;
      }
      case 'alert':   // the beam snaps onto the hero and holds there: that is being seen
        lock();
        if (d.t >= T.ALERT) { d.state = 'chase'; d.t = 0; d.cd = 20; }
        break;
      case 'chase': {   // it keeps its distance, up and to the side, and takes its shot from there
        const side = dx > 0 ? -1 : 1;
        toward(hx + side * V.KEEP, hy - 34 + bob, V.CHASE);
        d.dir = dx > 0 ? 1 : -1;
        if (sees) lock();
        if (d.unseen > T.LOSE) { d.state = 'search'; d.t = 0; break; }
        if (sees && d.cd === 0 && !f.bolts.some((b) => b.from === d)) {   // one bolt of its own in the air at a time
          if (Math.abs(dx) < V.NEAR && !slow) { d.state = 'windup'; d.t = 0; }
          else if (dist < V.SIGHT) { d.state = 'aim'; d.t = 0; }
        }
        break;
      }
      case 'aim':     // still in the air, the beam solid on the hero; the last moment the aim holds still
        if (!d.target) d.dir = dx > 0 ? 1 : -1;
        if (d.t === 1) sound.play('laser_charge', d.x, d.y);
        if (d.t === AIM - HOLD) sound.play('laser_lock', d.x, d.y);
        if (d.t < AIM - HOLD) lock();
        if (d.t >= AIM) {
          const sx = d.x + d.dir * 2 * K, sy = d.y + 4 * K, ex = d.aimX - sx, ey = d.aimY - sy, e = Math.hypot(ex, ey) || 1;
          const v = slow ? SLOW.BOLT : V.BOLT;
          f.bolts.push({ x: sx, y: sy, vx: (ex / e) * v, vy: (ey / e) * v, back: false, from: d, t: 0, lesson: !!d.target });
          sound.play('laser_fire', d.x, d.y);
          d.target = null; d.shots++; d.state = 'shot'; d.t = 0; d.cd = COOL;
        }
        break;
      case 'shot':    // a small kick back from the shot, then on
        if (d.t < 6) d.x -= d.dir * 30 * dt;
        if (d.t >= T.SHOT && (!L || L.phase === 'done')) { d.state = 'chase'; d.t = 0; }   // in the first meeting it waits for its bolt
        break;
      case 'windup':  // the hero got under it: it rises a little and shakes, then drops straight at the hero
        d.y -= 12 * dt; lock();
        if (d.t >= T.WIND) { const e = Math.hypot(dx, dy) || 1; d.cvx = (dx / e) * V.RAM; d.cvy = (dy / e) * V.RAM; d.state = 'ram'; d.t = 0; sound.play('drone_ram', d.x, d.y); }
        break;
      case 'ram': {
        d.x += d.cvx * dt; d.y += d.cvy * dt;
        if (Math.abs(A.x - d.x) < 13 && d.y > A.y - 30 && d.y < A.y + 2) {
          const from = d.cvx > 0 ? -1 : 1;
          if (guards(from)) {   // blocked by the tube: the drone bounces off, dazed
            act.glint = 10; ctl.vx = -from * 90; f.freeze = 4; f.reflects++; blocked(act.guardT <= G.PARRY);
            sound.play(act.guardT <= G.PARRY ? 'reflect' : 'block', A.x, A.y);
            spark(Math.round(d.x), Math.round(d.y) + 4, 8, true);
            d.vx = from * 120; d.state = 'stun'; d.t = 0; d.cd = T.COOL;
          } else { hurt(d.cvx > 0 ? 1 : -1); d.state = 'recover'; d.t = 0; d.cd = T.COOL; }
          break;
        }
        if (solid(Math.round(d.x), Math.round(d.y) + 6) || d.t >= T.RAM) { d.state = 'recover'; d.t = 0; d.cd = T.COOL; }
        break;
      }
      case 'recover':   // stalled on the ground for a moment after the ram (the opening to hit it), then it climbs away
        if (d.t > 26) toward(d.x - Math.sign(d.cvx) * 6, H.y + bob, 40);
        if (d.t >= T.RECOVER) { d.state = sees || d.unseen < T.LOSE ? 'chase' : 'search'; d.t = 0; }
        break;
      case 'stun':      // dazed: it sags and drifts; open to a punch
        d.x += d.vx * dt; d.vx *= 0.9; if (d.t < 20) d.y += 14 * dt;
        if (d.t >= T.STUN) { d.state = 'chase'; d.t = 0; d.unseen = 0; }
        break;
      case 'search':  // back up to its round; it can still see the hero on the way
        toward(Math.max(H.x0, Math.min(H.x1, d.x)), H.y, V.PATROL * 1.5);
        d.aimX = Math.round(d.x + d.dir * 20); d.aimY = H.floor;
        if (sees) { d.state = 'alert'; d.t = 0; sound.play('drone_alert', d.x, d.y); } else if (Math.abs(d.y - H.y) < 2) { d.state = 'patrol'; d.t = 0; }
        break;
    }
    d.x = Math.max(8, Math.min(grid.pxW - 8, d.x)); d.y = Math.max(H.yMin, Math.min(H.yMax, d.y));
    // the punch: the fist's box in its out ticks, once per punch
    const p = ATTACK - act.attack;
    if (act.attack > 0 && p >= 3 && p < 9 && d.struck !== act.attack + f.hits * 100) {
      const fx = A.x + A.facing * 12, fy = A.y - 15;
      if (Math.abs(fx - d.x) < 20 && Math.abs(fy - d.y) < 15) { d.struck = act.attack + f.hits * 100; harm(d, A.facing, false); }
    }
  };

  /** the first meeting, one tick @param {number} dt */
  const lesson = (dt) => {
    L.t++;
    const d = f.drones.reduce((a, b) => (Math.abs(b.x - L.x) < Math.abs(a.x - L.x) ? b : a), f.drones[0]);
    switch (L.phase) {
      case 'wait':
        if (Math.abs(A.x - L.x) < 62) {
          L.phase = 'notice'; L.t = 0; L.side = Math.sign(L.x - A.x) || 1; L.A.facing = L.side;
          d.state = 'lesson'; d.t = 0;
          ctl.vx = 0;
          sound.play('notice', A.x, A.y);
          say('이상 광원. 제거.', { sfx: 'speaker', hold: 2.6 });   // the security speaker: why it attacks
        }
        break;
      case 'notice':   // the "!": the hero stops; the drone comes over to the slumped robot
        if (L.t >= 64) { L.phase = 'show'; L.t = 0; d.state = 'aim'; d.t = 0; d.target = mentorTube(); }
        break;
      case 'show':     // it aims at the slumped robot; the robot gets up as the beam settles on it
        if (M.out > 0 && L.t % 2 === 0) M.out--;
        if (M.sit > 0 && L.t % 3 === 0) M.sit--;   // it gets up
        break;
      case 'after':    // it holds the guard a moment, then its tube goes out for good and it sinks
        if (L.t < 30) M.guard = true;
        else { M.guard = false; if (M.out === 0) { M.out = 1; sound.play('tube_out', L.A.x, L.A.y, 0.7); } else if (M.out < 70) M.out++; if (M.sit < 7 && L.t % 4 === 0) M.sit++; }   // and sits back down
        if (L.t >= 110) { L.phase = 'done'; TAUGHT.add(L.key); }
        break;
    }
    if (M.glint > 0) M.glint--;
    M.guardT = M.guard ? M.guardT + 1 : 0;
    L.mentor.update(dt, L.A, undefined, 0);
  };

  /** the "!" over the hero's head when it first sees the drone: pops up, holds, gone @param {any} B */
  const drawNotice = (B) => {
    if (L.phase !== 'notice' || L.t >= 46) return;
    const x = Math.round(A.x) + (A.facing < 0 ? -1 : 0), y = Math.round(A.y) - hero.H - 12 - (L.t < 4 ? 2 : L.t < 7 ? 1 : 0);
    S_LENS.emis = 120; B.style(S_LENS);
    B.rect(x, y, 2, 6, EYE[2]); B.rect(x, y + 6, 2, 1, EYE[1]);
    B.rect(x, y + 8, 2, 2, EYE[2]);
  };

  /** the drone, local px (doubled) round its centre, facing d.dir @param {any} B @param {any} d */
  const drawDrone = (B, d) => {
    const shake = d.state === 'windup' ? ((d.t >> 1) & 1 ? 1 : -1) : d.state === 'stun' ? ((d.t >> 2) & 1 ? 1 : 0) : 0;
    const cx = Math.round(d.x) + shake, cy = Math.round(d.y), dir = d.dir < 0 ? -1 : 1, dead = d.state === 'dead';
    /** a rect in local px, K px each @param {number} lx @param {number} ly @param {number} w @param {number} h @param {number} c */
    const R = (lx, ly, w, h, c) => B.rect(dir > 0 ? cx + lx * K : cx - (lx + w) * K, cy + ly * K, w * K, h * K, c);
    /** one screen px at local (lx, ly) + (sx, sy) screen px: the details finer than a local px */
    const P = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ sx, /** @type {number} */ c) => B.rect(dir > 0 ? cx + lx * K + sx : cx - lx * K - 1 - sx, cy + ly * K, 1, 1, c);
    B.style(S_BODY);
    // the chassis: a squat disc, lit on top, dark below; two arms out to the rotors; an antenna at the back
    R(-6, -2, 12, 4, SHELL[2]); R(-5, -3, 10, 1, SHELL[3]); R(-5, 2, 10, 1, SHELL[0]);
    R(-6, 1, 12, 1, SHELL[1]);
    for (let i = -4; i < 5; i += 3) P(i, -1, 0, SHELL[1]);   // panel seams
    R(-10, -3, 4, 1, SHELL[1]); R(6, -3, 4, 1, SHELL[1]);
    R(-4, -6, 1, 3, SHELL[1]); P(-4, -7, 0, PINK[1]);
    // the rotors: two held blade positions, swapped every 2 ticks (still when it has fallen)
    const spin = dead ? 0 : (d.t >> 1) & 1;
    for (const rx of [-9, 8]) { R(rx, -4, 1, 1, LEGS[1]); if (spin) R(rx - 3, -5, 7, 1, LEGS[2]); else { R(rx, -5, 1, 1, LEGS[3]); R(rx - 1, -5, 3, 1, LEGS[1]); } }
    // the lens pod under the nose, its lens turned the way the beam points
    R(-2, 2, 5, 2, 0x07070c);
    if (dead) return;
    const on = HUNTING.has(d.state), aim = d.state === 'aim', lx = Math.max(-1, Math.min(2, Math.round((d.aimX - d.x) * dir / 12)));
    const AIM = d.home.slow ? SLOW.AIM : T.AIM, HOLD = d.home.slow ? SLOW.HOLD : T.HOLD;
    const blinkOn = !aim || d.t < AIM - HOLD - 18 ? true : ((d.t >> (d.t >= AIM - HOLD ? 1 : 2)) & 1) === 0;
    S_LENS.emis = on ? (blinkOn ? 120 : 70) : d.state === 'stun' && d.t & 4 ? 30 : 80; B.style(S_LENS);
    R(lx, 3, 2, 1, on ? PINK[3] : PINK[2]);
    if (aim && blinkOn) P(lx, 3, 1, 0xffffff);
    // the beam: a dotted line from the lens to where it points; solid while it aims, blinking at the end
    const bx = cx + (dir > 0 ? (lx + 1) * K : -(lx + 1) * K), by = cy + 4 * K, ex = d.aimX - bx, ey = d.aimY - by, n = Math.max(1, Math.round(Math.hypot(ex, ey)));
    if (aim && !blinkOn) return;
    S_LENS.emis = aim ? 90 : on ? 70 : 38; B.style(S_LENS);
    const step = aim ? 1 : on ? 2 : 3;
    for (let i = 3; i < n; i += step) B.rect(Math.round(bx + (ex * i) / n), Math.round(by + (ey * i) / n), 1, 1, aim ? PINK[2] : on ? PINK[2] : PINK[1]);
  };

  /** a bolt: a short streak along its flight, hot at the head; pink from the drone, green thrown back @param {any} B */
  const drawBolts = (B) => {
    S_LENS.emis = 125; B.style(S_LENS);
    for (const b of f.bolts) {
      const v = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / v, uy = b.vy / v, C = b.back ? TUBE : PINK;
      for (let i = 0; i < 10; i++) {
        const x = Math.round(b.x - ux * i), y = Math.round(b.y - uy * i), w = i < 3 ? 3 : 2;
        B.rect(x - 1, y - 1, w, w, i === 0 ? 0xffffff : i < 4 ? C[C.length - 1] : C[C.length - 2]);
      }
    }
  };

  f.reset();
  return f;
}
