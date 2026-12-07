// @ts-check
// NEON BLACKOUT — place 5: the underground passage (docs/기획서.md §5). The second place built for a fight: long
// and narrow.
//
// Down the cellar steps at the end of the apartment alley: a pedestrian passage under the road, three screens long. A low
// concrete ceiling with the pipe run along it, tiled walls gone grey with the line's stripe still on them, dead
// lightboxes, a bench, a bin tipped over. Water does not fall here as rain: it leaks, in thin threads from cracks in
// the ceiling, into puddles on a floor that still mirrors. The emergency lamps along the wall are dead but one, and
// that one is dying. Over the power room's door at the far end a violet tube still burns. The light that holds the passage is the exit sign hung from the ceiling halfway along: its glyph
// was green once and has burnt to the signs' pink. The far end is the steel door of the power room (place 6): walk into it and it opens.
//
// Same city, same materials (concrete, dead glass, a wet floor that mirrors, the four sign colours); what is this
// place's own: its silhouette (a long low tube), its lead colour (the exit sign's pink) and ONE effect: steam that
// bursts from the pipe valves on a clock (the jets push a body in them: a hazard for the fight to come).
import pplan from './passage.plan.json' with { type: 'json' };
import {
  STEP, setFrame, withUrlEnv, bakeScene, blockoutScene, planGrid, Z, rampFrom, buildPalette, registerPalette,
  hexToLinear, hash2, shapeFn, shapeRect, formFlat, formPlane, formRelief, formRound, patternOf, paintSurface,
  createTilemap, createMoverWorld, createPlatformer, createPilot, createVirtualInput, createCamera, createWind, createLife,
  createLamp, createCollider, createParticles, createJet, createPour, mixRamps, createReflection, OCC_CAST,
} from './engine/pixelcore.js';
import { ART_RAMPS, CONC, GLASS, METAL, NEON, GRADE } from './art.js';
import { SCENE_RAMPS, RUST, PLY, FORE, BAG, line, sag, stroke, stains } from './scene-art.js';
import { createDash } from './dash.js';
import { sound } from './sound.js';
import { drawUi as drawSubtitle, createTicker } from './speech.js';
import { createCombat } from './combat.js';
import { createRobotHero, HERO_RAMPS, CLOAK, SHELL, LEGS, TUBE } from './hero.js';

const plan = /** @type {any} */ (pplan);
const [W, H] = plan.size, S = setFrame(W, H), px = S.px;
const B = blockoutScene(plan, { view: [W, H], figures: false });
const GRID = planGrid(plan, [W, H], { slopes: true });
const floorShape = plan.shapes.find((/** @type {any} */ s) => s.id === 'floor');
const GROUND = (floorShape && plan.palette.ramps[floorShape.material.ramp]) || CONC;
const GBODY = Math.min(GROUND.length - 2, Math.max(1, floorShape?.material.body ?? 2));
/** scene px from a share of the scene's width */
const X = (/** @type {number} */ f) => Math.round(f * GRID.pxW);

// where the grid put things (scene px): the ceiling's underside, the floor's top, the door's face
const solid = (/** @type {number} */ tx, /** @type {number} */ ty) => GRID.kinds[ty * GRID.w + tx] === 1;
let c0 = 0; while (c0 < GRID.h && solid(2, c0)) c0++;
const CEIL = c0 * 8;
let f0 = c0; while (f0 < GRID.h && !solid(2, f0)) f0++;
const FLOOR = f0 * 8;
let d0 = GRID.w - 1; while (d0 > 0 && solid(d0 - 1, f0 - 2)) d0--;
const DOOR = d0 * 8;
/** the pipe run under the ceiling (scene px rows), the leaks, the valves that blow, the dead lamps */
const PIPES = [{ y: CEIL + px(5), d: 4, ramp: METAL }, { y: CEIL + px(11), d: 3, ramp: RUST }, { y: CEIL + px(16), d: 2, ramp: METAL }];
const LEAKS = [0.14, 0.44, 0.69, 0.9];
const VALVES = [{ f: 0.24, pipe: 0, dir: 100, offset: 0 }, { f: 0.555, pipe: 1, dir: 80, offset: 1.7 }, { f: 0.9, pipe: 0, dir: 100, offset: 0.9 }];
const EMERG = [0.08, 0.21, 0.34, 0.66, 0.8, 0.93], LIVE_EMERG = 1;

