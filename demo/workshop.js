// @ts-check
// NEON BLACKOUT — place 1: the neon workshop (docs/기획서.md §5, 이야기). Where the story starts.
//
// An inside with no sky: the owner's sign shop, left as it was. An empty chair pushed back from the bench, a cup gone
// cold, a sign half made (two glyphs lit, the rest bare glass), tools on a pegboard, an old sign of theirs dead on the
// wall, an answering machine whose light still blinks (the errand waits on it). The door at the right end stands ajar
// on the street: violet from the signs outside spills through the gap. Walk out of it and the street begins.
//
// Same city, same materials (concrete, dead glass, damp floor that mirrors, the four sign colours); what is this
// place's own: its silhouette (a low room, a bench, a shelf), its lead colour (the work lamp's warm amber) and ONE
// effect: dust in the work lamp's light.
//
// Built like the street (main.js): one plan (workshop.plan.json from workshop.brief.json) for the palette, the
// lamps and the collision; every mass drawn by the stages below; the hero is the same robot.
import wplan from './workshop.plan.json' with { type: 'json' };
import {
  STEP, setFrame, withUrlEnv, bakeScene, blockoutScene, planGrid, Z, rampFrom, buildPalette, registerPalette,
  hexToLinear, hash2, shapeMask, shapeFn, shapeRect, formFlat, formPlane, formRelief, formRound, patternOf, paintSurface,
  createTilemap, createMoverWorld, createPlatformer, createPilot, createVirtualInput, createCamera, createWind, createLife,
  createLamp, createCollider, createParticles, createAmbience, mixRamps, createReflection, OCC_CAST, defineEmitters,
} from './engine/pixelcore.js';
import { ART_RAMPS, CONC, GLASS, WARM, METAL, NEON, GRADE } from './art.js';
import { SCENE_RAMPS, RUST, PLY, FORE, BAG, line, sag, stroke, stains } from './scene-art.js';
import { createDash } from './dash.js';
import { sound } from './sound.js';
import { say, drawUi as drawSubtitle, createNote } from './speech.js';
import { createRobotHero, HERO_RAMPS, CLOAK, SHELL, LEGS, TUBE } from './hero.js';

// the back wall stands right behind the play plane: a room, not a skyline (the plan gives a far plane depth 1), and
// it holds the room's detail, so it gets the value range of a near plane (the plan's 20-36 flattens it to one dark)
const plan = /** @type {any} */ ({ ...wplan, planes: wplan.planes.map((/** @type {any} */ p) => (p.name === 'back' ? { ...p, depth: 0.12, value: [14, 58] } : p)) });
const [W, H] = plan.size, S = setFrame(W, H), px = S.px;
const isSlab = (/** @type {any} */ s) => s.plane === 'play' && s.material?.cast === 'slab';
const B = blockoutScene(plan, { view: [W, H], figures: false });
const GRID = planGrid(plan, [W, H], { slopes: true });
const slab = plan.shapes.find(isSlab);
const GROUND = (slab && plan.palette.ramps[slab.material.ramp]) || CONC;
const GBODY = Math.min(GROUND.length - 2, Math.max(1, slab?.material.body ?? 2));
/** where things stand: the floor's top, scene px */
const FLOOR = Math.round(0.86 * H / 8) * 8;
/** scene px from a share of the scene's width */
const X = (/** @type {number} */ f) => Math.round(f * GRID.pxW);

// ---- the palette: the city's ramps, the robot's, and what the three lights make of them ---------------------------
const LIGHT_COLORS = plan.light.lamps.map((/** @type {any} */ l) => hexToLinear(l.color));
const LIT = mixRamps([CONC, METAL, PLY, GLASS], [...LIGHT_COLORS, hexToLinear(TUBE[1])], { fill: 0.1 });
const LIT_HERO = mixRamps([CLOAK, SHELL, LEGS], [...LIGHT_COLORS, hexToLinear(TUBE[1])], { fill: 0.1 });
const PAPER = rampFrom([0x3a3442, 0x5a5262, 0x807688, 0xa89cae], 4);
const DUST = [0xffe2a4, 0xc8a070];
/** the dust in the lamp's light: single px that drift and turn slowly, bright only while the light holds them */
const MOTES = { spread: 360, speed: [1.5, 6], life: [2, 4.5], wander: 8, wind: 0, size: [1, 1], colors: DUST,
  alpha: [0, 0.95, 0.95, 0.8, 0], emissive: [0.5, 0.5], blend: 'add' };
registerPalette('workshop', buildPalette({ colors: B.colors, ramps: [...HERO_RAMPS, ...ART_RAMPS, ...SCENE_RAMPS, PAPER, ...LIT, ...LIT_HERO] }));
const ENV = withUrlEnv(B.stack.apply({ ...B.env, grade: { ...B.env.grade, ...GRADE }, palette: 'workshop', areas: [], bloom: { halo: 0 }, lights: { dither: 0.02, wobble: 0.12 } }));   // a calm wobble: the room's walls are big flat faces, a strong one stains them

// ---- the art ------------------------------------------------------------------------------------------------------
/** @param {any} ctx @param {string} plane @returns {[any, number]} the layer's px and its z */
function layerOf(ctx, plane) {
  const layer = B.layerOf[plane];
  return [ctx.layers[layer], ctx.defs[layer].z];
}

