// @ts-check
// NEON BLACKOUT — the first boss: the power room's manager (docs/기획서.md "회상 장면과 첫 보스").
//
// Not a villain: the city's power manager, the machine that cut the "unauthorised lights" in the flashback, still
// doing it. It hangs from a rail under the ceiling between the transformer and the owner's socket: a trolley, a
// telescoping neck, a heavy body with a violet power CORE in its chest (its weak point), a pink lens under it, two
// claw arms. It is beaten with the rules the hero already knows, nothing new to learn:
//   1  LASER   it aims (the beam goes solid and blinks) and fires THREE bolts on a steady beat. Each one must be met
//              by a fresh guard (↓ pressed just before it lands): a guard held through the burst only blocks the 2nd
//              and 3rd, and blocks cost the tube. A bolt thrown back flies at the core.
//   2  CLAW    it rides over the hero, raises a claw, and drives it into the floor. The claw sticks and the body
//              sags after it, low enough to punch the core. Guarded just as it lands, it sags longer and there is
//              no current; dodged, CURRENT runs out both ways along the wet floor first (feet on the floor only):
//              jump it, then punch.
//   3  DARK    it cuts the room's lights. The only light is the hero's tube and the boss's aim; it aims on an uneven
//              beat (no rhythm to lean on) and fires single bolts. Throw three back.
// Each stage takes three hits on the core. Then it powers down and rolls back along its rail: the way to the socket
// is open (`open`). Winning is not breaking it: it is plugging the tube in (power.js).
//
// The hero's side (guard, parry window, charge, punch, hits, the tube going out) is the same as combat.js.
//
//   const boss = createBoss({ grid, hero, ctl, dash, ps, seed, walk, demo, rail: { x0, x1, y }, floor, ceil, wake, stage, lights })
//   each tick: boss.step(dt, input, cam, physics) · if (boss.restart) reset · render: boss.draw(r), boss.lights(r)
//   boss.locked (the exits shut) · boss.open (beaten) · boss.stage (1..3 while fighting, 4 = down)
import { liveStyle, hexToLinear, hash2, defineEmitters, Z } from './engine/pixelcore.js';
import { NEON } from './art.js';
import { SHELL, LEGS, TUBE, ATTACK } from './hero.js';
import { run } from './save.js';
import { sound } from './sound.js';
import { say, curtain } from './speech.js';

const PINK = NEON.pink, VIOLET = NEON.violet, AMBER = NEON.amber, CYAN = NEON.cyan;
const PINK_LIGHT = hexToLinear(PINK[2]), GREEN_LIGHT = hexToLinear(TUBE[1]), VIOLET_LIGHT = hexToLinear(VIOLET[2]), CYAN_LIGHT = hexToLinear(CYAN[2]);
/** the hero's side, as combat.js */
const G = { PARRY: 18, DRAIN: 1 / 240, BLOCK: 0.34, REGEN: 1 / 150, BROKEN: 90 };
const HERO_HITS = 3, OUT_T = 80, CORE_HP = 3;
/** ticks: waking, a stage's change, the aim (and its still part), the burst's beat, the claw raised, its drop,
 *  stuck (missed), sagged (guarded), a flinch */
const T = { WAKE: 170, SHIFT: 110, AIM: 50, HOLD: 16, BEAT: 30, RAISE: 40, DROP: 10, STUCK: 140, SAG: 190, FLINCH: 30, COOL: 50, BREAK: 80 };
/** px/s: the trolley, a bolt, a thrown-back bolt, the current on the floor */
const V = { RAIL: 70, BOLT: 190, BOLT3: 215, BACK: 300, CURRENT: 120 };
/** the body: half width and half height (scene px); the core's radius */
const BW = 34, BH = 20, CORE = 8;
/** the stages already reached this run: a restart (the tube went out) starts again at the stage it was in */
let reached = 0;
/** the wake-up was seen this run */
let woken = false;

/**
 * @param {{ grid: any, hero: any, ctl: any, dash: any, ps: any, seed: number, walk?: number, demo?: boolean,
 *   rail: { x0: number, x1: number, y: number }, floor: number, ceil: number, wake: number,
 *   lights: (on: boolean) => void }} o
 *   rail: where the trolley runs (scene px) · wake: the hero past this x wakes it · lights: the room's lamps on/off
 */
