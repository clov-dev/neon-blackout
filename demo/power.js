// @ts-check
// NEON BLACKOUT — place 6: the power room (docs/기획서.md §5). The end of the road; later the boss's room.
//
// Through the steel door at the end of the underground passage: the room that fed the street. Switchgear cabinets
// stand along the walls, their gauges dead, one door hanging open on a nest of cable. Cables everywhere: in trays
// under the ceiling, sagging from them to the cabinets, running across the floor. In the middle, on a concrete plinth
// the hero can stand on, a transformer with its cooling fins and three insulators; a violet lamp in a cage hangs over
// it. At the far wall, under a small amber lamp that will not stop flickering, the socket the owner set aside, a paper
// tag tied to it, set low: at the robot's height. Under the ceiling, on a rail, the room's manager (boss.js): the
// first boss. Beat it, then hold ↓ at the socket: the tube goes in, that light alone stops flickering, the end.
//
// Same city, same materials (concrete, dead glass, a wet floor that mirrors, the four sign colours); what is this
// place's own: its silhouette (a high room full of cabinets round one big machine), its lead colour (violet) and ONE
// effect: short electric sparks, now from the open cabinet, now from a torn cable, each with its flash of light.
import wplan from './power.plan.json' with { type: 'json' };
import {
  STEP, setFrame, withUrlEnv, bakeScene, blockoutScene, planGrid, Z, rampFrom, buildPalette, registerPalette,
  hexToLinear, hash2, shapeFn, shapeRect, formFlat, formPlane, formRelief, formRound, patternOf, paintSurface,
  createTilemap, createMoverWorld, createPlatformer, createPilot, createVirtualInput, createCamera, createWind, createLife,
  createLamp, createCollider, createParticles, defineEmitters, mixRamps, createReflection, OCC_CAST,
} from './engine/pixelcore.js';
import { ART_RAMPS, CONC, GLASS, METAL, NEON, GRADE, WARM } from './art.js';
import { SCENE_RAMPS, RUST, PLY, FORE, BAG, line, sag, stroke, stains } from './scene-art.js';
import { sound } from './sound.js';
import { drawUi as drawSubtitle, createNote } from './speech.js';
import { createDash } from './dash.js';
import { createBoss, resetBossRun } from './boss.js';
import { clearSave } from './save.js';
import { createChalk } from './hints.js';
import { createRobotHero, HERO_RAMPS, CLOAK, SHELL, LEGS, TUBE } from './hero.js';

const plan = /** @type {any} */ (wplan);
const [W, H] = plan.size, S = setFrame(W, H), px = S.px;
const B = blockoutScene(plan, { view: [W, H], figures: false });
const GRID = planGrid(plan, [W, H], { slopes: true });
const floorShape = plan.shapes.find((/** @type {any} */ s) => s.id === 'floor');
const GROUND = (floorShape && plan.palette.ramps[floorShape.material.ramp]) || CONC;
const GBODY = Math.min(GROUND.length - 2, Math.max(1, floorShape?.material.body ?? 2));
/** scene px from a share of the scene's width */
const X = (/** @type {number} */ f) => Math.round(f * GRID.pxW);

// where the grid put things (scene px): the ceiling's underside, the floor, the plinth, the end wall
const solid = (/** @type {number} */ tx, /** @type {number} */ ty) => GRID.kinds[ty * GRID.w + tx] === 1;
let c0 = 0; while (c0 < GRID.h && solid(2, c0)) c0++;
const CEIL = c0 * 8;
let f0 = c0; while (f0 < GRID.h && !solid(2, f0)) f0++;
const FLOOR = f0 * 8;
const mid = GRID.w >> 1;
let p0 = c0; while (p0 < GRID.h && !solid(mid, p0)) p0++;
let pl = mid; while (pl > 0 && solid(pl - 1, p0)) pl--;
let pr = mid; while (pr < GRID.w && solid(pr, p0)) pr++;
const PLINTH = { x0: pl * 8, x1: pr * 8, top: p0 * 8 };
let e0 = GRID.w - 1; while (e0 > 0 && solid(e0 - 1, f0 - 2)) e0--;
const ENDWALL = e0 * 8;
/** the transformer on the plinth, the cabinets along the wall (left edge, share; one stands open), the socket */
const TRANS = { x: (PLINTH.x0 + PLINTH.x1) >> 1, w: px(84), h: px(62) };
const CABS = [0.07, 0.12, 0.17, 0.62, 0.67, 0.72, 0.77], OPEN_CAB = 2 + 3;
const SOCKET = { x: X(0.93), y: FLOOR - 22 };   // at the robot's height: the owner set it for the robot
/** where the sparks fly: the open cabinet's cable nest, the torn cable's end */
const CAB_W = px(34), CAB_H = px(96);

// ---- the palette ----------------------------------------------------------------------------------------------------
const LIGHT_COLORS = plan.light.lamps.map((/** @type {any} */ l) => hexToLinear(l.color));
const SPARK_LIGHT = hexToLinear(NEON.cyan[NEON.cyan.length - 1]);
const S_PLUG = { z: Z.HERO + 0.01, occ: 0, emis: 120, emisGI: 0, outline: null, shade: 'flat' };
const LIT = mixRamps([CONC, METAL, GLASS], [...LIGHT_COLORS, SPARK_LIGHT, hexToLinear(TUBE[1])], { fill: 0.1 });
const LIT_HERO = mixRamps([CLOAK, SHELL, LEGS, RUST], [...LIGHT_COLORS, hexToLinear(TUBE[1])], { fill: 0.1 });
const PAPER = rampFrom([0x3a3442, 0x5a5262, 0x807688, 0xa89cae], 4);
const HOT = [0xffffff, NEON.cyan[NEON.cyan.length - 1], NEON.violet[NEON.violet.length - 1]];
registerPalette('power', buildPalette({ colors: B.colors, ramps: [...HERO_RAMPS, ...ART_RAMPS, ...SCENE_RAMPS, ...LIT, ...LIT_HERO, PAPER] }));
const ENV = withUrlEnv(B.stack.apply({ ...B.env, grade: { ...B.env.grade, ...GRADE }, palette: 'power', areas: [], bloom: { halo: 0 }, lights: { dither: 0.02, wobble: 0.12 } }));
/** the boss's third stage: the room's power cut. The same light, graded down: what still reads is what glows (the
 *  hero's tube, the boss's aim, the bolts). It shares ENV's spill list, so the lamps' spill follows either. */