/** The room's wall (drawn on the play layer, at its back): block courses, a wainscot, a conduit, a pegboard of tools, pinned drawings, the owner's old sign. */
const wallStage = {
  name: 'ws:wall', paint(/** @type {any} */ ctx) {
    // on the play layer, behind everything else on it: the lamps light the wall directly (a room's wall is too
    // near to scroll apart from the bench, and a plane behind the play plane only takes light as a spill)
    const [pb, zp] = layerOf(ctx, 'play'), z = zp + 0.04, sd = B.seed + 11, w = pb.w, h = pb.h;
    const xs = (/** @type {number} */ f) => Math.round(f * w), ys = (/** @type {number} */ f) => Math.round(f * h);
    const all = shapeRect(0, 0, w, h);
    paintSurface(pb, all, formRelief({ shape: all, round: 0 }), { ramp: CONC, body: 1, pattern: patternOf('courses', { cell: [px(22), px(9)], seed: sd }), vary: 0.2, wear: { amount: 0.08 }, occ: 0, seed: sd }, { z, ztest: false });
    // a painted wainscot to hand height, its top rail
    paintSurface(pb, shapeRect(0, ys(0.64), w, h - ys(0.64)), formFlat(), { ramp: PLY, body: 1, pattern: patternOf('boards', { cell: [px(9), px(80)], seed: sd + 1 }), vary: 0.25, wear: { amount: 0.12 }, occ: 0, seed: sd + 1 }, { z: z - 0.002, ztest: false });
    paintSurface(pb, shapeRect(0, FLOOR - px(5), w, px(5)), formPlane({ pitch: 20 }), { ramp: PLY, body: 0, occ: 0 }, { z: z - 0.004, ztest: false });
    paintSurface(pb, shapeRect(0, ys(0.64) - 2, w, 2), formPlane({ pitch: 55 }), { ramp: CONC, body: 3, occ: 0 }, { z: z - 0.004, ztest: false });
    stains(pb, 0, w, ys(0.1), px(30), sd + 2, z - 0.004);          // the ceiling leaks
    // a conduit along the wall, boxes where it turns down to the bench and the door
    paintSurface(pb, shapeRect(0, ys(0.56), w, 2), formRound({ of: 'cylinderX', box: [0, ys(0.56), w, 2] }), { ramp: METAL, body: 2, occ: 0 }, { z: z - 0.006, ztest: false });
    for (const f of [0.2, 0.44, 0.83]) paintSurface(pb, shapeRect(xs(f), ys(0.56) - 3, px(7), px(8)), formRelief({ shape: shapeRect(xs(f), ys(0.56) - 3, px(7), px(8)), round: 1 }), { ramp: METAL, body: 2, occ: 0 }, { z: z - 0.008, ztest: false });
    // the pegboard over the bench: a hole every 4 px, tools hung on it as silhouettes
    const pbx = xs(0.18), pby = ys(0.22), pbw = xs(0.2), pbh = ys(0.24);
    const board = shapeFn(pbx, pby, pbw, pbh, (x, y) => ((x - pbx) % 4 === 2 && (y - pby) % 4 === 2 ? 0 : 1));
    paintSurface(pb, shapeRect(pbx, pby, pbw, pbh), formFlat(), { ramp: PLY, body: 0, occ: 0 }, { z: z - 0.006, ztest: false });
    paintSurface(pb, board, formFlat(), { ramp: PLY, body: 1, vary: 0.1, occ: 0, seed: sd }, { z: z - 0.008, ztest: false });
    /** @type {number[][]} */ const tools = [], wire = [];
    const tx = (/** @type {number} */ f) => pbx + Math.round(f * pbw), ty = (/** @type {number} */ f) => pby + Math.round(f * pbh);
    line(tools, tx(0.08), ty(0.12), tx(0.08), ty(0.62)); line(tools, tx(0.08) - 2, ty(0.12), tx(0.08) + 2, ty(0.12));                        // a screwdriver
    line(tools, tx(0.2), ty(0.1), tx(0.17), ty(0.55)); line(tools, tx(0.2), ty(0.1), tx(0.24), ty(0.55));                                     // pliers
    line(tools, tx(0.33), ty(0.1), tx(0.33), ty(0.7)); line(tools, tx(0.3), ty(0.12), tx(0.37), ty(0.12)); line(tools, tx(0.3), ty(0.13), tx(0.37), ty(0.13));   // a hammer
    line(tools, tx(0.46), ty(0.12), tx(0.46), ty(0.5)); line(tools, tx(0.43), ty(0.5), tx(0.49), ty(0.5)); line(tools, tx(0.43), ty(0.5), tx(0.46), ty(0.65)); line(tools, tx(0.49), ty(0.5), tx(0.46), ty(0.65));   // a torch for bending glass
    stroke(pb, tools, METAL, 3, z - 0.01);
    for (let k = 0; k < 3; k++) { const cx = tx(0.62 + k * 0.12), cy = ty(0.3); for (let a = 0; a < 24; a++) { const t = (a / 24) * 6.283, t2 = ((a + 1) / 24) * 6.283, r = px(6) - k; line(wire, cx + Math.cos(t) * r, cy + Math.sin(t) * r * 1.3, cx + Math.cos(t2) * r, cy + Math.sin(t2) * r * 1.3); } }
    stroke(pb, wire, RUST, 3, z - 0.01);                                                                                                       // coils of wire
    // drawings of signs pinned up, a little crooked: pale paper, the glyphs in pencil
    for (let k = 0; k < 4; k++) {
      const px0 = xs(0.43 + k * 0.035 + (k > 1 ? 0.02 : 0)), py0 = ys(0.24 + (k % 2) * 0.1), pw = px(16), ph = px(20), tilt = (k % 2 ? 1 : -1) * 0.12;
      const paper = shapeFn(px0 - 3, py0 - 3, pw + 6, ph + 6, (x, y) => { const u = x - px0 - (y - py0) * tilt, v = y - py0 + (x - px0) * tilt * 0.5; return u >= 0 && u < pw && v >= 0 && v < ph ? 1 : 0; });
      paintSurface(pb, paper, formFlat(), { ramp: PAPER, body: 2, occ: 0 }, { z: z - 0.006, ztest: false });
      /** @type {number[][]} */ const pen = [];
      for (let s = 0; s < 3; s++) { const y = py0 + px(4) + s * px(5), a = px0 + px(3) + Math.round(hash2(k, s, sd) * px(5)); line(pen, a, y, a + px(5) + Math.round(hash2(s, k, sd) * px(4)), y + (s === 1 ? px(3) : 0)); }
      stroke(pb, pen, PAPER, 0, z - 0.008);
      paintSurface(pb, shapeRect(px0 + (pw >> 1), py0 - 1, 1, 1), formFlat(), { ramp: NEON.pink, body: 1, occ: 0 }, { z: z - 0.01, ztest: false });
    }
    // the owner's old sign, dead on the wall: violet tubes gone grey on a plate, hung on two chains
    const ox = xs(0.6), oy = ys(0.17), ow = xs(0.2), oh = ys(0.13);
    paintSurface(pb, shapeRect(ox, oy, ow, oh), formRelief({ shape: shapeRect(ox, oy, ow, oh), round: 2 }), { ramp: METAL, body: 1, occ: 0, light: { gloss: 0.4 } }, { z: z - 0.006, ztest: false });
    /** @type {number[][]} */ const tube = [], chain = [];
    for (let k = 0; k < 5; k++) {
      const gx = ox + px(6) + k * Math.round((ow - px(12)) / 5), gy = oy + px(5), gw = Math.round((ow - px(12)) / 5) - px(4), gh = oh - px(10);
      const kind = Math.floor(hash2(k, 1, sd) * 4);
      line(tube, gx, gy, gx, gy + gh); line(tube, gx, gy + (kind & 1 ? 0 : gh), gx + gw, gy + (kind & 1 ? 0 : gh));
      if (kind & 2) line(tube, gx + gw, gy, gx + gw, gy + gh); else line(tube, gx, gy + (gh >> 1), gx + gw, gy + (gh >> 1));
    }
    stroke(pb, tube, NEON.violet, 1, z - 0.01);
    line(chain, ox + px(4), oy, ox + px(10), ys(0.1)); line(chain, ox + ow - px(4), oy, ox + ow - px(10), ys(0.1));
    stroke(pb, chain, METAL, 2, z - 0.008);
    stains(pb, ox + 2, ox + ow - 2, oy + oh, px(12), sd + 5, z - 0.004, RUST, 1);
  },
};