export function createBoss(o) {
  const { grid, hero, ctl, dash, ps, seed } = o, act = hero.act, A = ctl.anim, walk = o.walk ?? 64;
  const EM = defineEmitters(ps, { sparks: { colors: [0xffffff, CYAN[3], VIOLET[3]] }, greens: { preset: 'sparks', colors: [0xffffff, TUBE[2], TUBE[1]] }, violet: { preset: 'sparks', colors: [0xffffff, VIOLET[3], VIOLET[2]] } });
  const S_BODY = liveStyle({ z: Z.HERO + 0.006, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
  const S_GLOW = liveStyle({ z: Z.HERO + 0.005, occ: 0, emis: 115, emisGI: 0, outline: null, shade: 'flat' });
  const L = {
    core: { x: 0, y: 0, color: VIOLET_LIGHT, intensity: 0.5, radius: 46, kind: 'point', soft: true, name: 'boss-core' },
    lens: { x: 0, y: 0, color: PINK_LIGHT, intensity: 0.35, radius: 26, kind: 'point', soft: true, name: 'boss-lens' },
    flash: { x: 0, y: 0, color: PINK_LIGHT, intensity: 0.9, radius: 46, kind: 'point', soft: true, name: 'boss-flash' },
    bolt: { x: 0, y: 0, color: PINK_LIGHT, intensity: 0.5, radius: 22, kind: 'point', soft: true, name: 'boss-bolt' },
    zap: { x: 0, y: 0, color: CYAN_LIGHT, intensity: 0.5, radius: 26, kind: 'point', soft: true, name: 'boss-current' },
  };
  const NONE = { down: () => false, pressed: () => false, buffered: () => false, consume: () => {}, axisX: () => 0, axisY: () => 0, actions: [] };
  const HOME = o.ceil + 74, LOW = o.floor - BH - 8;
  /** the top of whatever is solid under x (the floor, or the plinth): where a claw driven down at x lands */
  const groundAt = (/** @type {number} */ x) => {
    const tx = Math.max(0, Math.min(grid.w - 1, x >> 3));
    for (let ty = Math.max(0, (o.ceil >> 3) + 2); ty < grid.h; ty++) if (grid.kinds[ty * grid.w + tx] === 1 && ty * 8 > o.ceil + 40) return Math.min(o.floor, ty * 8);
    return o.floor;
  };
  /** the lens, scene px: under the body's front */
  const lensAt = () => [b.x + b.dir * 6, b.y + BH + 3];
  /** the tube while guarding (combat.js) */
  const tubeAt = () => [A.x + A.facing * 8, A.y - 15];
  /** something from side `from` (+1 = the right) meets the guard: the guard faces it */
  const guards = (/** @type {number} */ from) => act.guard && act.out === 0 && act.hurt === 0 && from === (A.facing < 0 ? -1 : 1);

  /** @type {any} */
  const b = { x: 0, y: 0, dir: -1, hp: CORE_HP, stage: 0, state: 'sleep', t: 0, cd: 0, shots: 0, aimX: 0, aimY: 0, flinch: 0,
    claw: { x: 0, y: 0, tx: 0 }, fronts: /** @type {any[]} */ ([]), rnd: 0, aimT: T.AIM, holdT: T.HOLD, goal: 0,
    /** broken apart: the body lies on the floor */ wreck: false, vy: 0, /** the pieces it shed */ junk: /** @type {any[]} */ ([]) };

  const f = {
    locked: false, restart: false, open: false, hits: 0, freeze: 0, flash: 0, cool: 0, reflects: 0,
    /** @type {any[]} */ bolts: [],
    get stage() { return b.stage; },
    get boss() { return b; },
    reset() {
      b.x = o.rail.x1; b.dir = -1; b.flinch = 0; b.fronts = []; b.shots = 0; b.cd = 0; b.t = 0;
      b.hp = CORE_HP;
      // after the tube went out it waits on its rail, awake, for the hero to come back in, then goes on with the stage
      // it was in (b.resume); beaten, its wreck lies on the floor
      b.wreck = false; b.junk = []; b.vy = 0;
      if (reached >= 4) { b.stage = 4; b.state = 'down'; b.x = Math.round((o.rail.x0 + o.rail.x1) / 2); b.y = o.floor - BH; b.wreck = true; shed(true); }
      else { b.stage = 0; b.state = 'sleep'; b.y = reached > 0 ? HOME : o.ceil + 34; b.resume = reached; }
      b.claw.x = b.x - 30; b.claw.y = b.y + 32;
      f.bolts = []; f.hits = 0; f.freeze = 0; f.flash = 0; f.cool = 0; f.restart = false; f.reflects = 0;
      f.open = b.stage >= 4; f.locked = b.stage >= 1 && b.stage < 4 && !o.demo;
      act.energy = 1; act.broken = 0; act.guardT = 0;
      if (!dash.k) ctl.feel.RUN_MAX = walk;
      o.lights(true);
    },
    /** @param {number} dt @param {any} input @param {any} cam @param {(inp: any) => void} physics */
    step(dt, input, cam, physics) {
      const can = (/** @type {string} */ a) => !input.actions || input.actions.includes(a);
      if (act.out > 0) { act.out++; if (act.out >= OUT_T) f.restart = true; }
      if (act.hurt > 0) act.hurt--;
      if (act.inv > 0) act.inv--;
      if (act.attack > 0) act.attack--;
      if (act.glint > 0) act.glint--;
      if (act.broken > 0) act.broken--;
      if (f.cool > 0) f.cool--;
      const waking = b.state === 'wake' && !o.demo;
      const free = act.out === 0 && act.hurt === 0 && !waking;
      if (free && act.attack === 0 && f.cool === 0 && can('attack') && input.pressed('attack')) { act.attack = ATTACK; f.cool = ATTACK + 6; b.struck = false; sound.play('punch', A.x, A.y); }
      act.guard = free && act.attack === 0 && act.broken === 0 && A.grounded && can('down') && input.down('down');
      act.guardT = act.guard ? act.guardT + 1 : 0;
      if (act.guardT === 1 && !f.open) sound.play('guard', A.x, A.y);
      act.energy = act.guard && !f.open ? act.energy - G.DRAIN : Math.min(1, act.energy + G.REGEN);
      if (act.guard && act.energy <= 0) breakGuard();
      if (!dash.k) ctl.feel.RUN_MAX = act.guard ? Math.round(walk * 0.3) : walk;
      if (f.freeze > 0) { f.freeze--; return; }
      physics(free ? input : NONE);
      if (act.out > 0) return;
      boss(dt, cam);
      bolts(dt);
      currents(dt);
      if (f.flash > 0) f.flash--;
      f.locked = !o.demo && b.stage >= 1 && b.stage < 4;
      if (b.stage >= 1 && b.stage < 4) sound.loop('boss-rail', 'boss_rail', b.x, o.rail.y);
    },
    /** @param {any} r */
    draw(r) { drawBoss(r.batch); drawBolts(r.batch); drawCurrents(r.batch); },
    /** @param {any} r */
    lights(r) {
      const down = b.stage >= 4, asleep = b.stage === 0;
      if (!down) {
        L.core.x = b.x; L.core.y = b.y; L.core.intensity = asleep ? 0.12 : b.stage === 3 ? 0.18 : b.flinch > 0 ? 0.9 : 0.45; r.addLight(L.core);
        if (!asleep) { const [lx, ly] = lensAt(); L.lens.x = b.aimX; L.lens.y = b.aimY - 4; L.lens.intensity = b.state === 'aim' || b.state === 'burst' ? 0.45 : 0.25; r.addLight(L.lens); void lx; void ly; }
      }
      for (const q of f.bolts) { L.bolt.x = Math.round(q.x); L.bolt.y = Math.round(q.y); L.bolt.color = q.back ? GREEN_LIGHT : PINK_LIGHT; r.addLight(L.bolt); }
      for (const c of b.fronts) for (const s of [-1, 1]) { L.zap.x = Math.round(c.x0 + s * c.d); L.zap.y = o.floor - 2; r.addLight(L.zap); }
      if (f.flash > 0) { L.flash.intensity = 0.3 + f.flash * 0.12; r.addLight(L.flash); }
    },
    stats() { return { stage: b.stage, bstate: b.state, hp: b.hp, bx: Math.round(b.x), by: Math.round(b.y), hits: f.hits, guard: !!act.guard, energy: act.energy.toFixed(2), reflects: f.reflects, bolts: f.bolts.length, fronts: b.fronts.length, open: f.open, locked: f.locked }; },
  };

  const spark = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ n, /** @type {any} */ em, /** @type {any} */ color) => { ps.burst(em, Math.round(x), Math.round(y), n); L.flash.x = x; L.flash.y = y; L.flash.color = color; f.flash = 7; };
  const hurt = (/** @type {number} */ dir) => {
    if (o.demo || act.inv > 0 || act.out > 0) return;
    f.hits++;
    act.hurt = 22; act.inv = 70; act.attack = 0; act.guard = false;
    ctl.vx = dir * 140; ctl.vy = -120;
    f.freeze = 6;
    spark(A.x, A.y - 14, 9, EM.sparks, PINK_LIGHT);
    sound.play('hurt', A.x, A.y);
    if (f.hits >= HERO_HITS) { act.out = 1; run.outs++; sound.play('tube_out', A.x, A.y); curtain(OUT_T / 60, 0.6, 1.0); }   // the tube goes out: black, a beat, the room again
  };
  const breakGuard = () => {
    act.energy = 0; act.broken = G.BROKEN; act.guard = false; act.guardT = 0;
    sound.play('guard_break', A.x, A.y);
    const [tx, ty] = tubeAt(); ps.burst(EM.greens, Math.round(tx), Math.round(ty), 5);
  };
  const blocked = (/** @type {boolean} */ parry) => {
    if (parry) { act.energy = Math.min(1, act.energy + 0.1); return; }
    act.energy -= G.BLOCK;
    if (act.energy <= 0) breakGuard();
  };
  /** the core is hit (a bolt thrown back, a punch) */
  const coreHit = (/** @type {number} */ dir) => {
    b.hp--; b.flinch = T.FLINCH; f.freeze = 6;
    spark(b.x, b.y, 14, EM.violet, VIOLET_LIGHT);
    sound.play('boss_hit', b.x, b.y);
    b.x += dir * 6;
    if (b.hp <= 0) { b.state = 'shift'; b.t = 0; f.bolts = []; b.fronts = []; sound.play('boss_cut', b.x, b.y); }
  };
  /** the next pseudo-random number of this fight (seeded) */
  const rnd = () => hash2(++b.rnd, 7, seed);
  const toward = (/** @type {number} */ gx, /** @type {number} */ gy, /** @type {number} */ v, /** @type {number} */ dt) => {
    gx = Math.max(o.rail.x0, Math.min(o.rail.x1, gx));
    const ex = gx - b.x, ey = gy - b.y, e = Math.hypot(ex, ey);
    if (e > 1) { b.x += (ex / e) * Math.min(e, v * dt); b.y += (ey / e) * Math.min(e, v * dt); }
    return e;
  };
  const fire = (/** @type {number} */ v) => {
    const [sx, sy] = lensAt(), ex = b.aimX - sx, ey = b.aimY - sy, e = Math.hypot(ex, ey) || 1;
    f.bolts.push({ x: sx, y: sy, vx: (ex / e) * v, vy: (ey / e) * v, back: false, t: 0 });
    sound.play('laser_fire', b.x, b.y);
  };
  const lock = () => { b.aimX = A.x; b.aimY = A.y - 12; };

  /** the pieces the machine sheds as it breaks: its two arms and claws, plates, shards of the core
   *  @param {boolean} settled already on the floor (a restart after the fight was won) */
  const shed = (settled) => {
    const x = Math.round(b.x), y = Math.round(b.y), P = [];
    for (const s of [-1, 1]) {
      P.push({ x: x + s * (BW - 3), y: y - 4, w: 15, h: 3, c: SHELL[1], top: SHELL[2], vx: s * 1.6, vy: -2.2, glow: 0 });   // an arm
      P.push({ x: x + s * (BW + 6), y: y + 30, w: 9, h: 6, c: LEGS[2], top: SHELL[3], vx: s * 0.9, vy: -0.6, glow: 0 });     // its claw
    }
    for (let i = 0; i < 6; i++) {
      const s = i & 1 ? 1 : -1, k = hash2(i, 11, seed);
      P.push({ x: x + s * (6 + k * 26), y: y - BH + 2 + (i % 3) * 8, w: 4 + Math.round(k * 5), h: 3 + (i % 2) * 2, c: i === 4 ? AMBER[1] : i % 2 ? SHELL[2] : SHELL[1], top: SHELL[3], vx: s * (0.6 + k * 1.8), vy: -1.5 - k * 2.5, glow: 0 });
    }
    for (let i = 0; i < 5; i++) {
      const k = hash2(i, 17, seed);
      P.push({ x: x - 4 + i * 2, y: y - 2, w: 2, h: 2, c: VIOLET[3], shard: true, glow: 1, vx: (k - 0.5) * 3.4, vy: -2.6 - k * 1.5 });  // the core's shards
    }
    if (settled) for (const p of P) { p.x = Math.round(p.x + p.vx * 22); p.y = o.floor - p.h; p.rest = true; p.glow = 0; }
    b.junk = P;
  };

  /** one tick of the machine @param {number} dt @param {any} cam */
  const boss = (dt, cam) => {
    b.t++;
    for (const p of b.junk) {   // the shed pieces fall, bounce once or twice, and lie still
      if (p.glow > 0) p.glow = Math.max(0, p.glow - 0.006);
      if (p.rest) continue;
      p.vy += 0.25; p.x += p.vx; p.y += p.vy; p.vx *= 0.99;
      if (p.y + p.h >= o.floor) {
        p.y = o.floor - p.h;
        if (p.vy > 1.4) { p.vy *= -0.35; p.vx *= 0.6; if (p.w > 6) sound.play('land', p.x, p.y, 0.5); } else { p.rest = true; p.x = Math.round(p.x); }
      }
    }
    if (b.flinch > 0) b.flinch--;
    const bob = Math.round(Math.sin(b.t / 22) * 2), hx = A.x;
    b.dir = hx < b.x ? -1 : 1;
    // the resting claw hangs from its shoulder; the striking one is set by the claw states
    const rest = () => { b.claw.x = b.x + b.dir * 38; b.claw.y = b.y + 40; };
    switch (b.state) {
      case 'sleep':   // folded up under the rail, the core dim; the hero walking past wakes it
        rest(); b.aimX = b.x; b.aimY = o.floor;
        if (A.x > o.wake && b.resume > 0) { b.state = 'wake'; b.t = T.WAKE - 30; sound.play('drone_alert', b.x, b.y); sound.music('boss'); }
        else if (A.x > o.wake) {
          b.state = 'wake'; b.t = 0; sound.play('boss_wake', b.x, b.y); sound.music('boss');
          if (!woken) say('등록 안 된 광원. 제거한다.', { sfx: 'speaker', hold: 2.2 });
          woken = true;
          if (cam && cam.addTrauma) cam.addTrauma(0.25);
        }
        break;
      case 'wake':    // it drops to its height, the lens comes on, then stage 1
        toward(b.x, HOME, 40, dt); rest(); lock();
        if (b.t >= (o.demo ? 20 : T.WAKE)) {
          b.stage = Math.max(1, b.resume || 0); reached = b.stage; b.state = 'move'; b.t = 0; b.cd = 30; b.hp = CORE_HP;
          if (b.stage === 3) { o.lights(false); sound.play('boss_cut', b.x, b.y); }
        }
        break;
      case 'shift': { // three hits: it shudders, the next stage begins (stage 3 cuts the lights)
        rest();
        if (b.t % 6 === 0) ps.burst(EM.violet, Math.round(b.x + (rnd() - 0.5) * 40), Math.round(b.y + (rnd() - 0.5) * 20), 3);
        toward(b.x, HOME, 30, dt);
        if (b.t >= T.SHIFT) {
          b.stage++; b.hp = CORE_HP; b.t = 0; b.cd = 40; b.fronts = [];
          if (b.stage >= 4) { b.state = 'break'; reached = 4; sound.stop('boss-rail'); sound.music(null, 2.5); sound.play('boss_cut', b.x, b.y); }
          else { reached = b.stage; b.state = 'move'; if (b.stage === 3) { o.lights(false); sound.play('boss_cut', b.x, b.y); } }
        }
        break;
      }
      case 'break':   // beaten: it shudders and spits sparks, the core bursts, it sheds its arms and plates, the neck snaps
        if (!b.wreck) {
          rest();
          if (b.t % 5 === 0) { const em = b.t % 10 ? EM.sparks : EM.violet; ps.burst(em, Math.round(b.x + (rnd() - 0.5) * BW * 2), Math.round(b.y + (rnd() - 0.5) * BH * 2), 4 + (b.t >> 4)); }
          if (b.t % 16 === 0) sound.play('boss_hit', b.x, b.y, 0.5 + b.t / 160);
          if (b.t % 20 === 0 && cam && cam.addTrauma) cam.addTrauma(0.12 + b.t / 400);
          if (b.t >= T.BREAK) {
            b.wreck = true; b.vy = -1;
            spark(b.x, b.y, 30, EM.violet, VIOLET_LIGHT); ps.burst(EM.sparks, Math.round(b.x), Math.round(b.y), 24);
            f.flash = 14;
            sound.play('boss_down', b.x, b.y); sound.play('boss_hit', b.x, b.y, 1.4);
            if (cam && cam.addTrauma) cam.addTrauma(0.7);
            o.lights(true);
            shed(false);
          }
        } else {          // the body drops from its snapped neck and hits the floor
          b.vy += 0.32; b.y += b.vy;
          if (b.y >= o.floor - BH) {
            b.y = o.floor - BH; b.state = 'down'; b.t = 0; f.open = true;
            sound.play('boss_slam', b.x, o.floor); ps.burst(EM.sparks, Math.round(b.x), o.floor - 2, 14);
            if (cam && cam.addTrauma) cam.addTrauma(0.55);
          }
        }
        break;
      case 'down':    // the wreck on the floor: now and then a spark from the snapped neck or the cracked core
        b.aimX = b.x; b.aimY = o.floor;
        if (b.t % 53 === 0) ps.burst(EM.sparks, Math.round(b.x + (b.t % 106 ? 0 : -4)), b.t % 106 ? o.rail.y + 16 : Math.round(b.y), 3);
        break;
      case 'move': {  // along the rail: stage 1 keeps its distance, 2 rides over the hero, 3 moves erratically
        rest();
        if (b.stage === 1) toward(hx + (hx < (o.rail.x0 + o.rail.x1) / 2 ? 1 : -1) * 90, HOME + bob, V.RAIL, dt);
        else if (b.stage === 2) toward(hx, HOME + bob, V.RAIL * 1.1, dt);
        else { if (b.t % 70 === 1) b.goal = o.rail.x0 + rnd() * (o.rail.x1 - o.rail.x0); toward(b.goal, HOME + bob, V.RAIL * 1.3, dt); }
        if (b.stage !== 3) lock(); else { b.aimX = b.x + b.dir * 10; b.aimY = o.floor; }
        if (b.cd > 0) b.cd--;
        else if (b.stage === 2) { b.state = 'raise'; b.t = 0; sound.play('drone_alert', b.x, b.y); }
        else { b.state = 'aim'; b.t = 0; b.aimT = b.stage === 3 ? 34 + Math.floor(rnd() * 46) : T.AIM; b.holdT = b.stage === 3 ? 8 + Math.floor(rnd() * 18) : T.HOLD; sound.play('laser_charge', b.x, b.y); }
        break;
      }
      case 'aim':     // the beam solid on the hero; for the last HOLD ticks it holds still
        rest();
        if (b.t === b.aimT - b.holdT) sound.play('laser_lock', b.x, b.y);
        if (b.t < b.aimT - b.holdT) lock();
        if (b.t >= b.aimT) {
          fire(b.stage === 3 ? V.BOLT3 : V.BOLT);
          if (b.stage === 1) { b.state = 'burst'; b.t = 0; b.shots = 1; } else { b.state = 'move'; b.t = 0; b.cd = T.COOL + Math.floor(rnd() * 30); }
        }
        break;
      case 'burst':   // stage 1: two more on the same beat, each re-aimed just before it goes
        rest();
        if (b.t < T.BEAT - 10) lock();
        if (b.t === T.BEAT - 10) sound.play('laser_lock', b.x, b.y);
        if (b.t >= T.BEAT) { fire(V.BOLT); b.shots++; b.t = 0; if (b.shots >= 3) { b.state = 'move'; b.cd = T.COOL + 30; } }
        break;
      case 'raise': { // stage 2: the claw lifts over the hero and shakes; where the hero is at the end is where it lands
        toward(hx, HOME + bob, V.RAIL * 0.8, dt);
        b.claw.tx = A.x; b.claw.x = A.x; b.land = groundAt(A.x); b.claw.y = b.y + 6 - Math.min(10, b.t >> 2) + ((b.t >> 1) & 1);
        b.aimX = A.x; b.aimY = o.floor;
        if (b.t >= T.RAISE) { b.state = 'drop'; b.t = 0; }
        break;
      }
      case 'drop': {  // it comes down
        const y0 = b.y - 4, k = Math.min(1, b.t / T.DROP);
        const land = b.land || o.floor, wet = land >= o.floor - 2;
        b.claw.y = Math.round(y0 + (land - 4 - y0) * k * k);
        if (b.t >= T.DROP) {
          sound.play('boss_slam', b.claw.x, land);
          if (cam && cam.addTrauma) cam.addTrauma(0.45);
          spark(b.claw.x, land - 2, 10, EM.sparks, CYAN_LIGHT);
          // under it: standing on whatever it hit (the floor, or up on the plinth: no safe spot)
          const under = Math.abs(A.x - b.claw.x) < 13 && A.y > land - 10 && A.y < land + 4;
          if (under && act.guard && act.out === 0) {
            const parry = act.guardT <= G.PARRY;
            blocked(parry); act.glint = 10; f.reflects += parry ? 1 : 0;
            sound.play(parry ? 'reflect' : 'block', A.x, A.y);
            spark(A.x, A.y - 16, 8, EM.greens, GREEN_LIGHT);
            if (parry) { b.state = 'sag'; b.t = 0; } else { b.state = 'stuck'; b.t = 0; }
          } else {
            if (under) hurt(A.x < b.claw.x ? -1 : 1);
            if (wet) { b.fronts.push({ x0: b.claw.x, d: 6, t: 0 }); sound.play('boss_zap', b.claw.x, o.floor); }   // the current runs out both ways along the wet floor
            b.state = 'stuck'; b.t = 0;
          }
        }
        break;
      }
      case 'stuck':   // missed: the claw is stuck in the floor and the body sags after it (jump the current, then punch)
        toward(b.claw.x - b.dir * 26, b.t < T.STUCK - 30 && b.t > 20 ? Math.min(LOW, (b.land || o.floor) - BH - 8) : b.t <= 20 ? b.y : HOME, b.t < T.STUCK - 30 ? 110 : 60, dt);
        b.dir = A.x < b.x ? -1 : 1;
        if (b.t >= T.STUCK) { b.state = 'move'; b.t = 0; b.cd = T.COOL; }
        break;
      case 'sag': {   // guarded at the right moment: the claw is wedged and the body sags to the floor: punch the core
        toward(b.claw.x - b.dir * 26, b.t < T.SAG - 30 ? Math.min(LOW, (b.land || o.floor) - BH - 8) : HOME, b.t < T.SAG - 30 ? 120 : 60, dt);
        b.dir = A.x < b.x ? -1 : 1;
        if (b.t >= T.SAG) { b.state = 'move'; b.t = 0; b.cd = T.COOL; }
        break;
      }
    }
    // the punch on the core: the fist's box in its out ticks, once per punch, only while it sags low
    const p = ATTACK - act.attack;
    if (act.attack > 0 && p >= 3 && p < 9 && !b.struck && b.stage === 2 && (b.state === 'sag' || b.state === 'stuck') && b.y > HOME + 20) {
      const fx = A.x + A.facing * 12, fy = A.y - 15;
      if (Math.abs(fx - b.x) < BW && Math.abs(fy - b.y) < BH + 6) { b.struck = true; coreHit(A.facing); }
    }
  };

  /** the bolts in flight */
  const bolts = (/** @type {number} */ dt) => {
    f.bolts = f.bolts.filter((q) => {
      q.t++;
      if (q.back) { const e = Math.hypot(b.x - q.x, b.y - q.y) || 1; q.vx = ((b.x - q.x) / e) * V.BACK; q.vy = ((b.y - q.y) / e) * V.BACK; }   // it finds the core
      q.x += q.vx * dt; q.y += q.vy * dt;
      const tx = q.x >> 3, ty = q.y >> 3;
      if (q.t > 200 || (tx >= 0 && ty >= 0 && tx < grid.w && ty < grid.h && grid.kinds[ty * grid.w + tx] === 1)) { ps.burst(q.back ? EM.greens : EM.sparks, Math.round(q.x), Math.round(q.y), 4); return false; }
      if (q.back) {
        if (Math.abs(q.x - b.x) < CORE + 6 && Math.abs(q.y - b.y) < CORE + 6) { coreHit(q.vx > 0 ? 1 : -1); return false; }
        return true;
      }
      const [gx, gy] = tubeAt(), from = q.vx > 0 ? -1 : 1;
      if (guards(from) && Math.abs(q.x - gx) < 7 && Math.abs(q.y - gy) < 12) {
        if (act.guardT > G.PARRY) {   // held too long: only blocked
          ctl.vx = -from * 60; act.glint = 3; f.freeze = 2;
          ps.burst(EM.sparks, Math.round(gx), Math.round(gy), 5);
          sound.play('block', gx, gy);
          blocked(false);
          return false;
        }
        blocked(true);
        q.back = true; q.t = 0; act.glint = 10; f.freeze = 4; f.reflects++;
        sound.play('reflect', gx, gy);
        ctl.vx = -from * 40;
        spark(gx, gy, 8, EM.greens, GREEN_LIGHT);
        return true;
      }
      if (Math.abs(q.x - A.x) < 5 && q.y > A.y - 22 && q.y < A.y) { hurt(q.vx > 0 ? 1 : -1); return false; }
      return true;
    });
  };

  /** the current running out along the wet floor from a slam: jump it */
  const currents = (/** @type {number} */ dt) => {
    b.fronts = b.fronts.filter((c) => {
      c.t++; c.d += V.CURRENT * dt;
      if (c.t % 12 === 0) sound.play('boss_zap', c.x0, o.floor, 0.5);
      for (const s of [-1, 1]) if (A.grounded && A.y >= o.floor - 1 && Math.abs(A.x - (c.x0 + s * c.d)) < 5) hurt(s);   // only feet on the wet floor: a jump, the plinth, anything stood on is safe
      return c.t < 90;
    });
  };

  /** the machine, scene px @param {any} B */
  const drawBoss = (B) => {
    const breaking = b.state === 'break' && !b.wreck;
    const dark = b.stage === 0 || (b.stage >= 4 && !breaking), shake = breaking ? ((b.t >> 1) & 1 ? 1 : -1) * (b.t > 50 ? 2 : 1) : b.state === 'shift' ? ((b.t >> 1) & 1 ? 1 : -1) : b.flinch > 0 ? ((b.flinch >> 1) & 1 ? 1 : -1) : 0;
    const x = Math.round(b.x) + shake, y = Math.round(b.y), ry = o.rail.y;
    B.style(S_BODY);
    // the rail under the ceiling, its hangers
    B.rect(o.rail.x0 - 40, ry, o.rail.x1 - o.rail.x0 + 80, 3, SHELL[2]); B.rect(o.rail.x0 - 40, ry + 3, o.rail.x1 - o.rail.x0 + 80, 1, SHELL[0]);
    for (let hxp = o.rail.x0 - 30; hxp < o.rail.x1 + 40; hxp += 56) B.rect(hxp, o.ceil, 2, ry - o.ceil, SHELL[1]);
    // the trolley on the rail, its wheels, and the neck down to the body
    B.rect(x - 14, ry - 4, 28, 4, SHELL[1]); B.rect(x - 14, ry - 5, 28, 1, SHELL[3]);
    for (const wx of [-10, 6]) B.rect(x + wx, ry - 1, 4, 3, LEGS[1]);
    if (b.wreck) { drawWreck(B, x, y, ry); return; }
    B.rect(x - 4, ry + 4, 8, Math.max(0, y - BH - ry - 4), SHELL[1]); B.rect(x - 4, ry + 4, 2, Math.max(0, y - BH - ry - 4), SHELL[2]);
    for (let ny = ry + 10; ny < y - BH - 2; ny += 9) B.rect(x - 5, ny, 10, 2, SHELL[0]);   // the neck's sleeves
    // the body: a heavy box with chamfered corners, lit on top, hazard stripes along its foot, vents
    const x0 = x - BW, y0 = y - BH, w = BW * 2, h = BH * 2;
    B.rect(x0 + 3, y0, w - 6, h, SHELL[2]); B.rect(x0, y0 + 3, w, h - 6, SHELL[2]);
    B.rect(x0 + 3, y0, w - 6, 2, SHELL[3]); B.rect(x0, y0 + h - 4, w, 1, SHELL[0]);
    B.rect(x0 + 1, y0 + 3, 1, h - 6, SHELL[3]); B.rect(x0 + w - 2, y0 + 3, 1, h - 6, SHELL[0]);
    for (let k = 0; k < w - 6; k += 6) B.rect(x0 + 3 + k, y0 + h - 3, 3, 3, AMBER[1]);
    for (let k = 0; k < 3; k++) { B.rect(x0 + 5, y0 + 6 + k * 3, 9, 1, SHELL[0]); B.rect(x0 + w - 14, y0 + 6 + k * 3, 9, 1, SHELL[0]); }
    B.rect(x - CORE - 2, y - CORE - 2, CORE * 2 + 4, CORE * 2 + 4, SHELL[0]);   // the core's socket
    // the arms: shoulder, elbow, claw (three prongs); the resting one hangs, the striking one reaches
    for (const side of [-1, 1]) {
      const sx = x + side * (BW - 3), sy = y - 4;
      const striking = side === b.dir && (b.state === 'raise' || b.state === 'drop' || b.state === 'stuck' || b.state === 'sag');
      const cx = striking ? Math.round(b.claw.x) : b.stage >= 4 ? x + side * (BW - 2) : x + side * (BW + 6), cy = striking ? Math.round(b.claw.y) : b.stage >= 4 ? y + 52 : y + 38;
      const ex = Math.round((sx + cx) / 2) + side * 8, ey = Math.round((sy + cy) / 2) - (striking ? 6 : 0);
      limb(B, sx, sy, ex, ey); limb(B, ex, ey, cx, cy);
      B.rect(ex - 2, ey - 2, 5, 5, SHELL[3]);
      B.rect(cx - 7, cy - 3, 15, 4, SHELL[2]); B.rect(cx - 7, cy - 3, 15, 1, SHELL[3]);
      for (const px of [-7, -1, 5]) { B.rect(cx + px, cy + 1, 3, 6, LEGS[2]); B.rect(cx + px + (px < 0 ? 0 : 1), cy + 7, 2, 2, LEGS[1]); }
    }
    // the glowing parts: the core, the lens and its beam
    B.style(S_GLOW);
    S_GLOW.emis = dark ? 20 : b.stage === 3 ? 60 : b.flinch > 0 ? 130 : 105;
    const coreC = dark ? VIOLET[0] : (b.flinch > 0 && b.flinch & 2) || (breaking && (b.t & 4)) ? 0xffffff : VIOLET[2];
    B.rect(x - CORE, y - CORE + 2, CORE * 2, CORE * 2 - 4, coreC); B.rect(x - CORE + 2, y - CORE, CORE * 2 - 4, CORE * 2, coreC);
    if (!dark) B.rect(x - 2, y - 2, 3, 3, VIOLET[3]);
    for (let k = 0; k < b.hp && !dark; k++) B.rect(x - 6 + k * 5, y - BH + 3, 3, 2, VIOLET[3]);   // its charge, three pips
    if (b.stage === 0) return;
    const [lx, ly] = lensAt(), aiming = b.state === 'aim' || b.state === 'burst';
    S_GLOW.emis = dark ? 0 : 118; B.style(S_GLOW);
    B.rect(lx - 2, ly - 1, 5, 2, dark ? 0x1a1a22 : PINK[3]);
    if (dark) return;
    // the beam: dotted while it moves, solid while it aims, blinking faster in its still part
    const still = b.state === 'aim' ? b.t >= b.aimT - b.holdT : b.state === 'burst' && b.t >= T.BEAT - 10;
    const blinkOn = !aiming || ((b.t >> (still ? 1 : 2)) & 1) === 0;
    if (!blinkOn) return;
    const ex2 = b.aimX - lx, ey2 = b.aimY - ly, n = Math.max(1, Math.round(Math.hypot(ex2, ey2)));
    S_GLOW.emis = aiming ? 92 : 48; B.style(S_GLOW);
    const step = aiming ? 1 : 3;
    for (let i = 3; i < n; i += step) B.rect(Math.round(lx + (ex2 * i) / n), Math.round(ly + (ey2 * i) / n), 1, 1, aiming ? PINK[2] : PINK[1]);
  };
  /** the broken machine: a snapped neck stub with its cables on the trolley; the body cracked in two on the floor,
   *  its core socket empty; the shed pieces round it @param {any} B @param {number} x @param {number} y @param {number} ry */
  const drawWreck = (B, x, y, ry) => {
    const stub = 12, fell = b.state === 'down' || y > ry + 60;
    B.rect(x - 4, ry + 4, 8, stub, SHELL[1]); B.rect(x - 4, ry + 4, 2, stub, SHELL[2]);
    B.rect(x - 5, ry + 4 + stub, 3, 1, SHELL[0]); B.rect(x + 1, ry + 3 + stub, 4, 1, SHELL[0]);   // the jagged break
    for (const [cx, n] of [[-2, 9], [2, 6]]) for (let i = 0; i < n; i++) B.rect(x + cx + (i > 4 ? (cx < 0 ? -1 : 1) : 0), ry + 5 + stub + i, 1, 1, LEGS[1]);   // cables hanging out
    // the body in two halves (once it has landed, the left one tipped up on a piece), a gap between them
    const x0 = x - BW, w = BW, h = BH * 2;
    for (const [hx, dy, side] of [[x0, fell ? -3 : 0, -1], [x0 + w + 1, 0, 1]]) {
      const y0 = y - BH + dy;
      B.rect(hx + (side < 0 ? 3 : 0), y0, w - 3, h, SHELL[2]); B.rect(hx, y0 + 3, w, h - 6, SHELL[2]);
      B.rect(hx + (side < 0 ? 3 : 0), y0, w - 3, 2, SHELL[3]); B.rect(hx, y0 + h - 4, w, 1, SHELL[0]);
      for (let k = 0; k < w - 6; k += 6) if ((k / 6 + (side > 0 ? 1 : 0)) % 3) B.rect(hx + 3 + k, y0 + h - 3, 3, 3, AMBER[1]);
      for (let k = 0; k < 3; k++) B.rect(hx + (side < 0 ? 5 : w - 14), y0 + 6 + k * 3, 9, 1, SHELL[0]);
      // its half of the empty core socket, jagged
      const sx = side < 0 ? hx + w - CORE - 2 : hx;
      B.rect(sx, y0 + BH - CORE - 2, CORE + 2, CORE * 2 + 4, SHELL[0]);
      for (let k = 0; k < CORE * 2 + 4; k += 3) B.rect(side < 0 ? hx + w - 1 : hx, y0 + BH - CORE - 2 + k, 1, 2, SHELL[1]);
      B.rect(sx + (side < 0 ? 2 : 3), y0 + BH - 1 + side, 2, 2, VIOLET[0]);   // a dead shard left in the socket
    }
    for (const p of b.junk) {
      if (p.shard && p.glow > 0) continue;
      const px = Math.round(p.x), py = Math.round(p.y);
      B.rect(px, py, p.w, p.h, p.shard ? VIOLET[0] : p.c); if (p.w > 4 && p.top) B.rect(px, py, p.w, 1, p.top);
    }
    for (const p of b.junk) if (p.shard && p.glow > 0) { S_GLOW.emis = Math.round(30 + p.glow * 90); B.style(S_GLOW); B.rect(Math.round(p.x), Math.round(p.y), p.w, p.h, p.glow > 0.3 ? VIOLET[3] : VIOLET[2]); }
    B.style(S_BODY);
  };
  /** an arm segment, 4 px thick @param {any} B */
  const limb = (B, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i += 1) { const px = Math.round(x0 + ((x1 - x0) * i) / n), py = Math.round(y0 + ((y1 - y0) * i) / n); B.rect(px - 2, py - 1, 4, 3, SHELL[1]); B.rect(px - 2, py - 1, 4, 1, SHELL[2]); }
  };
  /** bolts as combat.js draws them @param {any} B */
  const drawBolts = (B) => {
    S_GLOW.emis = 125; B.style(S_GLOW);
    for (const q of f.bolts) {
      const v = Math.hypot(q.vx, q.vy) || 1, ux = q.vx / v, uy = q.vy / v, C = q.back ? TUBE : PINK;
      for (let i = 0; i < 10; i++) { const x = Math.round(q.x - ux * i), y = Math.round(q.y - uy * i), w = i < 3 ? 3 : 2; B.rect(x - 1, y - 1, w, w, i === 0 ? 0xffffff : i < 4 ? C[C.length - 1] : C[C.length - 2]); }
    }
  };
  /** the current: a crackling zigzag at each front @param {any} B */
  const drawCurrents = (B) => {
    S_GLOW.emis = 120; B.style(S_GLOW);
    for (const c of b.fronts) for (const s of [-1, 1]) {
      const fx = Math.round(c.x0 + s * c.d);
      for (let i = 0; i < 10; i++) { const zx = fx - s * i, zy = o.floor - 1 - ((i + c.t) % 3 === 0 ? 3 : (i + c.t) % 3 === 1 ? 1 : 2); B.rect(zx, zy, 1, 1, i < 3 ? 0xffffff : CYAN[2]); }
      B.rect(fx - s * 2, o.floor - 1, 3, 1, CYAN[3]);
    }
  };

  f.reset();
  return f;
}

/** forget the boss's progress (a new run from the title) */
export function resetBossRun() { reached = 0; woken = false; }
/** how far the machine was beaten (a save) @returns {number} */
export function bossRun() { return reached; }
/** back to a saved run: the machine has woken (no first line again) and waits at that stage @param {number} n */
export function setBossRun(n) { reached = Math.max(0, Math.min(4, n | 0)); woken = reached > 0; }