const DARK_ENV = { ...ENV, grade: { ...ENV.grade, exposure: 0.5, saturation: 0.8 } };

// ---- the art --------------------------------------------------------------------------------------------------------
/** @param {any} ctx @param {string} plane @returns {[any, number]} the layer's px and its z */
function layerOf(ctx, plane) {
  const layer = B.layerOf[plane];
  return [ctx.layers[layer], ctx.defs[layer].z];
}
/** a thick cable: a sag drawn twice, a px apart @param {number[][]} pts */
function cable(pts, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ s) {
  sag(pts, x0, y0, x1, y1, s); sag(pts, x0, y0 + 1, x1, y1 + 1, s);
}

/** The floor, the ceiling slab, the plinth (the solids), the cables across the floor, a puddle. */
const ground = {
  name: 'ground', paint(/** @type {any} */ ctx) {
    const P = ctx.layers.surface, s = ctx.surface, seed = ctx.seed;
    const body = shapeFn(0, 0, s.w, s.h, (x, y) => (y >= FLOOR && s.solid[y * s.w + x] ? 1 : 0));
    const crust = shapeFn(0, 0, s.w, s.h, (x, y) => (y >= FLOOR && s.solid[y * s.w + x] && s.up[y * s.w + x] <= 2 ? 1 : 0));
    paintSurface(P, body, formRelief({ surface: s, round: px(8), bumps: [[0.015 / S.k, S.len(9)]], seed }),
      { ramp: GROUND, body: GBODY, pattern: patternOf('courses', { cell: [px(46), px(7)], seed: seed + 1 }), vary: 0.15, wear: 0.35, occ: 255, seed: seed + 1, light: { reflect: 0.45, receive: 0.8, gloss: 0.7 } }, { z: Z.SURFACE });
    paintSurface(P, crust, formPlane({ pitch: 60 }), { ramp: GROUND, body: Math.min(GROUND.length - 1, GBODY + 2), occ: 255, light: { reflect: 0.5, receive: 0.8, gloss: 0.8 } }, { z: Z.SURFACE, ztest: false });
    const x0 = X(0.22), x1 = X(0.36), sd = seed + 9;
    const pool = shapeFn(x0, FLOOR, x1 - x0, px(5), (x, y) => (y - FLOOR < (x - x0 < 5 || x1 - x < 5 ? 1 : 2 + Math.round(hash2(x >> 2, 7, sd) * 2)) ? 1 : 0));
    paintSurface(P, pool, formPlane({ pitch: 80 }), { ramp: GLASS, body: 1, occ: 255, light: { reflect: 0.9, receive: 0.6, gloss: 1 } }, { z: Z.SURFACE - 0.001, ztest: false });
    // the ceiling: a slab face in panels that takes the light, a lip
    const top = shapeRect(0, 0, s.w, CEIL);
    paintSurface(P, top, formRelief({ shape: top, round: 3 }), { ramp: CONC, body: 1, pattern: patternOf('panels', { cell: [px(80), px(14)], seed: seed + 5 }), vary: 0.2, wear: { amount: 0.12 }, occ: 0, seed: seed + 5 }, { z: Z.SURFACE - 0.002, ztest: false });
    paintSurface(P, shapeRect(0, CEIL - 3, s.w, 3), formPlane({ pitch: -40 }), { ramp: CONC, body: 3, occ: 0 }, { z: Z.SURFACE - 0.004, ztest: false });
    // the plinth the transformer stands on: poured concrete, its top edge worn bright, a drain at its foot
    const pb = shapeRect(PLINTH.x0, PLINTH.top, PLINTH.x1 - PLINTH.x0, FLOOR - PLINTH.top);
    paintSurface(P, pb, formRelief({ shape: pb, round: 2 }), { ramp: CONC, body: 3, pattern: patternOf('panels', { cell: [px(40), FLOOR - PLINTH.top], seed: seed + 6 }), vary: 0.15, wear: { amount: 0.2 }, occ: 255, seed: seed + 6 }, { z: Z.SURFACE - 0.002, ztest: false });
    paintSurface(P, shapeRect(PLINTH.x0, PLINTH.top, PLINTH.x1 - PLINTH.x0, 2), formPlane({ pitch: 60 }), { ramp: CONC, body: 4, occ: 255, light: { gloss: 0.5 } }, { z: Z.SURFACE - 0.004, ztest: false });
    paintSurface(P, shapeFn(PLINTH.x0, FLOOR - px(10), PLINTH.x1 - PLINTH.x0, px(10), (x, y) => (((x + y) >> 2) % 2 ? 1 : 0)), formFlat(), { ramp: NEON.amber, body: 0, occ: 255 }, { z: Z.SURFACE - 0.004, ztest: false });
    // cables across the floor: low humps along the top edge, from the cabinets to the plinth
    /** @type {number[][]} */ const run = [];
    for (const [a, b, k] of [[0.2, 0.42, 0], [0.58, 0.66, 1], [0.58, 0.74, 2]]) { const xa = X(a), xb = X(b); for (let x = xa; x < xb; x++) { const y = FLOOR - 2 - Math.round(Math.abs(Math.sin((x - xa) / px(14) + k)) * 1.5); run.push([x, y], [x, y + 1]); } }
    stroke(P, run, BAG, 1, Z.SURFACE - 0.006);
  },
};