/** The ceiling: a low slab with joists, a pipe run, cables that sag between them, a dead bulb on its cord. */
const ceilingStage = {
  name: 'ws:ceiling', paint(/** @type {any} */ ctx) {
    const [pb, z] = layerOf(ctx, 'play'), sd = B.seed + 21, w = pb.w, ch = Math.round(0.1 * pb.h);
    paintSurface(pb, shapeRect(0, 0, w, ch), formFlat(), { ramp: CONC, body: 0, pattern: patternOf('panels', { cell: [px(60), ch], seed: sd }), vary: 0.15, occ: 0, seed: sd }, { z, ztest: false });
    for (let x = px(30); x < w; x += px(96)) paintSurface(pb, shapeRect(x, ch, px(10), px(5)), formRelief({ shape: shapeRect(x, ch, px(10), px(5)), round: 1 }), { ramp: CONC, body: 1, occ: 0 }, { z: z - 0.002, ztest: false });
    paintSurface(pb, shapeRect(0, ch + px(7), w, 3), formRound({ of: 'cylinderX', box: [0, ch + px(7), w, 3] }), { ramp: METAL, body: 2, occ: 0, light: { gloss: 0.5 } }, { z: z - 0.004, ztest: false });
    /** @type {number[][]} */ const cab = [];
    for (let x = px(30); x + px(96) < w; x += px(96)) sag(cab, x + px(5), ch + px(4), x + px(101), ch + px(4), px(8) + Math.round(hash2(x, 1, sd) * px(8)));
    // the dead bulb over the middle of the room
    const bx = X(0.7);
    line(cab, bx, ch + px(10), bx, ch + px(34));
    stroke(pb, cab, BAG, 1, z - 0.006);
    paintSurface(pb, shapeRect(bx - 2, ch + px(34), 5, px(6)), formRound({ of: 'sphere', box: [bx - 2, ch + px(34), 5, px(6)], bands: 3 }), { ramp: GLASS, body: 2, occ: 0, light: { gloss: 0.8 } }, { z: z - 0.008, ztest: false });
  },
};