// ---- the palette ----------------------------------------------------------------------------------------------------
const LIGHT_COLORS = plan.light.lamps.map((/** @type {any} */ l) => hexToLinear(l.color));
const LIT = mixRamps([CONC, METAL, GLASS], [...LIGHT_COLORS, hexToLinear(TUBE[1])], { fill: 0.1 });
const LIT_HERO = mixRamps([CLOAK, SHELL, LEGS, RUST], [...LIGHT_COLORS, hexToLinear(TUBE[1])], { fill: 0.1 });
const WATER = rampFrom([0x2a3048, 0x4a5878, 0x8090b8], 3);
/** steam puffs: albedo the scene lights ([lit, body, shade]) */
const STEAM = [0xd4d0e0, 0xa29eb4, 0x706c82];
registerPalette('passage', buildPalette({ colors: B.colors, ramps: [...HERO_RAMPS, ...ART_RAMPS, ...SCENE_RAMPS, ...LIT, ...LIT_HERO, WATER, rampFrom(STEAM.slice().reverse(), 3)] }));
const ENV = withUrlEnv(B.stack.apply({ ...B.env, grade: { ...B.env.grade, ...GRADE }, palette: 'passage', areas: [], bloom: { halo: 0 }, lights: { dither: 0.02, wobble: 0.12 } }));

// ---- the art --------------------------------------------------------------------------------------------------------
/** @param {any} ctx @param {string} plane @returns {[any, number]} the layer's px and its z */
function layerOf(ctx, plane) {
  const layer = B.layerOf[plane];
  return [ctx.layers[layer], ctx.defs[layer].z];
}

/** The floor from the grid's tiles, the ceiling's slab face and the door's jamb (the solids), the puddles under the leaks. */
const ground = {
  name: 'ground', paint(/** @type {any} */ ctx) {
    const P = ctx.layers.surface, s = ctx.surface, seed = ctx.seed;
    const body = shapeFn(0, 0, s.w, s.h, (x, y) => (y >= FLOOR && s.solid[y * s.w + x] ? 1 : 0));
    const crust = shapeFn(0, 0, s.w, s.h, (x, y) => (y >= FLOOR && s.solid[y * s.w + x] && s.up[y * s.w + x] <= 2 ? 1 : 0));
    paintSurface(P, body, formRelief({ surface: s, round: px(8), bumps: [[0.015 / S.k, S.len(9)]], seed }),
      { ramp: GROUND, body: GBODY, pattern: patternOf('courses', { cell: [px(46), px(7)], seed: seed + 1 }), vary: 0.15, wear: 0.35, occ: 255, seed: seed + 1, light: { reflect: 0.45, receive: 0.8, gloss: 0.7 } }, { z: Z.SURFACE });
    paintSurface(P, crust, formPlane({ pitch: 60 }), { ramp: GROUND, body: Math.min(GROUND.length - 1, GBODY + 2), occ: 255, light: { reflect: 0.5, receive: 0.8, gloss: 0.8 } }, { z: Z.SURFACE, ztest: false });
    for (const f of LEAKS) {
      const x0 = X(f) - px(26), x1 = X(f) + px(30), sd = seed + x0;
      const pool = shapeFn(x0, FLOOR, x1 - x0, px(5), (x, y) => { const e = Math.round(hash2(x >> 2, 7, sd) * 2); return y - FLOOR < (x - x0 < 5 || x1 - x < 5 ? 1 : 2 + e) ? 1 : 0; });
      paintSurface(P, pool, formPlane({ pitch: 80 }), { ramp: GLASS, body: 1, occ: 255, light: { reflect: 0.9, receive: 0.6, gloss: 1 } }, { z: Z.SURFACE - 0.001, ztest: false });
    }
    // the ceiling: a slab face in panels, a lip along its underside, cracks where the leaks come through
    const sd = seed + 5, top = shapeRect(0, 0, s.w, CEIL);
    paintSurface(P, top, formRelief({ shape: top, round: 3 }), { ramp: CONC, body: 1, pattern: patternOf('panels', { cell: [px(90), px(16)], seed: sd }), vary: 0.2, wear: { amount: 0.12 }, occ: 0, seed: sd }, { z: Z.SURFACE - 0.002, ztest: false });
    paintSurface(P, shapeRect(0, CEIL - 3, s.w, 3), formPlane({ pitch: -40 }), { ramp: CONC, body: 3, occ: 0 }, { z: Z.SURFACE - 0.004, ztest: false });
    /** @type {number[][]} */ const crack = [];
    for (const f of LEAKS) { const x = X(f); line(crack, x - px(9), CEIL - px(10), x - 2, CEIL - px(4)); line(crack, x - 2, CEIL - px(4), x, CEIL - 1); line(crack, x - 2, CEIL - px(4), x + px(7), CEIL - px(8)); }
    stroke(P, crack, CONC, 0, Z.SURFACE - 0.006);
    for (const f of LEAKS) stains(P, X(f) - px(10), X(f) + px(10), CEIL, px(4), sd + f * 100, Z.SURFACE - 0.006, RUST, 1);
  },
};