/** The walls: concrete courses, conduits down from the ceiling, a hazard band, stains; the open door at the left end. */
const wallStage = {
  name: 'pw:wall', paint(/** @type {any} */ ctx) {
    const [pb, zp] = layerOf(ctx, 'play'), z = zp + 0.04, sd = B.seed + 11, w = pb.w;
    const all = shapeRect(0, CEIL, w, FLOOR - CEIL);
    paintSurface(pb, all, formRelief({ shape: all, round: 0 }), { ramp: CONC, body: 1, pattern: patternOf('courses', { cell: [px(24), px(10)], seed: sd }), vary: 0.2, wear: { amount: 0.1 }, occ: 0, seed: sd }, { z, ztest: false });
    paintSurface(pb, shapeRect(0, FLOOR - px(16), w, px(16)), formFlat(), { ramp: CONC, body: 0, pattern: patternOf('panels', { cell: [px(60), px(16)], seed: sd + 1 }), occ: 0, seed: sd + 1 }, { z: z - 0.002, ztest: false });
    stains(pb, 0, w, CEIL, px(34), sd + 2, z - 0.004);
    // conduits from the ceiling down the wall into the cabinets' tops
    /** @type {number[][]} */ const cond = [];
    for (const f of [0.095, 0.145, 0.645, 0.695, 0.745]) { const x = X(f) + (CAB_W >> 1); line(cond, x, CEIL, x, FLOOR - CAB_H); line(cond, x + 1, CEIL, x + 1, FLOOR - CAB_H); }
    stroke(pb, cond, METAL, 2, z - 0.006);
    // a warning plate high on the wall: amber and black stripes, a dead lamp beside it
    const hx = X(0.33), hy = CEIL + px(26);
    paintSurface(pb, shapeFn(hx, hy, px(40), px(10), (x, y) => (((x + y) >> 2) % 2 ? 1 : 0)), formFlat(), { ramp: NEON.amber, body: 1, occ: 0 }, { z: z - 0.006, ztest: false });
    // the door from the passage, at the left end: a frame, the slab swung back against the wall, the violet tube over it
    const dw = px(32), dy = FLOOR - px(56);
    paintSurface(pb, shapeRect(0, dy, dw, FLOOR - dy), formFlat(), { ramp: CONC, body: 0, occ: 0 }, { z: z - 0.008, ztest: false });
    paintSurface(pb, shapeRect(dw, dy - 3, 4, FLOOR - dy + 3), formRelief({ shape: shapeRect(dw, dy - 3, 4, FLOOR - dy + 3), round: 1 }), { ramp: METAL, body: 2, occ: 0 }, { z: z - 0.01, ztest: false });
    paintSurface(pb, shapeRect(dw + 4, dy, px(10), FLOOR - dy), formPlane({ yaw: 60 }), { ramp: METAL, body: 2, pattern: patternOf('panels', { cell: [px(10), px(20)], seed: sd + 3 }), wear: { amount: 0.2 }, occ: 0, seed: sd + 3 }, { z: z - 0.012, ztest: false });
    paintSurface(pb, shapeRect(2, dy - px(9), dw, 2), formFlat(), { ramp: NEON.violet, body: 2, emis: 110, occ: 0 }, { z: z - 0.012, ztest: false });
  },
};