/** The bench and everything on it: the half-made sign, the lamp, a cold cup, a loose tube; the chair pushed back. */
const benchStage = {
  name: 'ws:bench', paint(/** @type {any} */ ctx) {
    const [pb, z] = layerOf(ctx, 'play'), sd = B.seed + 31;
    const bx0 = X(0.17), bx1 = X(0.43), top = Math.round(0.6 * pb.h);
    // legs, a low shelf with crates, the top (its surface faces up and catches the lamp)
    for (const lx of [bx0 + 2, bx1 - 5]) paintSurface(pb, shapeRect(lx, top, 3, FLOOR - top), formRound({ of: 'cylinder', box: [lx, top, 3, FLOOR - top] }), { ramp: METAL, body: 2, occ: 0 }, { z, ztest: false });
    paintSurface(pb, shapeRect(bx0 + 2, FLOOR - px(16), bx1 - bx0 - 4, 2), formPlane({ pitch: 60 }), { ramp: PLY, body: 2, occ: 0 }, { z, ztest: false });
    for (let k = 0; k < 3; k++) { const cx = bx0 + px(10) + k * px(26), cw = px(18) + (k % 2) * 3, chh = px(11) - k; paintSurface(pb, shapeRect(cx, FLOOR - px(16) - chh, cw, chh), formRelief({ shape: shapeRect(cx, FLOOR - px(16) - chh, cw, chh), round: 1 }), { ramp: PLY, body: 1 + (k % 2), pattern: patternOf('boards', { cell: [cw, 3], seed: sd + k }), occ: 0, seed: sd + k }, { z: z - 0.002, ztest: false }); }
    paintSurface(pb, shapeRect(bx0, top, bx1 - bx0, 3), formPlane({ pitch: 70 }), { ramp: PLY, body: 3, pattern: patternOf('boards', { cell: [px(40), 3], seed: sd }), vary: 0.2, occ: 0, seed: sd, light: { receive: 1 } }, { z: z - 0.004, ztest: false });
    paintSurface(pb, shapeRect(bx0, top + 3, bx1 - bx0, 3), formFlat(), { ramp: PLY, body: 1, occ: 0 }, { z: z - 0.004, ztest: false });
    // the half-made sign on its frame: a plate, a border tube, five glyph slots: the first two bent and lit, the
    // third bent and dark, two still empty with their pencil marks; the transformer and its cable
    const sx = X(0.21), sw = X(0.33) - sx, sy = Math.round(0.43 * pb.h), sh = top - sy - 1;
    paintSurface(pb, shapeRect(sx, sy, sw, sh), formRelief({ shape: shapeRect(sx, sy, sw, sh), round: 2 }), { ramp: METAL, body: 1, occ: 0 }, { z: z - 0.01, ztest: false });
    /** @type {number[][]} */ const lit = [], dark = [], pencil = [];
    const g = Math.floor((sw - 10) / 5), gy = sy + 5, gh = sh - 10;
    for (let k = 0; k < 5; k++) {
      const gx = sx + 5 + k * g, gw = g - 4, kind = Math.floor(hash2(k, 3, sd) * 4), into = k < 2 ? lit : k < 3 ? dark : pencil;
      line(into, gx, gy, gx, gy + gh);
      line(into, gx, gy + (kind & 1 ? 0 : gh), gx + gw, gy + (kind & 1 ? 0 : gh));
      if (kind & 2) line(into, gx + gw, gy, gx + gw, gy + (gh >> 1)); else line(into, gx, gy + (gh >> 1), gx + gw, gy + (gh >> 1));
    }
    line(lit, sx + 2, sy + 2, sx + 2 + 2 * g, sy + 2);                                  // the border, as far as it got
    line(dark, sx + 3 + 2 * g, sy + 2, sx + sw - 3, sy + 2);
    stroke(pb, pencil, PAPER, 1, z - 0.012);
    stroke(pb, dark, NEON.pink, 0, z - 0.012);
    if (lit.length) paintSurface(pb, shapeFromPts(lit), formFlat(), { ramp: NEON.pink, body: 2, emis: 104, occ: 0 }, { z: z - 0.014, ztest: false });
    paintSurface(pb, shapeRect(sx + sw + 2, top - px(7), px(9), px(7)), formRelief({ shape: shapeRect(sx + sw + 2, top - px(7), px(9), px(7)), round: 1 }), { ramp: METAL, body: 2, occ: 0 }, { z: z - 0.01, ztest: false });
    /** @type {number[][]} */ const cab = [], loose = [], arm = [];
    sag(cab, sx + sw, sy + sh - 3, sx + sw + 3, top - px(4), 2);
    sag(cab, sx + sw + px(9), top - 2, bx1 + px(4), FLOOR - 2, px(8));                   // down off the bench to the floor
    stroke(pb, cab, BAG, 1, z - 0.012);
    // a tube still to bend, lying on the bench; a cup gone cold
    line(loose, sx - px(14), top - 1, sx - px(2), top - 2); line(loose, sx - px(2), top - 2, sx, top - px(5));
    stroke(pb, loose, GLASS, 3, z - 0.012);
    const cx = X(0.36);
    paintSurface(pb, shapeRect(cx, top - px(6), px(5), px(6)), formRound({ of: 'cylinder', box: [cx, top - px(6), px(5), px(6)], bands: 3 }), { ramp: PAPER, body: 2, occ: 0, light: { gloss: 0.4 } }, { z: z - 0.012, ztest: false });
    paintSurface(pb, shapeRect(cx + px(5), top - px(5), 2, px(3)), formFlat(), { ramp: PAPER, body: 1, occ: 0 }, { z: z - 0.012, ztest: false });
    paintSurface(pb, shapeRect(cx + 1, top - px(6), px(5) - 2, 1), formFlat(), { ramp: RUST, body: 0, occ: 0 }, { z: z - 0.014, ztest: false });
    // the work lamp: a base clamped to the bench, two arm segments, a shade that keeps its light pointing down
    const lb = X(0.415), le = [X(0.385), Math.round(0.5 * pb.h)], lh = [X(0.405), Math.round(0.455 * pb.h)];
    line(arm, lb, top - 1, le[0], le[1]); line(arm, lb + 1, top - 1, le[0] + 1, le[1]);
    line(arm, le[0], le[1], lh[0], lh[1]); line(arm, le[0] + 1, le[1], lh[0] + 1, lh[1]);
    stroke(pb, arm, METAL, 3, z - 0.016);
    paintSurface(pb, shapeRect(lb - 3, top - 2, 7, 2), formFlat(), { ramp: METAL, body: 2, occ: 0 }, { z: z - 0.016, ztest: false });
    const shade = shapeFn(lh[0] - 5, lh[1] - 2, 11, 6, (x, y) => { const v = y - lh[1] + 2, half = 1.5 + v * 0.8; return Math.abs(x - lh[0]) <= half ? 1 : 0; });
    paintSurface(pb, shade, formRound({ of: 'cone', box: [lh[0] - 5, lh[1] - 2, 11, 6], bands: 3 }), { ramp: METAL, body: 2, occ: 255, light: { gloss: 0.6 } }, { z: z - 0.018, ztest: false });
    paintSurface(pb, shapeRect(lh[0] - 2, lh[1] + 4, 5, 1), formFlat(), { ramp: WARM, body: 3, emis: 118, occ: 0 }, { z: z - 0.02, ztest: false });
    // the chair: pushed back from the bench, turned a little toward the door
    const cx0 = X(0.285), seat = Math.round(0.73 * pb.h);
    /** @type {number[][]} */ const chair = [];
    line(chair, cx0, seat, cx0 + px(15), seat); line(chair, cx0, seat + 1, cx0 + px(15), seat + 1);
    line(chair, cx0 + 1, seat, cx0 - 1, Math.round(0.58 * pb.h)); line(chair, cx0 + 2, seat, cx0, Math.round(0.58 * pb.h));
    line(chair, cx0 - 2, Math.round(0.6 * pb.h), cx0 + 3, Math.round(0.6 * pb.h) + 1); line(chair, cx0 - 2, Math.round(0.6 * pb.h) + 1, cx0 + 3, Math.round(0.6 * pb.h) + 2);
    line(chair, cx0 + 1, seat + 2, cx0 - 1, FLOOR - 1); line(chair, cx0 + px(14), seat + 2, cx0 + px(16), FLOOR - 1);
    line(chair, cx0 + px(4), seat + 2, cx0 + px(5), FLOOR - 1); line(chair, cx0 + px(11), seat + 2, cx0 + px(10), FLOOR - 1);
    stroke(pb, chair, METAL, 2, z - 0.03);
    paintSurface(pb, shapeRect(cx0 + 1, seat - 2, px(14), 2), formPlane({ pitch: 70 }), { ramp: PLY, body: 2, occ: 0 }, { z: z - 0.032, ztest: false });
  },
};
/** @param {number[][]} pts */
function shapeFromPts(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const on = new Set();
  for (const [x, y] of pts) { on.add(x * 4096 + y); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return shapeFn(x0, y0, x1 - x0 + 1, y1 - y0 + 1, (x, y) => (on.has(x * 4096 + y) ? 1 : 0));
}

/** The shelf unit: uprights, four boards, the stock of a sign shop (boxes, spools, glass rods, a jar, a dead monitor). */
const shelfStage = {
  name: 'ws:shelf', paint(/** @type {any} */ ctx) {
    const [pb, z] = layerOf(ctx, 'play'), sd = B.seed + 41;
    const x0 = X(0.5), x1 = X(0.63), y0 = Math.round(0.3 * pb.h);
    for (const ux of [x0, x1 - 3]) paintSurface(pb, shapeRect(ux, y0, 3, FLOOR - y0), formFlat(), { ramp: METAL, body: 2, occ: 0 }, { z, ztest: false });
    const rows = 4, gap = Math.floor((FLOOR - y0 - 4) / rows);
    for (let r = 0; r < rows; r++) {
      const sy = y0 + 4 + r * gap + gap - 3;
      paintSurface(pb, shapeRect(x0, sy, x1 - x0, 3), formPlane({ pitch: 60 }), { ramp: PLY, body: 2, occ: 0 }, { z: z - 0.002, ztest: false });
      let x = x0 + 4;
      while (x < x1 - 8) {
        const h = hash2(r, x, sd), w = 6 + Math.floor(hash2(x, r, sd + 1) * 12), ih = Math.min(gap - 6, 6 + Math.floor(hash2(x, r, sd + 2) * (gap - 8)));
        if (x + w > x1 - 4) break;
        const bs = shapeRect(x, sy - ih, w, ih);
        if (h < 0.35) paintSurface(pb, bs, formRelief({ shape: bs, round: 1 }), { ramp: PLY, body: 1 + (x % 2), pattern: patternOf('boards', { cell: [w, 4], seed: x }), occ: 0, seed: x }, { z: z - 0.004, ztest: false });
        else if (h < 0.55) paintSurface(pb, shapeRect(x, sy - Math.min(ih, w), Math.min(ih, w), Math.min(ih, w)), formRound({ of: 'sphere', box: [x, sy - Math.min(ih, w), Math.min(ih, w), Math.min(ih, w)], bands: 3 }), { ramp: RUST, body: 2, occ: 0 }, { z: z - 0.004, ztest: false });
        else if (h < 0.75) { /** @type {number[][]} */ const rods = []; for (let k = 0; k < Math.min(5, w >> 1); k++) line(rods, x + k * 2, sy - 1, x + k * 2 + 1, sy - ih); stroke(pb, rods, GLASS, 3, z - 0.004); }
        else if (h < 0.85) paintSurface(pb, bs, formRound({ of: 'cylinder', box: [x, sy - ih, w, ih], bands: 3 }), { ramp: GLASS, body: 2, occ: 0, light: { gloss: 0.8 } }, { z: z - 0.004, ztest: false });
        else { paintSurface(pb, bs, formRelief({ shape: bs, round: 1 }), { ramp: METAL, body: 1, occ: 0 }, { z: z - 0.004, ztest: false }); paintSurface(pb, shapeRect(x + 1, sy - ih + 1, w - 2, ih - 3), formFlat(), { ramp: GLASS, body: 1, occ: 0, light: { gloss: 0.8 } }, { z: z - 0.006, ztest: false }); }
        x += w + 2 + Math.floor(hash2(x, 9, sd) * 4);
      }
    }
  },
};

/** The answering machine on its side table, the door ajar on the street, the fore post. */
const roomStage = {
  name: 'ws:room', paint(/** @type {any} */ ctx) {
    const [pb, z] = layerOf(ctx, 'play'), sd = B.seed + 51;
    // the side table and the machine (its light is drawn live: it blinks)
    const tx = X(0.035), tw = px(30), ty = Math.round(0.74 * pb.h);
    paintSurface(pb, shapeRect(tx, ty, tw, 3), formPlane({ pitch: 60 }), { ramp: PLY, body: 2, occ: 0 }, { z, ztest: false });
    for (const lx of [tx + 2, tx + tw - 4]) paintSurface(pb, shapeRect(lx, ty + 3, 2, FLOOR - ty - 3), formFlat(), { ramp: PLY, body: 1, occ: 0 }, { z, ztest: false });
    const mx = tx + px(5), mw = px(18), mh = px(7);
    paintSurface(pb, shapeRect(mx, ty - mh, mw, mh), formRelief({ shape: shapeRect(mx, ty - mh, mw, mh), round: 1 }), { ramp: METAL, body: 2, occ: 0, light: { gloss: 0.4 } }, { z: z - 0.004, ztest: false });
    paintSurface(pb, shapeRect(mx + 2, ty - mh + 2, px(8), px(3)), formFlat(), { ramp: GLASS, body: 1, occ: 0, light: { gloss: 0.8 } }, { z: z - 0.006, ztest: false });
    /** @type {number[][]} */ const cord = [];
    sag(cord, mx + mw, ty - 2, X(0.2), Math.round(0.56 * pb.h) + 4, px(16));
    stroke(pb, cord, BAG, 1, z - 0.006);
    // the door: a frame, the slab ajar, a gap of the street's violet, a dead exit box over it
    const dx = X(0.86), dw = X(0.93) - dx, dy = Math.round(0.42 * pb.h);
    paintSurface(pb, shapeRect(dx - 3, dy - 3, dw + 6, FLOOR - dy + 3), formRelief({ shape: shapeRect(dx - 3, dy - 3, dw + 6, FLOOR - dy + 3), round: 2 }), { ramp: CONC, body: 3, occ: 0 }, { z, ztest: false });
    paintSurface(pb, shapeRect(dx, dy, dw, FLOOR - dy), formFlat(), { ramp: NEON.violet, body: 1, emis: 84, occ: 0 }, { z: z - 0.002, ztest: false });
    const gap = px(6);
    paintSurface(pb, shapeRect(dx + gap, dy, dw - gap, FLOOR - dy), formPlane({ yaw: 25 }), { ramp: METAL, body: 3, pattern: patternOf('panels', { cell: [dw, px(22)], seed: sd }), wear: { amount: 0.15 }, occ: 0, seed: sd }, { z: z - 0.004, ztest: false });
    paintSurface(pb, shapeRect(dx + gap + 2, Math.round(0.66 * pb.h), 2, px(4)), formFlat(), { ramp: METAL, body: 3, occ: 0 }, { z: z - 0.006, ztest: false });
    paintSurface(pb, shapeRect(dx + (dw >> 1) - px(8), dy - px(14), px(16), px(6)), formRelief({ shape: shapeRect(dx + (dw >> 1) - px(8), dy - px(14), px(16), px(6)), round: 1 }), { ramp: GLASS, body: 2, occ: 0 }, { z: z - 0.004, ztest: false });
    stains(pb, dx, dx + dw, FLOOR - px(3), 0, sd, z - 0.006, NEON.violet, 1);
  },
};

/** The fore post: a steel column in front of everything, bolted plates, one cable looped round it. */
const foreStage = {
  name: 'ws:fore', paint(/** @type {any} */ ctx) {
    const s = plan.shapes.find((/** @type {any} */ q) => q.id === 'post');
    const [pb, z] = layerOf(ctx, 'fore'), sd = B.seed + 61;
    const x0 = Math.round(s.shape.box[0] * pb.w), w = Math.max(px(12), Math.round(s.shape.box[2] * pb.w));
    paintSurface(pb, shapeRect(x0, 0, w, pb.h), formRound({ of: 'cylinder', box: [x0, 0, w, pb.h], bands: 3 }), { ramp: FORE, body: 1, occ: OCC_CAST, seed: sd }, { z, ztest: false });
    for (const f of [0.18, 0.7]) paintSurface(pb, shapeRect(x0 - 2, Math.round(f * pb.h), w + 4, px(6)), formFlat(), { ramp: FORE, body: 2, occ: OCC_CAST }, { z: z - 0.002, ztest: false });
    /** @type {number[][]} */ const c = [];
    sag(c, x0 - px(30), Math.round(0.12 * pb.h), x0, Math.round(0.3 * pb.h), px(16));
    sag(c, x0 + w, Math.round(0.3 * pb.h), x0 + w + px(40), Math.round(0.08 * pb.h), px(20));
    stroke(pb, c, FORE, 2, z - 0.002);
  },
};

/** The floor from the grid's tiles: damp polished concrete that mirrors, a lit top edge. */
const ground = {
  name: 'ground', paint(/** @type {any} */ ctx) {
    const P = ctx.layers.surface, s = ctx.surface, seed = ctx.seed;
    const body = shapeMask(s.solid, s.w, s.h), crust = shapeFn(0, 0, s.w, s.h, (x, y) => (s.solid[y * s.w + x] && s.up[y * s.w + x] <= 2 ? 1 : 0));
    paintSurface(P, body, formRelief({ surface: s, round: px(8), bumps: [[0.015 / S.k, S.len(9)]], seed }),
      { ramp: GROUND, body: GBODY, pattern: patternOf('tiles', { cell: [px(30), px(10)], seed: seed + 1 }), vary: 0.15, wear: 0.2, occ: 255, seed: seed + 1, light: { reflect: 0.4, receive: 0.8, gloss: 0.7 } }, { z: Z.SURFACE });
    paintSurface(P, crust, formPlane({ pitch: 60 }), { ramp: GROUND, body: Math.min(GROUND.length - 1, GBODY + 2), occ: 255, light: { reflect: 0.45, receive: 0.8, gloss: 0.8 } }, { z: Z.SURFACE, ztest: false });
  },
};

// ---- the scene ------------------------------------------------------------------------------------------------------
const HERO = createRobotHero({ seed: B.seed });
const END = Math.ceil(HERO.H / 2);
const MAP = createTilemap(GRID, { inset: END });
const IDLE = createVirtualInput(['left', 'right', 'up', 'down', 'jump']);
const WALK = { RUN_MAX: 64 };
/** the tube switching on: the first thing the game shows (once per run). Ticks of the start-up; the starter's blinks
 *  as [from, to) tick spans with the tube on; from RISE the glow climbs to full by BOOT. The tube's brightness is
 *  the robot's strength all game long (the guard spends it), so it is shown before anything else. */
const BOOT = 150, BLINKS = [[24, 27], [38, 40], [52, 58], [66, 70]], RISE = 80;
/** after the tube: the answering machine plays the owner's one message (its blinking light stops), and the robot
 *  stands still until the line is out (ticks) */
const TALK = 120;
let booted = false;
const STILL = { down: () => false, pressed: () => false, buffered: () => false, consume: () => {}, axisX: () => 0, axisY: () => 0, actions: [] };
/** the lamp's light and where its dust hangs: under the shade, down to the bench */
const LAMP = { x: X(0.405), y: Math.round(0.47 * H), bench: Math.round(0.6 * H) };
/** walk through here and the street begins */
const DOOR_X = X(0.875);

/** the first standing place at or after column x @param {number} x */
function standAt(x) {
  for (let e = (END >> 3) + 1, tx = Math.max(e, Math.min(GRID.w - 1 - e, x >> 3)); tx < GRID.w - e; tx++)
    for (let ty = 1; ty < GRID.h; ty++) if (GRID.kinds[ty * GRID.w + tx] === 1 && GRID.kinds[(ty - 1) * GRID.w + tx] === 0) return [tx * 8 + 4, ty * 8];
  return [x, GRID.pxH - 8];
}

/**
 * The workshop scene. `next`: the scene the door leads to.
 * @param {string} next @returns {(app: any) => any}
 */
export function workshopScene(next) {
  return (/** @type {any} */ app, /** @type {any} */ data) => {
    const back = data?.from === next;   // back from the street: in by the door, facing into the room
    const baked = bakeScene({ grid: GRID, layers: B.stack.layers, stages: [ground, wallStage, ceilingStage, shelfStage, roomStage, benchStage, foreStage], view: [W, H], size: B.size, seed: B.seed });
    const seed = app.seed, demo = !!app.param('demo', false), [sx, sy] = standAt(back ? DOOR_X - px(30) : X(plan.start[0]));
    const cam = createCamera({ viewW: W, viewH: H, seed });
    /** @type {any} */ const sim = { leaving: false };
    sim.reset = () => {
      sim.world = createMoverWorld(MAP);
      sim.ctl = createPlatformer(sim.world, sx - 4, sy - 16, { feel: WALK, onEvent: (/** @type {string} */ t, /** @type {any} */ e) => app.events.emit(t, e) });
      sim.dash = createDash(sim.ctl);
      sim.pilot = createPilot(sim.ctl, [{ to: DOOR_X + 8 }]);
      if (back) { sim.ctl.facing = -1; sim.ctl.anim.facing = -1; }
      HERO.reset(sim.ctl.anim.x, sim.ctl.anim.y, back ? -1 : 1);
      sim.boot = back || demo || (booted && !data?.fresh) ? BOOT + TALK : 0;   // the start-up plays on the first entry, and on every 시작 from the title
      sim.heard = sim.boot > 0;   // the message has been played: the machine's light is out
      sim.note = createNote('마지막 작업.\n미완료.', LAMP.x - 50, LAMP.bench - 8, 34);   // the owner's work sheet on the bench, left of the lamp (never over its light)
      booted = true;
      sim.wind = createWind({ x: 0, gust: 0, seed });
      ENV.areas.length = 0;
      sim.ps = createParticles({ capacity: 128, seed });
      sim.em = defineEmitters(sim.ps, { sparks: { colors: [0xffffff, TUBE[2], TUBE[1]] } });
      sim.col = createCollider({ tilemap: MAP });
      sim.life = createLife({ wind: sim.wind, particles: sim.ps, events: app.events, collider: sim.col, view: [W, H], seed, layers: B.stack });
      const models = ['steady', 'neon', 'steady'], soft = [true, true, true], gain = [1.2, 0.3, 0.45];
      for (const [i, l] of B.lamps.entries()) {
        sim.life.add(createLamp({ x: l.x, y: l.y, color: hexToLinear(plan.light.lamps[i].color), intensity: gain[i], soft: soft[i], radius: l.radius, model: models[i], important: i === 0, name: `ws-lamp${i + 1}`, seed: seed + i }));
      }
      // the one effect of this place: dust that turns in the work lamp's light, and only there
      sim.amb = sim.life.add(createAmbience(sim.ps, [{ source: 'shaft', x: LAMP.x, w: px(30), y0: LAMP.y + 2, y1: LAMP.bench - 2, emit: MOTES, rate: 9, mask: px(8) }]));
      const gTop = Math.round(plan.light.mirrors[0].line * GRID.pxH);
      sim.refl = sim.life.add(createReflection({ axis: 'y', line: gTop, x: 0, y: gTop, w: GRID.pxW, h: GRID.pxH - gTop, src: [Z.FRONT, Z.WALL], row: 2, jitter: 1, gap: 0.3, fade: 0.6, stretch: 1.4, seed }));
      cam.setScene({ pxW: GRID.pxW, pxH: GRID.pxH });
      cam.snap(sim.ctl.body);
      sim.leaving = false;
    };
    sim.step = (/** @type {number} */ dt, /** @type {any} */ input) => {
      sim.world.update(dt);
      if (demo) sim.pilot.update(dt);
      const booting = sim.boot < BOOT + TALK;
      sim.ctl.update(dt, sim.dash.update(booting ? STILL : demo ? sim.pilot.input : input, sim.ctl.anim));
      if (booting) {   // dark, a few starter blinks, then the glow climbs
        const t = sim.boot++;
        if (t === 0) sound.play('tube_boot');
        HERO.act.energy = t >= RISE ? Math.min(1, (t - RISE) / (BOOT - RISE - 10)) : BLINKS.some(([a, b]) => t >= a && t < b) ? 0.7 : 0;
        if (t === BOOT - 10) { say('이 불빛만은 꺼지지 않게 해 줘.', { sfx: 'tape', hold: 3.4 }); sim.heard = true; }
        if (t === RISE) sim.ps.burst(sim.em.sparks, Math.round(sim.ctl.anim.x + 6), Math.round(sim.ctl.anim.y - 14), 6);
      }
      HERO.update(dt, sim.ctl.anim, sim.wind.sample, sim.dash.k);
      sim.note.update(sim.ctl.anim.x);
      sim.life.actor(sim.ctl.body, sim.ctl.anim.vx, sim.ctl.anim.vy);
      sim.life.update(dt, cam);
      sim.ps.update(dt, sim.col, sim.wind.sample);
      cam.update(dt, sim.ctl.body);
      if (!sim.leaving && next && sim.ctl.anim.x >= DOOR_X && sim.ctl.anim.vx > 0) { sim.leaving = true; app.switchTo(next, { from: 'workshop' }); }
    };
    sim.reset();
    // the answering machine's light: on half a second, off one and a half (a message is waiting)
    const LED = { x: X(0.035) + px(5) + px(14), y: Math.round(0.74 * H) - px(7) + 2 };
    return {
      camera: cam,
      enter() { sound.ambience('workshop'); app.renderer.setEnvironment(ENV); app.renderer.preloadPalette('workshop'); app.setLayers(baked); },
      update(/** @type {number} */ dt) { sim.step(dt, app.input); },
      time(/** @type {number} */ t) { sim.reset(); for (let i = 0, n = Math.round(t / STEP); i < n; i++) sim.step(STEP, IDLE); },
      render(/** @type {any} */ r) {
        sim.life.draw(r.batch, 0, r.camera);
        if (!sim.heard && app.sceneTick % 120 < 30) { r.batch.style({ z: Z.FRONT, occ: 0, emis: 120, emisGI: 0, outline: null, shade: 'flat' }); r.batch.rect(LED.x, LED.y, 2, 1, NEON.amber[2]); }
        HERO.draw(r);
        sim.note.draw(r.batch);
        sim.life.draw(r.batch, 1);
        for (const l of B.lamps) sim.refl.light(l.x, l.y, l.color, l.radius);
        sim.ps.drawInto(r.batch, r.fx, sim.amb.styles);
        sim.life.drawFx(r.fx);
        sim.life.lights(r);
        sim.life.areas(ENV);
      },
      drawUi(/** @type {any} */ ui) { drawSubtitle(ui, W, H); },
      inspect() { const A = sim.ctl.anim; return { scene: 'workshop', motes: sim.ps.count, x: Math.round(A.x), y: Math.round(A.y), vx: Math.round(A.vx), state: A.state, pose: HERO.states.state, door: DOOR_X, leaving: sim.leaving, warnings: [...B.warnings, ...sim.life.warnings] }; },
      boxes() { const A = sim.ctl.anim; return [{ name: 'hero', role: 'figure', state: HERO.states.state, x: A.x - px(8), y: A.y - HERO.H - 2, w: px(16), h: HERO.H + 2 }]; },
    };
  };
}