/** The wall (on the play layer, at its back): concrete up high, tiles to shoulder height with the line's stripe, pilasters, dead lightboxes, grime. */
const wallStage = {
  name: 'ps:wall', paint(/** @type {any} */ ctx) {
    const [pb, zp] = layerOf(ctx, 'play'), z = zp + 0.04, sd = B.seed + 11, w = pb.w;
    const tileTop = CEIL + Math.round((FLOOR - CEIL) * 0.36);
    const upper = shapeRect(0, CEIL, w, tileTop - CEIL);
    paintSurface(pb, upper, formRelief({ shape: upper, round: 0 }), { ramp: CONC, body: 1, pattern: patternOf('courses', { cell: [px(40), px(10)], seed: sd }), vary: 0.2, wear: { amount: 0.1 }, occ: 0, seed: sd }, { z, ztest: false });
    // tiles, a few fallen out (dark holes in the bed)
    const tiles = shapeRect(0, tileTop, w, FLOOR - tileTop);
    paintSurface(pb, tiles, formFlat(), { ramp: CONC, body: 3, pattern: patternOf('tiles', { cell: [px(8), px(8)], seed: sd + 1 }), vary: 0.12, wear: { amount: 0.25 }, occ: 0, seed: sd + 1 }, { z: z - 0.002, ztest: false });
    const holes = shapeFn(0, tileTop, w, FLOOR - tileTop, (x, y) => (hash2(Math.floor(x / px(8)), Math.floor((y - tileTop) / px(8)), sd) > 0.93 ? 1 : 0));
    paintSurface(pb, holes, formFlat(), { ramp: CONC, body: 0, occ: 0 }, { z: z - 0.004, ztest: false });
    // the line's stripe: two bands of violet paint, no light of its own
    paintSurface(pb, shapeRect(0, tileTop + px(10), w, px(4)), formFlat(), { ramp: NEON.violet, body: 0, occ: 0 }, { z: z - 0.004, ztest: false });
    paintSurface(pb, shapeRect(0, tileTop + px(16), w, 1), formFlat(), { ramp: NEON.violet, body: 0, occ: 0 }, { z: z - 0.004, ztest: false });
    paintSurface(pb, shapeRect(0, FLOOR - px(6), w, px(6)), formFlat(), { ramp: CONC, body: 1, occ: 0 }, { z: z - 0.004, ztest: false });
    stains(pb, 0, w, CEIL, px(26), sd + 2, z - 0.006);
    // pilasters every so often: a shallow square column face, a little lighter, grimy at its foot
    for (let x = px(150); x < w - px(60); x += px(230)) {
      const pw = px(22), col = shapeRect(x, CEIL, pw, FLOOR - CEIL);
      paintSurface(pb, col, formRelief({ shape: col, round: 3 }), { ramp: CONC, body: 2, pattern: patternOf('panels', { cell: [pw, px(30)], seed: sd + x }), vary: 0.15, wear: { amount: 0.15 }, occ: 0, seed: sd + x }, { z: z - 0.008, ztest: false });
      stains(pb, x + 1, x + pw - 1, CEIL, px(30), sd + x, z - 0.01);
    }
    // dead lightboxes (ads gone dark): a frame, dark glass, a torn poster on one
    for (const [k, f] of [0.12, 0.27, 0.47, 0.62, 0.74].entries()) {
      const bx = X(f), bw = px(60), by = tileTop - px(26), bh = px(34);
      paintSurface(pb, shapeRect(bx - 2, by - 2, bw + 4, bh + 4), formRelief({ shape: shapeRect(bx - 2, by - 2, bw + 4, bh + 4), round: 1 }), { ramp: METAL, body: 2, occ: 0 }, { z: z - 0.012, ztest: false });
      paintSurface(pb, shapeRect(bx, by, bw, bh), formFlat(), { ramp: GLASS, body: 1 + (k % 2), occ: 0, light: { gloss: 0.8, reflect: 0.2 } }, { z: z - 0.014, ztest: false });
      if (k % 2 === 0) {
        const torn = shapeFn(bx + px(6), by + px(4), bw - px(14), bh - px(6), (x, y) => (y - by - px(4) < (bh - px(6)) * (0.5 + 0.5 * hash2(x >> 2, k, sd)) ? 1 : 0));
        paintSurface(pb, torn, formFlat(), { ramp: k === 2 ? RUST : PLY, body: 2, pattern: patternOf('grain', { seed: sd + k }), wear: { amount: 0.3 }, occ: 0, seed: sd + k }, { z: z - 0.016, ztest: false });
      }
    }
  },
};