/** The switchgear: a row of cabinets each side, dials, breakers, vents; one stands open on a nest of cable. Cable trays and sagging cables overhead. */
const gearStage = {
  name: 'pw:gear', paint(/** @type {any} */ ctx) {
    const [pb, zp] = layerOf(ctx, 'play'), z = zp + 0.025, sd = B.seed + 21;
    for (const [i, f] of CABS.entries()) {
      const cx = X(f), cy = FLOOR - CAB_H - (i % 3 === 1 ? px(6) : 0), ch = FLOOR - cy, s = sd + i * 13;
      const cab = shapeRect(cx, cy, CAB_W - 2, ch);
      paintSurface(pb, cab, formRelief({ shape: cab, round: 2 }), { ramp: CONC, body: 3, pattern: patternOf('panels', { cell: [CAB_W - 2, px(32)], seed: s }), vary: 0.15, wear: { amount: 0.18 }, occ: OCC_CAST, seed: s, light: { gloss: 0.3 } }, { z, ztest: false });
      if (i === OPEN_CAB) {
        // open: the door swung out on its hinge, the inside a nest of cable, a breaker hanging loose
        paintSurface(pb, shapeRect(cx + 3, cy + px(8), CAB_W - 8, ch - px(16)), formFlat(), { ramp: BAG, body: 0, occ: 0 }, { z: z - 0.002, ztest: false });
        /** @type {number[][]} */ const nest = [];
        for (let k = 0; k < 9; k++) { const a = cy + px(10) + Math.round(hash2(k, 1, s) * (ch - px(30))), b = cy + px(10) + Math.round(hash2(k, 2, s) * (ch - px(30))); cable(nest, cx + 4, a, cx + CAB_W - 7, b, px(4) + Math.round(hash2(k, 3, s) * px(8))); }
        stroke(pb, nest, k2(i), 2, z - 0.004);
        paintSurface(pb, shapeRect(cx + CAB_W - 2, cy, px(9), ch - 2), formPlane({ yaw: -60 }), { ramp: CONC, body: 2, pattern: patternOf('panels', { cell: [px(9), px(32)], seed: s + 1 }), occ: 0, seed: s + 1 }, { z: z - 0.006, ztest: false });
        continue;
      }
      // a seam, a vent of slats, two dials, a breaker lever, a dead pilot lamp
      /** @type {number[][]} */ const marks = [];
      line(marks, cx + (CAB_W >> 1) - 1, cy + 3, cx + (CAB_W >> 1) - 1, FLOOR - 3);
      for (let y = FLOOR - px(26); y < FLOOR - px(8); y += 3) line(marks, cx + 4, y, cx + (CAB_W >> 1) - 4, y);
      const lever = cy + px(40) + (i % 2) * 3;
      line(marks, cx + (CAB_W >> 1) + 4, lever, cx + (CAB_W >> 1) + 4 + px(6), lever - (i % 2 ? -px(5) : px(5)));
      stroke(pb, marks, CONC, 1, z - 0.002);
      for (const dx of [px(6), px(18)]) paintSurface(pb, shapeRect(cx + dx, cy + px(12), px(8), px(8)), formRound({ of: 'sphere', box: [cx + dx, cy + px(12), px(8), px(8)], bands: 3 }), { ramp: GLASS, body: 2, occ: 0, light: { gloss: 0.8 } }, { z: z - 0.004, ztest: false });
      paintSurface(pb, shapeRect(cx + CAB_W - px(9), cy + 4, 3, 3), formFlat(), { ramp: GLASS, body: 1, occ: 0, light: { gloss: 0.8 } }, { z: z - 0.004, ztest: false });
    }
    // cable trays under the ceiling and the cables sagging out of them, down to the cabinets and across the room
    const ty = CEIL + px(6);
    paintSurface(pb, shapeRect(0, ty, pb.w, 3), formFlat(), { ramp: METAL, body: 1, occ: 0 }, { z: z + 0.004, ztest: false });
    paintSurface(pb, shapeRect(0, ty + px(14), pb.w, 2), formFlat(), { ramp: METAL, body: 1, occ: 0 }, { z: z + 0.004, ztest: false });
    /** @type {number[][]} */ const hang = [], rust = [];
    for (let x = px(30), k = 0; x + px(70) < pb.w; x += px(56) + Math.round(hash2(k, 4, sd) * px(40)), k++) cable(k % 3 ? hang : rust, x, ty + 3, x + px(50) + Math.round(hash2(k, 5, sd) * px(40)), ty + 3, px(10) + Math.round(hash2(k, 6, sd) * px(24)));
    for (const f of [0.1, 0.17, 0.66, 0.75]) cable(hang, X(f), ty + px(16), X(f) + CAB_W, FLOOR - CAB_H, px(12));
    // the torn cable: hanging free from the tray over the left half, its end bare
    const tc = X(0.34);
    line(hang, tc, ty + 3, tc + px(4), ty + px(40)); line(hang, tc + 1, ty + 3, tc + px(4) + 1, ty + px(40)); line(hang, tc + px(4), ty + px(40), tc + px(10), ty + px(58));
    stroke(pb, hang, BAG, 1, z + 0.002);
    stroke(pb, rust, RUST, 1, z + 0.002);
    paintSurface(pb, shapeRect(tc + px(10) - 1, ty + px(58), 3, 2), formFlat(), { ramp: WARM, body: 1, occ: 0 }, { z: z, ztest: false });
  },
};
/** the open cabinet's cable colour @param {number} i */
function k2(i) { return i % 2 ? RUST : BAG; }

/** The transformer on its plinth, the caged lamp over it; the socket at the far wall. */
const machineStage = {
  name: 'pw:machine', paint(/** @type {any} */ ctx) {
    const [pb, zp] = layerOf(ctx, 'play'), z = zp + 0.015, sd = B.seed + 31;
    const tx = TRANS.x - (TRANS.w >> 1), ty = PLINTH.top - TRANS.h, tw = TRANS.w, th = TRANS.h;
    // the tank and its cooling fins each side (thin plates every 3 px)
    const tank = shapeRect(tx + px(12), ty, tw - px(24), th);
    paintSurface(pb, tank, formRelief({ shape: tank, round: 3 }), { ramp: CONC, body: 3, pattern: patternOf('panels', { cell: [tw - px(24), px(20)], seed: sd }), vary: 0.15, wear: { amount: 0.2 }, occ: OCC_CAST, seed: sd, light: { gloss: 0.4 } }, { z, ztest: false });
    for (const side of [0, 1]) {
      const fx = side ? tx + tw - px(12) : tx;
      paintSurface(pb, shapeFn(fx, ty + px(8), px(12), th - px(12), (x) => ((x - fx) % 3 === 0 ? 0 : 1)), formRound({ of: 'cylinder', box: [fx, ty + px(8), px(12), th - px(12)], bands: 3 }), { ramp: CONC, body: 2, occ: OCC_CAST }, { z: z + 0.002, ztest: false });
    }
    paintSurface(pb, shapeRect(tx + px(10), ty - 3, tw - px(20), 3), formPlane({ pitch: 60 }), { ramp: CONC, body: 4, occ: 0 }, { z: z - 0.002, ztest: false });
    // three insulators on top, stacked discs, and the bus bars up to the tray
    /** @type {number[][]} */ const bus = [];
    for (let k = 0; k < 3; k++) {
      const ix = tx + px(24) + k * px(18);
      for (let d = 0; d < 4; d++) paintSurface(pb, shapeRect(ix - 3 + (d % 2), ty - 4 - d * 4, 7 - 2 * (d % 2), 3), formRound({ of: 'cylinderX', box: [ix - 3, ty - 4 - d * 4, 7, 3] }), { ramp: GLASS, body: 2, occ: 0, light: { gloss: 0.8 } }, { z: z - 0.004, ztest: false });
      line(bus, ix, ty - 19, ix, CEIL + px(22)); line(bus, ix + 1, ty - 19, ix + 1, CEIL + px(22));
    }
    stroke(pb, bus, METAL, 3, z + 0.004);
    // its plate: stripes and a dead pilot
    paintSurface(pb, shapeFn(tx + px(22), ty + px(14), px(30), px(8), (x, y) => (((x + y) >> 2) % 2 ? 1 : 0)), formFlat(), { ramp: NEON.amber, body: 1, occ: 0 }, { z: z - 0.004, ztest: false });
    stains(pb, tx + px(12), tx + tw - px(12), ty + px(3), px(20), sd + 2, z - 0.004, RUST, 1);
    // the caged lamp over it on its cord
    const s = plan.shapes.find((/** @type {any} */ q) => q.id === 'cage_lamp'), lx = X(s.shape.box[0]) + 3, ly = Math.round(s.shape.box[1] * pb.h);
    /** @type {number[][]} */ const cage = [];
    line(cage, lx, CEIL, lx, ly - 3);
    line(cage, lx - 4, ly - 2, lx + 4, ly - 2); line(cage, lx - 4, ly - 2, lx - 4, ly + 6); line(cage, lx + 4, ly - 2, lx + 4, ly + 6); line(cage, lx, ly - 2, lx, ly + 7); line(cage, lx - 4, ly + 6, lx + 4, ly + 6);
    stroke(pb, cage, METAL, 2, z - 0.01);
    paintSurface(pb, shapeRect(lx - 2, ly, 5, 5), formFlat(), { ramp: NEON.violet, body: 3, emis: 118, occ: 0 }, { z: z - 0.008, ztest: false });
    // the socket the owner set aside: a plate on the far wall, the socket's face, a tag on a string, tape round it
    const sx = SOCKET.x, sy = SOCKET.y;
    paintSurface(pb, shapeRect(sx - px(12), sy - px(14), px(24), px(30)), formRelief({ shape: shapeRect(sx - px(12), sy - px(14), px(24), px(30)), round: 2 }), { ramp: METAL, body: 3, occ: 0, light: { gloss: 0.5 } }, { z: z - 0.012, ztest: false });
    paintSurface(pb, shapeFn(sx - px(12) - 2, sy - px(14) - 2, px(24) + 4, px(30) + 4, (x, y) => (x < sx - px(12) || x >= sx + px(12) || y < sy - px(14) || y >= sy + px(16) ? 1 : 0)), formFlat(), { ramp: NEON.amber, body: 1, occ: 0 }, { z: z - 0.012, ztest: false });
    paintSurface(pb, shapeRect(sx - px(7), sy - px(7), px(14), px(14)), formRound({ of: 'sphere', box: [sx - px(7), sy - px(7), px(14), px(14)], bands: 3 }), { ramp: CONC, body: 4, occ: 0 }, { z: z - 0.014, ztest: false });
    for (const dx of [-px(3), px(2)]) paintSurface(pb, shapeRect(sx + dx, sy - 2, 2, px(5)), formFlat(), { ramp: BAG, body: 0, occ: 0 }, { z: z - 0.016, ztest: false });
    paintSurface(pb, shapeRect(sx - 1, sy + px(10), 3, 2), formFlat(), { ramp: GLASS, body: 2, occ: 0, light: { gloss: 0.8 } }, { z: z - 0.016, ztest: false });
    /** @type {number[][]} */ const str = [];
    sag(str, sx + px(8), sy - px(12), sx + px(16), sy + px(6), px(3));
    stroke(pb, str, PAPER, 1, z - 0.016);
    const tag = shapeFn(sx + px(13), sy + px(6), px(10), px(14), (x, y) => (Math.abs(x - (sx + px(18))) <= Math.min(px(5), y - (sy + px(6)) + 2) ? 1 : 0));
    paintSurface(pb, tag, formFlat(), { ramp: PAPER, body: 3, occ: 0 }, { z: z - 0.018, ztest: false });
    /** @type {number[][]} */ const pen = [];
    line(pen, sx + px(15), sy + px(12), sx + px(21), sy + px(12)); line(pen, sx + px(15), sy + px(15), sx + px(20), sy + px(15));
    stroke(pb, pen, PAPER, 0, z - 0.02);
    // the small amber lamp over it, in its cage, and the end wall
    const ax = X(plan.light.lamps[2].x), ay = Math.round(plan.light.lamps[2].y * pb.h) - px(10);
    paintSurface(pb, shapeRect(ax - px(5), ay, px(10), px(6)), formRelief({ shape: shapeRect(ax - px(5), ay, px(10), px(6)), round: 1 }), { ramp: METAL, body: 2, occ: 0 }, { z: z - 0.012, ztest: false });
    paintSurface(pb, shapeRect(ax - 2, ay + px(6), 5, 3), formFlat(), { ramp: NEON.amber, body: 2, emis: 104, occ: 0 }, { z: z - 0.014, ztest: false });
    paintSurface(pb, shapeRect(ENDWALL, CEIL, pb.w - ENDWALL, FLOOR - CEIL), formRelief({ shape: shapeRect(ENDWALL, CEIL, pb.w - ENDWALL, FLOOR - CEIL), round: 2 }), { ramp: CONC, body: 2, occ: OCC_CAST }, { z: zp - 0.02, ztest: false });
  },
};