/** The pipe run along the ceiling: three pipes, brackets, the valves that blow, the dead emergency lamps, a cable tray. */
const pipeStage = {
  name: 'ps:pipes', paint(/** @type {any} */ ctx) {
    const [pb, zp] = layerOf(ctx, 'play'), z = zp + 0.02, sd = B.seed + 21, w = pb.w;
    for (const [i, p] of PIPES.entries()) paintSurface(pb, shapeRect(0, p.y, w, p.d), formRound({ of: 'cylinderX', box: [0, p.y, w, p.d] }), { ramp: p.ramp, body: 2, occ: 0, light: { gloss: 0.5 } }, { z: z - i * 0.002, ztest: false });
    /** @type {number[][]} */ const hang = [];
    for (let x = px(40); x < w; x += px(80)) { line(hang, x, CEIL, x, PIPES[2].y + PIPES[2].d + 1); line(hang, x - px(4), PIPES[2].y + PIPES[2].d + 1, x + px(4), PIPES[2].y + PIPES[2].d + 1); }
    stroke(pb, hang, METAL, 1, z - 0.008);
    for (const v of VALVES) {
      const p = PIPES[v.pipe], vx = X(v.f);
      paintSurface(pb, shapeRect(vx - px(4), p.y - 2, px(8), p.d + 4), formRelief({ shape: shapeRect(vx - px(4), p.y - 2, px(8), p.d + 4), round: 1 }), { ramp: METAL, body: 3, occ: 0 }, { z: z - 0.01, ztest: false });
      /** @type {number[][]} */ const wheel = [];
      for (let a = 0; a < 16; a++) { const t = (a / 16) * 6.283, t2 = ((a + 1) / 16) * 6.283, r = px(4); line(wheel, vx + Math.cos(t) * r, p.y - px(6) + Math.sin(t) * r * 0.5, vx + Math.cos(t2) * r, p.y - px(6) + Math.sin(t2) * r * 0.5); }
      line(wheel, vx, p.y - px(6), vx, p.y - 2);
      stroke(pb, wheel, RUST, 3, z - 0.012);
      stains(pb, vx - px(3), vx + px(3), p.y + p.d, px(10), sd + vx, z - 0.004, RUST, 1);
    }
    // the emergency lamps, high on the wall: a box, a caged lens; dead but the second one (its lens lit amber)
    for (const [i, f] of EMERG.entries()) {
      const ex = X(f), ey = Math.round(plan.light.lamps[1].y * pb.h) - px(4);
      paintSurface(pb, shapeRect(ex - px(8), ey, px(16), px(8)), formRelief({ shape: shapeRect(ex - px(8), ey, px(16), px(8)), round: 1 }), { ramp: METAL, body: 2, occ: 0 }, { z: z - 0.014, ztest: false });
      for (const dx of [-px(5), px(3)]) paintSurface(pb, shapeRect(ex + dx, ey + px(8), 3, 2), formFlat(), i === LIVE_EMERG ? { ramp: NEON.amber, body: 2, emis: 100, occ: 0 } : { ramp: GLASS, body: 2, occ: 0, light: { gloss: 0.8 } }, { z: z - 0.016, ztest: false });
    }
    // a cable tray along the wall just under the pipes, cables sagging out of it between brackets
    const ty = PIPES[2].y + px(8);
    paintSurface(pb, shapeRect(0, ty, w, 2), formFlat(), { ramp: METAL, body: 1, occ: 0 }, { z: z - 0.006, ztest: false });
    /** @type {number[][]} */ const cab = [];
    for (let x = px(20); x + px(80) < w; x += px(160)) sag(cab, x, ty + 2, x + px(80), ty + 2, px(6) + Math.round(hash2(x, 2, sd) * px(6)));
    stroke(pb, cab, BAG, 1, z - 0.006);
  },
};