/** One near cabinet on the fore plane: walk behind it and the hero is hidden. */
const foreStage = {
  name: 'pw:fore', paint(/** @type {any} */ ctx) {
    const [pb, z] = layerOf(ctx, 'fore'), s = plan.shapes.find((/** @type {any} */ q) => q.id === 'cab_fore'), sd = B.seed + 71;
    const x0 = Math.round(s.shape.box[0] * pb.w), w = Math.max(px(34), Math.round(s.shape.box[2] * pb.w)), top = Math.round(0.42 * pb.h);
    const cab = shapeRect(x0, top, w, pb.h - top);
    paintSurface(pb, cab, formRelief({ shape: cab, round: 3 }), { ramp: FORE, body: 1, pattern: patternOf('panels', { cell: [w, px(30)], seed: sd }), vary: 0.15, occ: OCC_CAST, seed: sd }, { z, ztest: false });
    /** @type {number[][]} */ const c = [];
    cable(c, x0 + (w >> 1), top, x0 + (w >> 1) + px(30), 0, px(10));
    cable(c, x0 + (w >> 1) - 3, top, x0 - px(40), 0, px(16));
    stroke(pb, c, FORE, 2, z - 0.002);
  },
};

// ---- the scene ------------------------------------------------------------------------------------------------------
const HERO = createRobotHero({ seed: B.seed });
const END = Math.ceil(HERO.H / 2);
const MAP = createTilemap(GRID, { inset: END });
const IDLE = createVirtualInput(['left', 'right', 'up', 'down', 'jump']);
const WALK = { RUN_MAX: 64 };
/** walk out by the door at the left end: back into the passage */
const EXIT_L = END + 10;
/** the spark sources: the open cabinet's nest, the torn cable's end */
const SPARKS = [
  { x: X(CABS[OPEN_CAB]) + (CAB_W >> 1), y: FLOOR - px(50) },
  { x: X(0.34) + px(10), y: CEIL + px(64) },
];

/** the first standing place at or after column x @param {number} x */
function standAt(x) {
  for (let e = (END >> 3) + 1, tx = Math.max(e, Math.min(GRID.w - 1 - e, x >> 3)); tx < GRID.w - e; tx++)
    for (let ty = 1; ty < GRID.h; ty++) if (solid(tx, ty) && !solid(tx, ty - 1) && ty * 8 >= FLOOR) return [tx * 8 + 4, ty * 8];
  return [x, FLOOR];
}

/**
 * The power room. `back`: the scene its door leads back to (the underground passage).
 * @param {string} back @returns {(app: any, data?: any) => any}
 */