/** The exit sign halfway along, the stairs up at the left end, the power room's door at the right, a bench, a bin. */
const roomStage = {
  name: 'ps:room', paint(/** @type {any} */ ctx) {
    const [pb, zp] = layerOf(ctx, 'play'), z = zp + 0.01, sd = B.seed + 31;
    // the exit sign: a box hung on two rods, the running figure and an arrow in pink (the glyph's green long burnt out)
    const s = plan.shapes.find((/** @type {any} */ q) => q.id === 'exit_sign'), sb = s.shape.box;
    const ex = X(sb[0]), ew = Math.max(px(40), X(sb[2])), ey = Math.round(sb[1] * pb.h), eh = Math.max(px(14), Math.round(sb[3] * pb.h));
    /** @type {number[][]} */ const rods = [], glyph = [];
    line(rods, ex + px(6), CEIL, ex + px(6), ey); line(rods, ex + ew - px(6), CEIL, ex + ew - px(6), ey);
    stroke(pb, rods, METAL, 2, z);
    paintSurface(pb, shapeRect(ex, ey, ew, eh), formRelief({ shape: shapeRect(ex, ey, ew, eh), round: 1 }), { ramp: METAL, body: 1, occ: 0 }, { z: z - 0.002, ztest: false });
    paintSurface(pb, shapeRect(ex + 2, ey + 2, ew - 4, eh - 4), formFlat(), { ramp: NEON.pink, body: 0, emis: 40, occ: 0 }, { z: z - 0.004, ztest: false });
    const gx = ex + px(6), gy = ey + 3, gh = eh - 6;
    line(glyph, gx + 2, gy, gx + 2, gy + 1); line(glyph, gx + 2, gy + 2, gx, gy + gh - 1); line(glyph, gx + 1, gy + (gh >> 1), gx + 4, gy + gh - 1); line(glyph, gx - 1, gy + 3, gx + 4, gy + 3);
    const ax = ex + px(16), ay = ey + (eh >> 1);
    line(glyph, ax, ay, ax + ew - px(24), ay); line(glyph, ax + ew - px(24), ay, ax + ew - px(28), ay - 3); line(glyph, ax + ew - px(24), ay, ax + ew - px(28), ay + 3);
    if (glyph.length) paintSurface(pb, shapeFn(ex, ey, ew, eh, (x, y) => (glyph.some((p) => p[0] === x && p[1] === y) ? 1 : 0)), formFlat(), { ramp: NEON.pink, body: 3, emis: 118, occ: 0 }, { z: z - 0.006, ztest: false });
    // the stairs up at the left end: a cold opening in the wall, the flight rising to the left, a handrail
    const sw = X(0.05), st = CEIL + px(6);
    paintSurface(pb, shapeRect(0, st, sw, FLOOR - st), formFlat(), { ramp: CONC, body: 1, occ: 0 }, { z: zp + 0.035, ztest: false });
    /** @type {number[][]} */ const steps = [], rail = [];
    for (let k = 0; k < 12; k++) { const sx = sw - k * px(6), sy = FLOOR - k * px(6); if (sx < 0 || sy < st) break; line(steps, sx - px(6), sy - px(6), sx, sy - px(6)); line(steps, sx, sy - px(6), sx, sy); }
    stroke(pb, steps, CONC, 3, zp + 0.033);
    line(rail, sw, FLOOR - px(24), 0, FLOOR - px(24) - sw); stroke(pb, rail, METAL, 3, zp + 0.032);
    paintSurface(pb, shapeRect(sw, st, px(5), FLOOR - st), formRelief({ shape: shapeRect(sw, st, px(5), FLOOR - st), round: 1 }), { ramp: CONC, body: 3, occ: 0 }, { z: zp + 0.03, ztest: false });
    // the power room's door at the right end: a steel slab in a frame, hazard stripes, a plate, a dead violet tube over it
    const dx = DOOR, dw = pb.w - DOOR, dy = CEIL + px(16);
    paintSurface(pb, shapeRect(dx - px(6), CEIL, dw + px(6), FLOOR - CEIL), formRelief({ shape: shapeRect(dx - px(6), CEIL, dw + px(6), FLOOR - CEIL), round: 2 }), { ramp: CONC, body: 2, occ: OCC_CAST }, { z: zp - 0.02, ztest: false });
    paintSurface(pb, shapeRect(dx, dy, dw, FLOOR - dy), formFlat(), { ramp: METAL, body: 2, pattern: patternOf('panels', { cell: [dw, px(24)], seed: sd }), wear: { amount: 0.25 }, occ: 0, seed: sd, light: { gloss: 0.5 } }, { z: zp - 0.022, ztest: false });
    paintSurface(pb, shapeFn(dx, FLOOR - px(10), dw, px(10), (x, y) => (((x + y) >> 2) % 2 ? 1 : 0)), formFlat(), { ramp: NEON.amber, body: 0, occ: 0 }, { z: zp - 0.024, ztest: false });
    paintSurface(pb, shapeRect(dx + 3, dy + px(20), dw - 6, px(8)), formFlat(), { ramp: CONC, body: 4, occ: 0 }, { z: zp - 0.024, ztest: false });
    /** @type {number[][]} */ const tube = [];
    line(tube, dx - px(4), dy - px(8), pb.w, dy - px(8)); line(tube, dx - px(4), dy - px(7), pb.w, dy - px(7));
    paintSurface(pb, shapeFn(dx - px(4), dy - px(8), pb.w - dx + px(4), 2, () => 1), formFlat(), { ramp: NEON.violet, body: 2, emis: 110, occ: 0 }, { z: zp - 0.024, ztest: false });
    stains(pb, dx, pb.w, dy, px(20), sd + 2, zp - 0.024, RUST, 1);
    // a bench along the wall, a bin tipped over, its rubbish across the wet floor
    const bx = X(0.555), bw = px(54), by = FLOOR - px(12);
    paintSurface(pb, shapeRect(bx, by, bw, 3), formPlane({ pitch: 60 }), { ramp: PLY, body: 2, pattern: patternOf('boards', { cell: [bw, 1], seed: sd + 3 }), occ: 0, seed: sd + 3 }, { z: z + 0.01, ztest: false });
    /** @type {number[][]} */ const legs = [];
    line(legs, bx + 3, by + 3, bx + 3, FLOOR - 1); line(legs, bx + bw - 4, by + 3, bx + bw - 4, FLOOR - 1);
    stroke(pb, legs, METAL, 2, z + 0.01);
    const tx = X(0.705), tw = px(14), th = px(20);
    paintSurface(pb, shapeRect(tx, FLOOR - tw, th, tw), formRound({ of: 'cylinderX', box: [tx, FLOOR - tw, th, tw], bands: 3 }), { ramp: METAL, body: 2, wear: { amount: 0.2 }, occ: OCC_CAST, light: { gloss: 0.4 } }, { z: z - 0.004, ztest: false });
    paintSurface(pb, shapeRect(tx + th, FLOOR - tw + 1, 2, tw - 2), formFlat(), { ramp: BAG, body: 0, occ: 0 }, { z: z - 0.006, ztest: false });
    for (let k = 0; k < 6; k++) { const rx = tx + th + px(4) + Math.round(hash2(k, 1, sd) * px(40)), rw = px(3) + Math.round(hash2(k, 2, sd) * px(5)); paintSurface(pb, shapeRect(rx, FLOOR - 2, rw, 2), formFlat(), { ramp: k % 2 ? BAG : PLY, body: 2, occ: 0 }, { z: z - 0.006, ztest: false }); }
  },
};

/** The near columns on the fore plane: square, dark, a band of tile at their foot. */
const foreStage = {
  name: 'ps:fore', paint(/** @type {any} */ ctx) {
    const [pb, z] = layerOf(ctx, 'fore');
    for (const id of ['col_fore_a', 'col_fore_b']) {
      const s = plan.shapes.find((/** @type {any} */ q) => q.id === id), sd = B.seed + 61 + id.length;
      const x0 = Math.round(s.shape.box[0] * pb.w), w = Math.max(px(30), Math.round(s.shape.box[2] * pb.w));
      const col = shapeRect(x0, 0, w, pb.h);
      paintSurface(pb, col, formRelief({ shape: col, round: 3 }), { ramp: FORE, body: 1, pattern: patternOf('panels', { cell: [w, px(34)], seed: sd }), vary: 0.15, occ: OCC_CAST, seed: sd }, { z, ztest: false });
      paintSurface(pb, shapeRect(x0, Math.round(0.78 * pb.h), w, pb.h), formFlat(), { ramp: FORE, body: 2, pattern: patternOf('tiles', { cell: [px(8), px(8)], seed: sd }), occ: OCC_CAST, seed: sd }, { z: z - 0.002, ztest: false });
    }
  },
};

// ---- the scene ------------------------------------------------------------------------------------------------------
const HERO = createRobotHero({ seed: B.seed });
const END = Math.ceil(HERO.H / 2);
const MAP = createTilemap(GRID, { inset: END });
const IDLE = createVirtualInput(['left', 'right', 'up', 'down', 'jump']);
const WALK = { RUN_MAX: 64 };
/** walk off the left end, up the steps: back into the alley */
const EXIT_L = END + 10;