export function powerScene(back) {
  return (/** @type {any} */ app) => {
    const baked = bakeScene({ grid: GRID, layers: B.stack.layers, stages: [ground, wallStage, gearStage, machineStage, foreStage], view: [W, H], size: B.size, seed: B.seed });
    const seed = app.seed, demo = !!app.param('demo', false), [sx, sy] = standAt(X(plan.start[0]));
    const cam = createCamera({ viewW: W, viewH: H, seed });
    /** @type {any} */ const sim = { leaving: false };
    sim.reset = () => {
      sim.world = createMoverWorld(MAP);
      sim.ctl = createPlatformer(sim.world, sx - 4, sy - 16, { feel: WALK, onEvent: (/** @type {string} */ t, /** @type {any} */ e) => app.events.emit(t, e) });
      sim.dash = createDash(sim.ctl);
      sim.pilot = createPilot(sim.ctl, [{ to: SOCKET.x - px(20) }]);
      HERO.reset(sim.ctl.anim.x, sim.ctl.anim.y, 1);
      sim.wind = createWind({ x: 0, gust: 0, seed });
      ENV.areas.length = 0;
      sim.ps = createParticles({ capacity: 256, seed });
      sim.col = createCollider({ tilemap: MAP });
      sim.life = createLife({ wind: sim.wind, particles: sim.ps, events: app.events, collider: sim.col, view: [W, H], seed, layers: B.stack });
      const lamps = [{ model: 'neon', gain: 0.3 }, { model: 'neon', gain: 0.25 }, { model: 'neon', gain: 0.35 }];
      sim.lamps = [];
      for (const [i, l] of B.lamps.entries()) sim.lamps[i] = sim.life.add(createLamp({ x: l.x, y: l.y, color: hexToLinear(plan.light.lamps[i].color), intensity: lamps[i].gain, soft: true, radius: l.radius, model: lamps[i].model, important: i === 0, name: `pw-lamp${i + 1}`, seed: seed + i }));
      sim.EM = defineEmitters(sim.ps, { sparks: { colors: HOT } });
      // the one effect: a short fit of sparks now and then (seeded): 2-4 bursts over a few ticks, a flash with each
      sim.tick = 0; sim.next = 90; sim.fit = 0; sim.src = 0; sim.flash = 0; sim.k = 0;
      const gTop = Math.round(plan.light.mirrors[0].line * GRID.pxH);
      sim.refl = sim.life.add(createReflection({ axis: 'y', line: gTop, x: 0, y: gTop, w: GRID.pxW, h: GRID.pxH - gTop, src: [Z.FRONT, Z.WALL], row: 2, jitter: 1, gap: 0.3, fade: 0.55, stretch: 1.5, seed }));
      cam.setScene({ pxW: GRID.pxW, pxH: GRID.pxH });
      cam.snap(sim.ctl.body);
      sim.leaving = false;
      // the boss on its rail between the transformer and the socket; the hero past the plinth wakes it
      sim.dark = false; sim.plugT = 0; sim.plugged = -1;
      sim.boss = createBoss({ grid: GRID, hero: HERO, ctl: sim.ctl, dash: sim.dash, ps: sim.ps, seed, walk: WALK.RUN_MAX, demo,
        rail: { x0: PLINTH.x1 + px(30), x1: SOCKET.x - px(50), y: CEIL + px(26) }, floor: FLOOR, ceil: CEIL, wake: PLINTH.x1 + px(12), lights: roomLights });
    };
    /** advance the sparks one tick */
    const sparks = () => {
      sim.tick++;
      if (sim.flash > 0) sim.flash--;
      if (sim.fit > 0) {
        sim.fit--;
        if (sim.fit % 3 === 0) { const s = SPARKS[sim.src]; sim.ps.burst(sim.EM.sparks, s.x, s.y, 5 + (sim.fit % 4)); sim.flash = 4; }
      } else if (--sim.next <= 0) {
        sim.k++;
        sim.src = hash2(sim.k, 1, seed) < 0.6 ? 0 : 1;
        sim.fit = 6 + Math.floor(hash2(sim.k, 2, seed) * 3) * 3;
        sim.next = 70 + Math.floor(hash2(sim.k, 3, seed) * 150);
      }
    };
    /** the owner's chalk by the socket: hold ↓ facing it (the guard) to plug the tube in. It shows once the way is open */
    sim.chalk = createChalk([[['v'], '꽂기', 'S']], SOCKET.x - px(140), SOCKET.y - px(40)); sim.chalkA = 0;
    sim.tag = createNote('여기라면\n꺼지지 않아.', SOCKET.x + px(18), SOCKET.y - px(16), 44);   // the owner's tag on the socket: the answer to his recording (the light that must not go out). It opens only once the machine is down
    /** the room's lamps on or off (the boss's third stage cuts them) @param {boolean} on */
    const roomLights = (on) => { sim.dark = !on; for (const l of sim.lamps ?? []) (on ? l.ignite() : l.douse()); app.renderer?.setEnvironment?.(on ? ENV : DARK_ENV); };
    // ?autofight=1: a test autopilot that plays the boss by the rules a player learns (parry each bolt, guard the
    // claw as it lands, punch the sagged core, jump the current, then the socket): proof the fight can be won
    const BOT = !!app.param('autofight', false), VI = createVirtualInput(['left', 'right', 'up', 'down', 'jump', 'attack', 'dash']);
    let botT = 0;
    const PASSIVE = String(app.param('autofight', '')) === 'idle', TURTLE = String(app.param('autofight', '')) === 'turtle', DODGE = String(app.param('autofight', '')) === 'dodge';
    const bot = () => {
      botT++;
      VI.releaseAll();
      const A = sim.ctl.anim, f = sim.boss, b = f.boss, toward = (/** @type {number} */ x) => { if (x > A.x + 2) VI.hold('right'); else if (x < A.x - 2) VI.hold('left'); };
      if (f.open) {
        const gx = SOCKET.x - px(9);
        if (Math.abs(A.x - gx) > 4) toward(gx); else if (A.facing < 0) VI.hold('right'); else VI.hold('down');
        VI.update(); return VI;
      }
      if (b.stage === 0) { VI.hold('right'); if (botT % 40 < 12) VI.hold('jump'); }
      else if (PASSIVE) { /* walks in and does nothing: the boss must win */ }
      else if (TURTLE) { const want = b.x > A.x ? 1 : -1; if (A.facing !== want) VI.hold(want > 0 ? 'right' : 'left'); else VI.hold('down'); }   // guards all the time: must lose too
      else if (b.stage === 2) {
        const near = b.fronts.some((/** @type {any} */ c) => [-1, 1].some((sd) => { const fx = c.x0 + sd * c.d, dist = (A.x - fx) * sd; return dist > 0 && dist < 26; }));
        if (near && A.grounded) VI.hold('jump');
        else if (DODGE && b.state === 'raise' && b.t > 22) VI.hold(A.x > b.x ? 'right' : 'left');   // step out from under it
        else if (b.state === 'sag' || (b.state === 'stuck' && b.t > 40)) {
          const want = b.x > A.x ? 1 : -1;
          if (Math.abs(b.x - A.x) > 20) toward(b.x - want * 14); else if (A.facing !== want) VI.hold(want > 0 ? 'right' : 'left'); else if (botT % 2) VI.hold('attack');
        } else if (b.state === 'drop' && !DODGE) VI.hold('down');
      } else {
        const inc = f.bolts.filter((/** @type {any} */ q) => !q.back);
        if (inc.length) {
          const q = inc[0], want = q.vx < 0 ? 1 : -1, d = Math.hypot(q.x - (A.x + A.facing * 8), q.y - (A.y - 15)), ticks = d / Math.hypot(q.vx, q.vy) * 60;
          if (A.facing !== want && ticks > 6) VI.hold(want > 0 ? 'right' : 'left');
          else if (ticks < 12) VI.hold('down');
        }
      }
      VI.update(); return VI;
    };
    const NONE = { down: () => false, pressed: () => false, buffered: () => false, consume: () => {}, axisX: () => 0, axisY: () => 0, actions: [] };
    sim.step = (/** @type {number} */ dt, /** @type {any} */ input) => {
      if (demo) sim.pilot.update(dt);
      const A = sim.ctl.anim, plugged = sim.plugged >= 0;
      sim.boss.step(dt, plugged ? NONE : BOT ? bot() : demo ? sim.pilot.input : input, cam, (/** @type {any} */ inp) => { sim.world.update(dt); sim.ctl.update(dt, sim.dash.update(inp, sim.ctl.anim)); });
      if (sim.boss.restart) { sim.reset(); return; }   // the tube went out: the room again (the boss at the stage it was in)
      // the end: the way is open, the robot at the socket holding its tube to it (↓): the tube goes in
      if (sim.boss.open && !plugged) {
        const at = Math.abs(A.x - (SOCKET.x - px(9))) < px(14) && A.grounded && HERO.act.guard && A.facing > 0;
        sim.plugT = at ? sim.plugT + 1 : 0;
        if (sim.plugT >= 40) { sim.plugged = 0; sound.play('plug', SOCKET.x, SOCKET.y); HERO.act.notube = true; sim.lamps[2].douse(); sim.ps.burst(sim.EM.sparks, SOCKET.x, SOCKET.y, 8); }
      }
      if (plugged) {
        sim.plugged++;
        HERO.act.notube = true; HERO.act.guard = false; HERO.act.energy = 1;
        if (sim.plugged > 70 && HERO.act.sit < 7 && sim.plugged % 4 === 0) HERO.act.sit++;   // it sits down by the tag
        if (sim.plugged === 30) sound.music('ending');
        if (sim.plugged > 150) HERO.act.rest = sim.plugged - 150;   // no tube to spare now: it rests, the eye closes
        if (sim.plugged === 420) { resetBossRun(); clearSave(); app.switchTo('epilogue'); }   // the city outside (main.js), then the title
      }
      HERO.update(dt, sim.ctl.anim, sim.wind.sample, sim.dash.k);
      sim.tag.update(sim.boss.open ? sim.ctl.anim.x : -1e4);
      sim.chalkA = Math.max(0, Math.min(1, sim.chalkA + (sim.boss.open && !plugged && A.x > SOCKET.x - px(160) ? 1 : -1) / 50));
      sim.life.actor(sim.ctl.body, sim.ctl.anim.vx, sim.ctl.anim.vy);
      sim.life.update(dt, cam);
      if (!sim.dark) sparks();
      sim.ps.update(dt, sim.col, sim.wind.sample);
      cam.update(dt, sim.ctl.body);
      if (!sim.leaving && back && !sim.boss.locked && sim.plugged < 0 && sim.ctl.anim.x <= EXIT_L && sim.ctl.anim.vx < 0) { sim.leaving = true; app.switchTo(back, { from: 'power' }); }
    };
    sim.reset();
    return {
      camera: cam,
      enter() { sound.ambience('power'); app.renderer.setEnvironment(ENV); app.renderer.preloadPalette('power'); app.setLayers(baked); },
      update(/** @type {number} */ dt) { sim.step(dt, app.input); },
      time(/** @type {number} */ t) { sim.reset(); for (let i = 0, n = Math.round(t / STEP); i < n; i++) sim.step(STEP, IDLE); },
      render(/** @type {any} */ r) {
        sim.life.draw(r.batch, 0, r.camera);
        sim.boss.draw(r);
        HERO.draw(r);
        if (sim.plugged >= 0) {   // the tube in the socket: steady green, the only light in the city that does not flicker
          r.batch.style(S_PLUG); r.batch.rect(SOCKET.x - 1, SOCKET.y - 9, 2, 9, TUBE[1]); r.batch.rect(SOCKET.x, SOCKET.y - 8, 1, 7, TUBE[2]);
        }
        sim.tag.draw(r.batch);
        sim.chalk.draw(r.batch, sim.chalkA);
        sim.life.draw(r.batch, 1);
        sim.refl.light(B.lamps[0].x, B.lamps[0].y, B.lamps[0].color, B.lamps[0].radius);
        sim.ps.drawInto(r.batch, r.fx);
        sim.life.drawFx(r.fx);
        sim.life.lights(r);
        sim.boss.lights(r);
        if (sim.plugged >= 0) {
          r.addLight({ x: SOCKET.x, y: SOCKET.y - 5, color: hexToLinear(TUBE[1]), intensity: Math.min(0.7, sim.plugged / 60), radius: px(70), kind: 'point', soft: true, name: 'socket-tube' });
          r.addLight({ x: B.lamps[2].x, y: B.lamps[2].y, color: hexToLinear(NEON.amber[2]), intensity: 0.35, radius: B.lamps[2].radius, kind: 'point', soft: true, name: 'socket-lamp' });   // steady now
        }
        if (sim.flash > 0) { const s = SPARKS[sim.src]; r.addLight({ x: s.x, y: s.y, color: SPARK_LIGHT, intensity: 0.5 + sim.flash * 0.15, radius: px(70), kind: 'point', soft: true }); }
        sim.life.areas(ENV);
      },
      drawUi(/** @type {any} */ ui) {
        drawSubtitle(ui, W, H);
        if (sim.plugged > 240) ui.rect(0, 0, W, H, 0x000000, Math.min(1, (sim.plugged - 240) / 150));   // everything goes dark but that one light, then the title
      },
      inspect() { const A = sim.ctl.anim; return { scene: 'power', ...sim.boss.stats(), plugT: sim.plugT, plugged: sim.plugged, x: Math.round(A.x), y: Math.round(A.y), vx: Math.round(A.vx), grounded: !!A.grounded, state: A.state, pose: HERO.states.state, ceil: CEIL, floor: FLOOR, plinth: PLINTH.top, endwall: ENDWALL, sparks: sim.ps.count, leaving: sim.leaving, warnings: [...B.warnings, ...sim.life.warnings] }; },
      boxes() { const A = sim.ctl.anim; return [{ name: 'hero', role: 'figure', state: HERO.states.state, x: A.x - px(8), y: A.y - HERO.H - 2, w: px(16), h: HERO.H + 2 }]; },
    };
  };
}