/** the first standing place at or after column x @param {number} x */
function standAt(x) {
  for (let e = (END >> 3) + 1, tx = Math.max(e, Math.min(GRID.w - 1 - e, x >> 3)); tx < GRID.w - e; tx++)
    for (let ty = 1; ty < GRID.h; ty++) if (solid(tx, ty) && !solid(tx, ty - 1) && ty * 8 >= FLOOR) return [tx * 8 + 4, ty * 8];
  return [x, FLOOR];
}

/**
 * The underground passage. `back`: the scene its left end leads to (up the steps to the alley); `next`: the one behind
 * the steel door at its right end (the power room).
 * @param {string} back @param {string} [next] @returns {(app: any, data?: any) => any}
 */
export function passageScene(back, next) {
  return (/** @type {any} */ app, /** @type {any} */ data) => {
    const baked = bakeScene({ grid: GRID, layers: B.stack.layers, stages: [ground, wallStage, pipeStage, roomStage, foreStage], view: [W, H], size: B.size, seed: B.seed });
    const out = !!next && data?.from === next;   // back out of the power room: at its door, facing down the passage
    const seed = app.seed, demo = !!app.param('demo', false), [sx, sy] = standAt(out ? DOOR - px(50) : X(plan.start[0]));
    const cam = createCamera({ viewW: W, viewH: H, seed });
    /** @type {any} */ const sim = { leaving: false };
    sim.reset = () => {
      sim.world = createMoverWorld(MAP);
      sim.ctl = createPlatformer(sim.world, sx - 4, sy - 16, { feel: WALK, onEvent: (/** @type {string} */ t, /** @type {any} */ e) => app.events.emit(t, e) });
      sim.dash = createDash(sim.ctl);
      sim.pilot = createPilot(sim.ctl, [{ to: DOOR + 8 }]);
      if (out) { sim.ctl.facing = -1; sim.ctl.anim.facing = -1; }
      HERO.reset(sim.ctl.anim.x, sim.ctl.anim.y, out ? -1 : 1);
      sim.wind = createWind({ x: 0, gust: 0, seed });
      ENV.areas.length = 0;
      sim.ps = createParticles({ capacity: 256, seed });
      sim.col = createCollider({ tilemap: MAP });
      sim.life = createLife({ wind: sim.wind, particles: sim.ps, events: app.events, collider: sim.col, view: [W, H], seed, layers: B.stack });
      const lamps = [{ model: 'neon', gain: 0.3 }, { model: 'gutter', gain: 0.55 }, { model: 'steady', gain: 0.45 }, { model: 'neon', gain: 0.25 }];
      for (const [i, l] of B.lamps.entries()) sim.life.add(createLamp({ x: l.x, y: l.y, color: hexToLinear(plan.light.lamps[i].color), intensity: lamps[i].gain, soft: true, radius: l.radius, model: lamps[i].model, important: i === 0, name: `ps-lamp${i + 1}`, seed: seed + i }));
      // water leaks through the ceiling in thin threads (no rain down here)
      for (const [k, f] of LEAKS.entries()) sim.life.add(createPour({ x: X(f), y: CEIL, width: 1, rate: 4, flow: 0.3 + (k % 2) * 0.2, colors: [WATER[2], WATER[1]], light: null, collider: sim.col, seed: seed + 40 + k }));
      // the one effect: steam from the valves, on a clock, each out of step with the next
      for (const [k, v] of VALVES.entries()) sim.life.add(createJet({ x: X(v.f), y: PIPES[v.pipe].y + (PIPES[v.pipe].d >> 1), dir: v.dir, len: px(120), idle: 2.4, tell: 0.5, active: 2, offset: v.offset, push: 40, preset: 'steam', colors: STEAM, unit: [1280, 720], seed: seed + 50 + k }));
      const gTop = Math.round(plan.light.mirrors[0].line * GRID.pxH);
      sim.refl = sim.life.add(createReflection({ axis: 'y', line: gTop, x: 0, y: gTop, w: GRID.pxW, h: GRID.pxH - gTop, src: [Z.FRONT, Z.WALL], row: 2, jitter: 1, gap: 0.3, fade: 0.55, stretch: 1.5, seed }));
      // the fight: two drones down the long passage
      sim.fight = createCombat({ grid: GRID, hero: HERO, ctl: sim.ctl, dash: sim.dash, ps: sim.ps, seed, walk: WALK.RUN_MAX, demo,
        drones: [{ x0: X(0.28), x1: X(0.46), y: CEIL + px(34), yMin: CEIL + 16, yMax: FLOOR - 18, floor: FLOOR }, { x0: X(0.62), x1: X(0.86), y: CEIL + px(30), yMin: CEIL + 16, yMax: FLOOR - 18, floor: FLOOR }] });
      cam.setScene({ pxW: GRID.pxW, pxH: GRID.pxH });
      cam.snap(sim.ctl.body);
      sim.leaving = false;
    };
    // the third lightbox (the middle of the passage) still runs the station's last message (wallStage's geometry)
    const tileTop = CEIL + Math.round((FLOOR - CEIL) * 0.36);
    sim.ticker = createTicker('근무 종료 신호가 없습니다.', [X(0.47), tileTop - px(26), px(60), px(34)]);
    sim.step = (/** @type {number} */ dt, /** @type {any} */ input) => {
      sim.ticker.update();
      if (demo) sim.pilot.update(dt);
      sim.fight.step(dt, demo ? sim.pilot.input : input, cam, (/** @type {any} */ inp) => { sim.world.update(dt); sim.ctl.update(dt, sim.dash.update(inp, sim.ctl.anim)); });
      if (sim.fight.restart) { sim.reset(); return; }   // the tube went out: the room again, from where the hero came in
      HERO.update(dt, sim.ctl.anim, sim.wind.sample, sim.dash.k);
      sim.life.actor(sim.ctl.body, sim.ctl.anim.vx, sim.ctl.anim.vy);
      sim.life.update(dt, cam);
      sim.ps.update(dt, sim.col, sim.wind.sample);
      cam.update(dt, sim.ctl.body);
      if (!sim.leaving && !sim.fight.locked && back && sim.ctl.anim.x <= EXIT_L && sim.ctl.anim.vx < 0) { sim.leaving = true; app.switchTo(back, { from: 'passage' }); }
      // at the steel door and still walking into it: through, into the power room
      const into = (demo ? sim.pilot.input : input).axisX() > 0;
      if (!sim.leaving && !sim.fight.locked && next && into && sim.ctl.anim.x >= DOOR - px(40)) { sim.leaving = true; app.switchTo(next, { from: 'passage' }); }
    };
    sim.reset();
    return {
      camera: cam,
      enter() { sound.ambience('passage'); app.renderer.setEnvironment(ENV); app.renderer.preloadPalette('passage'); app.setLayers(baked); },
      update(/** @type {number} */ dt) { sim.step(dt, app.input); },
      time(/** @type {number} */ t) { sim.reset(); for (let i = 0, n = Math.round(t / STEP); i < n; i++) sim.step(STEP, IDLE); },
      render(/** @type {any} */ r) {
        sim.life.draw(r.batch, 0, r.camera);
        sim.ticker.draw(r.batch);
        HERO.draw(r);
        sim.fight.draw(r);
        sim.life.draw(r.batch, 1);
        sim.refl.light(B.lamps[0].x, B.lamps[0].y, B.lamps[0].color, B.lamps[0].radius);
        sim.ps.drawInto(r.batch, r.fx);
        sim.life.drawFx(r.fx);
        sim.life.lights(r);
        sim.fight.lights(r);
        sim.life.areas(ENV);
      },
      drawUi(/** @type {any} */ ui) { drawSubtitle(ui, W, H); },
      inspect() { const A = sim.ctl.anim; return { scene: 'passage', ...sim.fight.stats(), x: Math.round(A.x), y: Math.round(A.y), vx: Math.round(A.vx), state: A.state, pose: HERO.states.state, ceil: CEIL, floor: FLOOR, door: DOOR, leaving: sim.leaving, warnings: [...B.warnings, ...sim.life.warnings] }; },
      boxes() { const A = sim.ctl.anim; return [{ name: 'hero', role: 'figure', state: HERO.states.state, x: A.x - px(8), y: A.y - HERO.H - 2, w: px(16), h: HERO.H + 2 }]; },
    };
  };
}
