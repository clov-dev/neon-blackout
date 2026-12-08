// @ts-check
// NEON BLACKOUT — place 3: under the overpass (docs/기획서.md §5). The first place built for a fight.
//
// The road deck runs overhead, low and heavy: girders, rain stains, a guard rail up in the rain. In the middle the
// deck is broken through, rebar hanging out of the hole, and the rain comes down through it in one column with a
// cold light in it. Concrete piers stand in a row; water lies between them. Two more piers stand right in front of
// the camera: walk behind one and the hero is hidden. Someone lived here: a mattress, a shopping cart, an oil drum
// gone cold, a tarp strung from the deck. Behind the fence, beyond the piers, the city: the same towers, in the rain.
// The right end is a wall with a shutter jammed half up: walk into it and the apartment alley is behind it (docs
// place 4). The left end
// is the street.
//
// Same city, same materials (concrete, dead glass, a wet floor that mirrors, the four sign colours); what is this
// place's own: its silhouette (a low deck on piers), its lead colour (one cyan tube on a pier) and ONE effect: rain
// through the hole in the deck. The rain is the engine's weather with the deck in its collider: a drop with solid
// above it never falls, so it rains only through the hole (and out past the piers, on the far sheet).
import uplan from './underpass.plan.json' with { type: 'json' };
import {
  STEP, setFrame, withUrlEnv, bakeScene, blockoutScene, planGrid, Z, rampFrom, buildPalette, registerPalette,
  hexToLinear, hash2, shapeMask, shapeFn, shapeRect, formFlat, formPlane, formRelief, formRound, patternOf, paintSurface,
  createTilemap, createMoverWorld, createPlatformer, createPilot, createVirtualInput, createCamera, createWind, createLife,
  createLamp, createCollider, createParticles, createWeather, mixRamps, createReflection, shapeOf, formOf, materialOf, OCC_CAST,
} from './engine/pixelcore.js';
import { ART_RAMPS, CONC, GLASS, METAL, NEON, GRADE, towerStage } from './art.js';
import { SCENE_RAMPS, RUST, PLY, FORE, BAG, line, sag, stroke, stains } from './scene-art.js';
import { createDash } from './dash.js';
import { sound } from './sound.js';
import { drawUi as drawSubtitle } from './speech.js';
import { createCombat } from './combat.js';
import { createChalk, COMBAT_ROWS } from './hints.js';
import { createRobotHero, HERO_RAMPS, CLOAK, SHELL, LEGS, TUBE } from './hero.js';

const plan = /** @type {any} */ (uplan);
const [W, H] = plan.size, S = setFrame(W, H), px = S.px;
const isSlab = (/** @type {any} */ s) => s.plane === 'play' && s.material?.cast === 'slab';
/** the shapes the stages below draw themselves (the blockout paints the sky and the skyline) */
const OWN = new Set(['deck_l', 'deck_r', 'floor', 'endwall', 'pier_fore_a', 'pier_fore_b']);
const B = blockoutScene(plan, { view: [W, H], figures: false });
const ART = blockoutScene({ ...plan, shapes: plan.shapes.filter((/** @type {any} */ s) => !OWN.has(s.id)) }, { view: [W, H], figures: false, paint: { shapeOf, formOf, materialOf, paintSurface } });
const GRID = planGrid(plan, [W, H], { slopes: true });
const floorShape = plan.shapes.find((/** @type {any} */ s) => s.id === 'floor');
const GROUND = (floorShape && plan.palette.ramps[floorShape.material.ramp]) || CONC;
const GBODY = Math.min(GROUND.length - 2, Math.max(1, floorShape?.material.body ?? 2));
/** scene px from a share of the scene's width */
const X = (/** @type {number} */ f) => Math.round(f * GRID.pxW);

// where the grid put things (scene px): the deck's solid rows, the hole in it, the floor's top, the end wall
const solid = (/** @type {number} */ tx, /** @type {number} */ ty) => GRID.kinds[ty * GRID.w + tx] === 1;
let dt0 = 0; while (dt0 < GRID.h && !solid(1, dt0)) dt0++;
let dt1 = dt0; while (dt1 < GRID.h && solid(1, dt1)) dt1++;
const DECK = { top: dt0 * 8, bot: dt1 * 8 };
const mid = GRID.w >> 1;
let g0 = mid; while (g0 > 0 && !solid(g0 - 1, dt0)) g0--;
let g1 = mid; while (g1 < GRID.w && !solid(g1, dt0)) g1++;
const GAP = { x0: g0 * 8, x1: g1 * 8 };
let fl = dt1; while (fl < GRID.h && !solid(2, fl)) fl++;
const FLOOR = fl * 8;
let ew = GRID.w - 1; while (ew > 0 && solid(ew - 1, fl - 2)) ew--;
const ENDWALL = ew * 8;
/** the back piers (shares of the width) and the one that carries the tube */
const PIERS = [0.1, 0.38, 0.64, 0.9], TUBE_PIER = 2;

// ---- the palette ----------------------------------------------------------------------------------------------------
const LIGHT_COLORS = plan.light.lamps.map((/** @type {any} */ l) => hexToLinear(l.color));
const LIT = mixRamps([CONC, METAL, GLASS], [...LIGHT_COLORS, hexToLinear(TUBE[1])], { fill: 0.1 });
const LIT_HERO = mixRamps([CLOAK, SHELL, LEGS, RUST], [...LIGHT_COLORS, hexToLinear(TUBE[1])], { fill: 0.1 });
const RAIN = rampFrom([0x2a3048, 0x4a5878, 0x8090b8, 0xb8c8e8], 4);
registerPalette('underpass', buildPalette({ colors: B.colors, ramps: [...HERO_RAMPS, ...ART_RAMPS, ...SCENE_RAMPS, ...LIT, ...LIT_HERO, RAIN] }));
const ENV = withUrlEnv(B.stack.apply({ ...B.env, grade: { ...B.env.grade, ...GRADE }, palette: 'underpass', areas: [], bloom: { halo: 0 }, lights: { dither: 0.02, wobble: 0.12 } }));

// ---- the art --------------------------------------------------------------------------------------------------------
/** @param {any} ctx @param {string} plane @returns {[any, number]} the layer's px and its z */
function layerOf(ctx, plane) {
  const layer = B.layerOf[plane];
  return [ctx.layers[layer], ctx.defs[layer].z];
}

/** The floor from the grid's tiles (the deck and the end wall are solid too: those are drawn by their own stages). */
const ground = {
  name: 'ground', paint(/** @type {any} */ ctx) {
    const P = ctx.layers.surface, s = ctx.surface, seed = ctx.seed;
    const body = shapeFn(0, 0, s.w, s.h, (x, y) => (y >= FLOOR && s.solid[y * s.w + x] ? 1 : 0));
    const crust = shapeFn(0, 0, s.w, s.h, (x, y) => (y >= FLOOR && s.solid[y * s.w + x] && s.up[y * s.w + x] <= 2 ? 1 : 0));
    paintSurface(P, body, formRelief({ surface: s, round: px(8), bumps: [[0.015 / S.k, S.len(9)]], seed }),
      { ramp: GROUND, body: GBODY, pattern: patternOf('courses', { cell: [px(46), px(7)], seed: seed + 1 }), vary: 0.15, wear: 0.3, occ: 255, seed: seed + 1, light: { reflect: 0.45, receive: 0.8, gloss: 0.7 } }, { z: Z.SURFACE });
    paintSurface(P, crust, formPlane({ pitch: 60 }), { ramp: GROUND, body: Math.min(GROUND.length - 1, GBODY + 2), occ: 255, light: { reflect: 0.5, receive: 0.8, gloss: 0.8 } }, { z: Z.SURFACE, ztest: false });
    // water between the piers: a still, dark film on the floor's top that mirrors more than the concrete round it
    for (const [a, b] of [[0.15, 0.33], [0.43, 0.58], [0.69, 0.85]]) {
      const x0 = X(a), x1 = X(b), sd = seed + x0;
      const pool = shapeFn(x0, FLOOR, x1 - x0, px(6), (x, y) => { const e = Math.round(hash2(x >> 2, 7, sd) * 3); return y - FLOOR < (x - x0 < 6 || x1 - x < 6 ? 1 : 3 + (e > 1 ? 1 : 0)) ? 1 : 0; });
      paintSurface(P, pool, formPlane({ pitch: 80 }), { ramp: GLASS, body: 1, occ: 255, light: { reflect: 0.9, receive: 0.6, gloss: 1 } }, { z: Z.SURFACE - 0.001, ztest: false });
    }
  },
};

/** The deck overhead, in section: the guard rail up in the rain, the slab, the girders under it, the hole. */
const deckStage = {
  name: 'up:deck', paint(/** @type {any} */ ctx) {
    const P = ctx.layers.surface, z = Z.SURFACE - 0.002, sd = B.seed + 11, w = P.w;
    const slabB = DECK.top + px(18);
    // the broken edges of the hole: each row of the slab stops a few px short, more toward the bottom
    const edge = (/** @type {number} */ y, /** @type {number} */ side) => Math.round(hash2(y >> 1, side, sd) * px(5)) + Math.round(((y - DECK.top) / (DECK.bot - DECK.top)) * px(8) * (side ? 1 : 0.6));
    const inDeck = (/** @type {number} */ x, /** @type {number} */ y) => (x < GAP.x0 - edge(y, 0) || x >= GAP.x1 + edge(y, 1) ? 1 : 0);
    const slab = shapeFn(0, DECK.top, w, slabB - DECK.top, inDeck);
    paintSurface(P, slab, formRelief({ shape: slab, round: 2 }), { ramp: CONC, body: 2, pattern: patternOf('panels', { cell: [px(72), slabB - DECK.top], seed: sd }), vary: 0.2, wear: { amount: 0.14 }, occ: 255, seed: sd }, { z, ztest: false });
    paintSurface(P, shapeFn(0, DECK.top, w, 2, inDeck), formPlane({ pitch: 70 }), { ramp: CONC, body: 4, occ: 255, light: { gloss: 0.7, reflect: 0.3 } }, { z: z - 0.002, ztest: false });
    // the underside: dark, with the girders' webs every so often and a flange lip along the bottom
    const under = shapeFn(0, slabB, w, DECK.bot - slabB, inDeck);
    paintSurface(P, under, formPlane({ pitch: -50 }), { ramp: CONC, body: 1, pattern: patternOf('panels', { cell: [px(40), DECK.bot - slabB], seed: sd + 1 }), vary: 0.15, occ: 255, seed: sd + 1 }, { z, ztest: false });
    for (let x = px(20); x < w; x += px(58)) {
      const rib = shapeFn(x, slabB, px(6), DECK.bot - slabB, (xx, y) => inDeck(xx, y));
      paintSurface(P, rib, formRelief({ shape: rib, round: 2 }), { ramp: CONC, body: 2, occ: 255 }, { z: z - 0.004, ztest: false });
    }
    paintSurface(P, shapeFn(0, DECK.bot - 3, w, 3, inDeck), formPlane({ pitch: -30 }), { ramp: CONC, body: 3, occ: 255 }, { z: z - 0.006, ztest: false });
    // the drainage pipe along the girders, one bracket per bay, cut where the deck broke
    const py = slabB + px(8);
    paintSurface(P, shapeFn(0, py, w, 3, (x) => (x < GAP.x0 - px(10) || x >= GAP.x1 + px(14) ? 1 : 0)), formRound({ of: 'cylinderX', box: [0, py, w, 3] }), { ramp: RUST, body: 2, occ: 0, light: { gloss: 0.4 } }, { z: z - 0.008, ztest: false });
    // the guard rail up top, in the rain: posts and two rails, bent down where the deck broke
    /** @type {number[][]} */ const rail = [], rebar = [];
    const rt = DECK.top - px(11);
    for (let x = px(6); x < w; x += px(15)) if (x < GAP.x0 - px(8) || x > GAP.x1 + px(8)) line(rail, x, rt, x, DECK.top - 1);
    line(rail, 0, rt, GAP.x0 - px(8), rt); line(rail, GAP.x0 - px(8), rt, GAP.x0 + px(4), DECK.top + px(10));
    line(rail, 0, rt + px(5), GAP.x0 - px(10), rt + px(5));
    line(rail, GAP.x1 + px(8), rt, w, rt); line(rail, GAP.x1 + px(8), rt + px(5), w, rt + px(5));
    line(rail, GAP.x1 + px(8), rt, GAP.x1 - px(2), rt - px(6));
    stroke(P, rail, METAL, 3, z - 0.01);
    // rebar out of the hole's edges: bent bars hanging into it, rusted
    for (let k = 0; k < 9; k++) {
      const side = k & 1, y = DECK.top + px(4) + Math.round(hash2(k, 2, sd) * (DECK.bot - DECK.top - px(8)));
      const x = side ? GAP.x1 + edge(y, 1) : GAP.x0 - edge(y, 0), len = px(6) + Math.round(hash2(k, 4, sd) * px(14)), dir = side ? -1 : 1;
      line(rebar, x, y, x + dir * Math.round(len * 0.4), y + Math.round(len * 0.8));
      if (k % 3 === 0) line(rebar, x + dir * Math.round(len * 0.4), y + Math.round(len * 0.8), x + dir * Math.round(len * 0.3), y + len + px(4));
    }
    stroke(P, rebar, RUST, 3, z - 0.012);
    // rain stains: the underside drips along its whole length
    stains(P, 0, GAP.x0 - px(6), DECK.bot, px(6), sd + 3, z - 0.004, CONC, 0);
    stains(P, GAP.x1 + px(10), w, DECK.bot, px(6), sd + 4, z - 0.004, CONC, 0);
  },
};

/** The back piers on the play layer (behind the hero): formwork panels, a flared head, a plinth, the cyan tube. */
const pierStage = {
  name: 'up:piers', paint(/** @type {any} */ ctx) {
    const [pb, zp] = layerOf(ctx, 'play'), z = zp + 0.03, sd = B.seed + 21;
    PIERS.forEach((f, i) => {
      const pw = px(36) + (i % 2) * 3, x0 = X(f) - (pw >> 1), top = DECK.bot, h = FLOOR - top, s = sd + i * 31;
      const shaft = shapeRect(x0, top + px(10), pw, h - px(10));
      paintSurface(pb, shaft, formRelief({ shape: shaft, round: 4 }), { ramp: CONC, body: 2, pattern: patternOf('panels', { cell: [pw, px(26)], seed: s }), vary: 0.2, wear: { amount: 0.16 }, occ: OCC_CAST, seed: s }, { z, ztest: false });
      const head = shapeFn(x0 - px(8), top, pw + px(16), px(10), (x, y) => { const inset = Math.round(((y - top) / px(10)) * px(8)); return x >= x0 - px(8) + inset && x < x0 + pw + px(8) - inset ? 1 : 0; });
      paintSurface(pb, head, formRelief({ shape: head, round: 2 }), { ramp: CONC, body: 2, occ: OCC_CAST, seed: s }, { z: z - 0.002, ztest: false });
      paintSurface(pb, shapeRect(x0 - 2, FLOOR - px(8), pw + 4, px(8)), formRelief({ shape: shapeRect(x0 - 2, FLOOR - px(8), pw + 4, px(8)), round: 1 }), { ramp: CONC, body: 1, occ: OCC_CAST }, { z: z - 0.002, ztest: false });
      stains(pb, x0 + 1, x0 + pw - 1, top + px(10), px(22), s, z - 0.004);
      // a number stencilled on each, flaking
      /** @type {number[][]} */ const num = [];
      const nx = x0 + (pw >> 1) - px(4), ny = top + px(30);
      line(num, nx, ny, nx + px(7), ny); line(num, nx + px(7), ny, nx + px(7), ny + px(10)); if (i % 2) line(num, nx, ny + px(5), nx + px(7), ny + px(5)); line(num, nx, ny + px(10), nx + px(7), ny + px(10));
      stroke(pb, num, CONC, 4, z - 0.006);
      if (i === TUBE_PIER) {
        // the cyan tube: a straight lamp in a cage, bolted on the pier's face, its cable up to the deck
        const tx = X(plan.light.lamps[0].x), ty0 = Math.round(0.53 * pb.h), ty1 = Math.round(0.67 * pb.h);
        paintSurface(pb, shapeRect(tx - 3, ty0 - 2, 7, ty1 - ty0 + 4), formRelief({ shape: shapeRect(tx - 3, ty0 - 2, 7, ty1 - ty0 + 4), round: 1 }), { ramp: METAL, body: 1, occ: 0 }, { z: z - 0.008, ztest: false });
        paintSurface(pb, shapeRect(tx - 1, ty0, 2, ty1 - ty0), formFlat(), { ramp: NEON.cyan, body: 2, emis: 118, occ: 0 }, { z: z - 0.01, ztest: false });
        /** @type {number[][]} */ const cage = [];
        for (let y = ty0 + 3; y < ty1; y += px(6)) line(cage, tx - 3, y, tx + 3, y);
        sag(cage, tx + 3, ty0 - 2, tx + px(14), DECK.bot + 2, px(6));
        stroke(pb, cage, METAL, 2, z - 0.012);
      }
    });
  },
};

/** The chain-link fence behind the piers, its posts, a corner peeled back; the shutter wall at the right end. */
const fenceStage = {
  name: 'up:fence', paint(/** @type {any} */ ctx) {
    const [pb, zp] = layerOf(ctx, 'play'), z = zp + 0.036, sd = B.seed + 41, ft = Math.round(0.55 * pb.h);
    for (const [a, b, torn] of /** @type {[number, number, boolean][]} */ ([[0.15, 0.34, false], [0.67, 0.87, true]])) {
      const x0 = X(a), x1 = X(b);
      const mesh = shapeFn(x0, ft, x1 - x0, FLOOR - ft, (x, y) => {
        if (torn && x > x1 - px(30) && y - ft < (x - (x1 - px(30))) * 1.2) return 0;   // the top corner peeled down
        return (x + y) % 5 === 0 || (x - y + 1000) % 5 === 0 ? 1 : 0;
      });
      paintSurface(pb, mesh, formFlat(), { ramp: METAL, body: 2, occ: 0 }, { z, ztest: false });
      /** @type {number[][]} */ const posts = [];
      for (let x = x0; x <= x1; x += px(44)) line(posts, x, ft - 2, x, FLOOR - 1);
      line(posts, x0, ft, torn ? x1 - px(30) : x1, ft);
      if (torn) sag(posts, x1 - px(30), ft, x1, ft + px(30), px(4));
      stroke(pb, posts, METAL, 3, z - 0.002);
    }
    // the right end: a block wall, the shutter pulled down over the way under (place 4), a dead lamp over it
    const x0 = ENDWALL, w = pb.w - x0, top = DECK.bot;
    paintSurface(pb, shapeRect(x0, top, w, FLOOR - top), formRelief({ shape: shapeRect(x0, top, w, FLOOR - top), round: 2 }), { ramp: CONC, body: 2, pattern: patternOf('courses', { cell: [px(14), px(6)], seed: sd }), vary: 0.2, wear: { amount: 0.12 }, occ: OCC_CAST, seed: sd }, { z: zp - 0.02, ztest: false });
    const sx = x0 + 3, sw = w - 3, sy = Math.round(0.56 * pb.h);
    const sb = FLOOR - px(34);   // the shutter is jammed half up: under it, the dark of the alley behind
    paintSurface(pb, shapeRect(sx, sb, sw, FLOOR - sb), formFlat(), { ramp: CONC, body: 0, occ: 0 }, { z: zp - 0.021, ztest: false });
    paintSurface(pb, shapeRect(sx, sy, sw, sb - sy), formFlat(), { ramp: METAL, body: 2, pattern: patternOf('boards', { cell: [sw, 3], seed: sd + 1 }), wear: { amount: 0.2 }, occ: 0, seed: sd + 1 }, { z: zp - 0.022, ztest: false });
    paintSurface(pb, shapeRect(sx, sb - 2, sw, 2), formPlane({ pitch: -40 }), { ramp: METAL, body: 3, occ: 0 }, { z: zp - 0.023, ztest: false });
    paintSurface(pb, shapeRect(x0, sy - 3, w, 3), formPlane({ pitch: 40 }), { ramp: CONC, body: 3, occ: 0 }, { z: zp - 0.024, ztest: false });
    stains(pb, sx, pb.w, sy, px(18), sd + 2, zp - 0.024, RUST, 1);
    paintSurface(pb, shapeRect(x0 + (w >> 1) - 3, sy - px(10), 6, 3), formRound({ of: 'cylinderX', box: [x0 + (w >> 1) - 3, sy - px(10), 6, 3] }), { ramp: GLASS, body: 2, occ: 0, light: { gloss: 0.8 } }, { z: zp - 0.024, ztest: false });
  },
};

/** The camp: a mattress, a shopping cart, an oil drum gone cold, a tarp strung from the deck. */
const campStage = {
  name: 'up:camp', paint(/** @type {any} */ ctx) {
    const [pb, zp] = layerOf(ctx, 'play'), z = zp + 0.02, sd = B.seed + 51;
    // the mattress against the first pier, a blanket thrown on it
    const mx = X(0.13), mw = px(56), mh = px(9);
    const mat = shapeRect(mx, FLOOR - mh, mw, mh);
    paintSurface(pb, mat, formRelief({ shape: mat, round: 3 }), { ramp: BAG, body: 2, pattern: patternOf('tiles', { cell: [px(10), mh], seed: sd }), vary: 0.2, wear: { amount: 0.2 }, occ: OCC_CAST, seed: sd }, { z, ztest: false });
    const blanket = shapeFn(mx + px(18), FLOOR - mh - px(3), px(30), mh + px(3), (x, y) => (y - (FLOOR - mh - px(3)) >= Math.round(Math.abs(x - (mx + px(30))) * 0.25) ? 1 : 0));
    paintSurface(pb, blanket, formRelief({ shape: blanket, round: 2 }), { ramp: RUST, body: 1, occ: OCC_CAST, seed: sd }, { z: z - 0.002, ztest: false });
    // the shopping cart: a basket of wire on four small wheels, one wheel off the ground
    const cx = X(0.23), cy = FLOOR - px(22), cw = px(26), chh = px(14);
    /** @type {number[][]} */ const cart = [];
    line(cart, cx, cy, cx + cw, cy); line(cart, cx + 2, cy + chh, cx + cw - 3, cy + chh);
    line(cart, cx, cy, cx + 2, cy + chh); line(cart, cx + cw, cy, cx + cw - 3, cy + chh);
    for (let x = cx + 4; x < cx + cw - 2; x += 4) line(cart, x, cy, x + 1, cy + chh);
    line(cart, cx + cw, cy, cx + cw + px(6), cy - px(5));
    line(cart, cx + 4, cy + chh, cx + 4, FLOOR - 3); line(cart, cx + cw - 5, cy + chh, cx + cw - 5, FLOOR - 3);
    stroke(pb, cart, METAL, 3, z - 0.004);
    for (const wx of [cx + 3, cx + cw - 6]) paintSurface(pb, shapeRect(wx, FLOOR - 3, 3, 3), formFlat(), { ramp: BAG, body: 1, occ: 0 }, { z: z - 0.006, ztest: false });
    // bags in the cart
    paintSurface(pb, shapeRect(cx + 4, cy - px(5), px(14), px(7)), formRelief({ shape: shapeRect(cx + 4, cy - px(5), px(14), px(7)), round: 3 }), { ramp: BAG, body: 2, occ: 0 }, { z: z - 0.002, ztest: false });
    // the oil drum by the hole, cold: rust, two ribs, a black mouth, the rain lands on it
    const dx = X(0.445), dw = px(18), dh = px(26);
    paintSurface(pb, shapeRect(dx, FLOOR - dh, dw, dh), formRound({ of: 'cylinder', box: [dx, FLOOR - dh, dw, dh], bands: 3 }), { ramp: RUST, body: 2, pattern: patternOf('grain', { seed: sd + 2 }), wear: { amount: 0.25 }, occ: OCC_CAST, seed: sd + 2, light: { gloss: 0.4 } }, { z: z - 0.008, ztest: false });
    for (const f of [0.3, 0.7]) paintSurface(pb, shapeRect(dx, FLOOR - Math.round(dh * f), dw, 1), formFlat(), { ramp: RUST, body: 3, occ: 0 }, { z: z - 0.01, ztest: false });
    paintSurface(pb, shapeRect(dx + 1, FLOOR - dh, dw - 2, 2), formPlane({ pitch: 70 }), { ramp: BAG, body: 0, occ: 0 }, { z: z - 0.01, ztest: false });
    // the tarp: strung from the girders to the fence, sagging, torn at one corner
    const t0 = X(0.7), t1 = X(0.8), ty = DECK.bot + 2, tb = Math.round(0.55 * pb.h);
    const tarp = shapeFn(t0, ty, t1 - t0, tb - ty + px(10), (x, y) => {
      const u = (x - t0) / (t1 - t0), lo = ty + (tb - ty) * (0.35 + 0.65 * u) + Math.sin(u * 3.14) * px(10);
      return y < lo && !(u > 0.85 && y > lo - px(14)) ? 1 : 0;
    });
    paintSurface(pb, tarp, formRelief({ shape: tarp, round: 3 }), { ramp: GLASS, body: 2, pattern: patternOf('panels', { cell: [px(22), px(30)], seed: sd + 3 }), vary: 0.2, wear: { amount: 0.15 }, occ: 0, seed: sd + 3, light: { gloss: 0.6 } }, { z: z + 0.004, ztest: false });
    /** @type {number[][]} */ const cord = [];
    line(cord, t0, ty, t0 - px(3), ty - 2); line(cord, t1, ty, t1 + px(2), ty - 2);
    stroke(pb, cord, BAG, 2, z + 0.002);
  },
};

/** The near piers on the fore plane: walk behind one and the hero is out of sight. */
const foreStage = {
  name: 'up:fore', paint(/** @type {any} */ ctx) {
    const [pb, z] = layerOf(ctx, 'fore');
    for (const id of ['pier_fore_a', 'pier_fore_b']) {
      const s = plan.shapes.find((/** @type {any} */ q) => q.id === id), sd = B.seed + 61 + id.length;
      const x0 = Math.round(s.shape.box[0] * pb.w), w = Math.max(px(34), Math.round(s.shape.box[2] * pb.w));
      paintSurface(pb, shapeRect(x0, 0, w, pb.h), formRound({ of: 'cylinder', box: [x0, 0, w, pb.h], bands: 3 }), { ramp: FORE, body: 1, pattern: patternOf('panels', { cell: [w, px(30)], seed: sd }), vary: 0.15, occ: OCC_CAST, seed: sd }, { z, ztest: false });
      for (const f of [0.34, 0.8]) paintSurface(pb, shapeRect(x0 - 2, Math.round(f * pb.h), w + 4, px(5)), formFlat(), { ramp: FORE, body: 2, occ: OCC_CAST }, { z: z - 0.002, ztest: false });
      /** @type {number[][]} */ const c = [];
      sag(c, x0 + w, Math.round(0.2 * pb.h), x0 + w + px(50), Math.round(0.12 * pb.h), px(18));
      stroke(pb, c, FORE, 2, z - 0.002);
    }
  },
};

// ---- the scene ------------------------------------------------------------------------------------------------------
const HERO = createRobotHero({ seed: B.seed });
/** the broken robot slumped by the oil drum: the first meeting with a drone is shown through it (combat.js lesson) */
const MENTOR = createRobotHero({ seed: B.seed + 7, z: Z.HERO + 0.01 });   // behind the hero
const MENTOR_X = X(0.415);
const END = Math.ceil(HERO.H / 2);
const MAP = createTilemap(GRID, { inset: END });
const IDLE = createVirtualInput(['left', 'right', 'up', 'down', 'jump']);
const WALK = { RUN_MAX: 64 };
/** walk off the left end and the street begins again */
const EXIT_L = END + 10;
/** the punch and the guard, chalked on the wall near the way in (hints.js) */
const CHALK = createChalk(COMBAT_ROWS, X(plan.start[0]) + px(40), Math.round(0.5 * H));
/** the cold light in the rain column: a tall soft pool under the hole */
const COLUMN = { x: (GAP.x0 + GAP.x1) >> 1, y: FLOOR - px(40), radius: Math.round(0.26 * H), color: hexToLinear(plan.light.lamps[1].color), intensity: 1.1, kind: 'point', soft: true, aspect: 2.6 };

/** the first standing place at or after column x @param {number} x */
function standAt(x) {
  for (let e = (END >> 3) + 1, tx = Math.max(e, Math.min(GRID.w - 1 - e, x >> 3)); tx < GRID.w - e; tx++)
    for (let ty = 1; ty < GRID.h; ty++) if (GRID.kinds[ty * GRID.w + tx] === 1 && GRID.kinds[(ty - 1) * GRID.w + tx] === 0 && ty * 8 >= FLOOR) return [tx * 8 + 4, ty * 8];
  return [x, FLOOR];
}

/**
 * Under the overpass. `back`: the scene its left end leads to (the street); `next`: the one under the shutter at its
 * right end (the apartment alley).
 * @param {string} back @param {string} [next] @returns {(app: any, data?: any) => any}
 */
export function underpassScene(back, next) {
  return (/** @type {any} */ app, /** @type {any} */ data) => {
    const baked = bakeScene({ grid: GRID, layers: B.stack.layers, stages: [ground, ...ART.stages, towerStage(S, B, B.seed), deckStage, fenceStage, pierStage, campStage, foreStage], view: [W, H], size: B.size, seed: B.seed });
    const up = !!next && data?.from === next;   // back through the shutter: at it, facing into the underpass
    const seed = app.seed, demo = !!app.param('demo', false), [sx, sy] = standAt(up ? ENDWALL - px(40) : X(plan.start[0]));
    const cam = createCamera({ viewW: W, viewH: H, seed });
    /** @type {any} */ const sim = { leaving: false };
    sim.reset = () => {
      sim.world = createMoverWorld(MAP);
      sim.ctl = createPlatformer(sim.world, sx - 4, sy - 16, { feel: WALK, onEvent: (/** @type {string} */ t, /** @type {any} */ e) => app.events.emit(t, e) });
      sim.dash = createDash(sim.ctl);
      sim.pilot = createPilot(sim.ctl, [{ to: ENDWALL + 8 }]);
      if (up) { sim.ctl.facing = -1; sim.ctl.anim.facing = -1; }
      HERO.reset(sim.ctl.anim.x, sim.ctl.anim.y, up ? -1 : 1);
      sim.wind = createWind({ x: 0.15, gust: 0.2, seed });
      ENV.areas.length = 0;
      sim.ps = createParticles({ capacity: 256, seed });
      sim.col = createCollider({ tilemap: MAP });
      sim.life = createLife({ wind: sim.wind, particles: sim.ps, events: app.events, collider: sim.col, view: [W, H], seed, layers: B.stack });
      const lamps = [{ model: 'neon', gain: 0.9 }, null, { model: 'neon', gain: 0.5 }];
      for (const [i, l] of B.lamps.entries()) {
        const m = lamps[i];
        if (!m) continue;   // the column's light is added by hand (a tall pool: createLamp has no aspect)
        const plane = B.stack.planes.find((/** @type {any} */ p) => p.name === l.layer);
        sim.life.add(createLamp({ x: l.x, y: l.y, color: hexToLinear(plan.light.lamps[i].color), intensity: m.gain, soft: true, radius: l.radius, model: m.model, important: i === 0, name: `up-lamp${i + 1}`, seed: seed + i, ...(plane ? { plane } : {}) }));
      }
      // the one effect: rain, its play sheet under the deck's cover, so it falls only through the hole (dense, to read as
      // a column); and a lighter far sheet out past the piers
      const roof = createCollider({ tilemap: createTilemap(GRID, { walls: false }) });
      sim.life.add(createWeather(sim.ps, { kind: 'rain', density: 9, sheets: [{ parallax: 1, share: 1 }], colors: [RAIN[2], RAIN[3]], alpha: 0.9, collider: roof }));
      sim.life.add(createWeather(sim.ps, { kind: 'rain', density: 0.5, sheets: [{ parallax: 0.6, share: 1 }], colors: [RAIN[0], RAIN[1]], collider: roof, splash: false }));
      const gTop = Math.round(plan.light.mirrors[0].line * GRID.pxH);
      sim.refl = sim.life.add(createReflection({ axis: 'y', line: gTop, x: 0, y: gTop, w: GRID.pxW, h: GRID.pxH - gTop, src: [Z.FRONT, Z.WALL], row: 2, jitter: 1, gap: 0.3, fade: 0.55, stretch: 1.5, seed }));
      // the fight: one practice drone on its round under the deck (slow, no ram); the first time, the slumped robot
      // shows what the guard does before the hero has to
      sim.fight = createCombat({ grid: GRID, hero: HERO, ctl: sim.ctl, dash: sim.dash, ps: sim.ps, seed, walk: WALK.RUN_MAX, demo,
        drones: [{ x0: X(0.3), x1: X(0.7), y: DECK.bot + px(40), yMin: DECK.bot + 16, yMax: FLOOR - 18, floor: FLOOR, slow: true }],
        lesson: { key: 'underpass', x: MENTOR_X, y: FLOOR, mentor: MENTOR } });
      cam.setScene({ pxW: GRID.pxW, pxH: GRID.pxH });
      cam.snap(sim.ctl.body);
      sim.leaving = false;
    };
    sim.step = (/** @type {number} */ dt, /** @type {any} */ input) => {
      if (demo) sim.pilot.update(dt);
      sim.fight.step(dt, demo ? sim.pilot.input : input, cam, (/** @type {any} */ inp) => { sim.world.update(dt); sim.ctl.update(dt, sim.dash.update(inp, sim.ctl.anim)); });
      if (sim.fight.restart) { sim.reset(); return; }   // the tube went out: the room again, from where the hero came in
      HERO.update(dt, sim.ctl.anim, sim.wind.sample, sim.dash.k);
      sim.life.actor(sim.ctl.body, sim.ctl.anim.vx, sim.ctl.anim.vy);
      sim.life.update(dt, cam);
      sim.ps.update(dt, sim.col, sim.wind.sample);
      cam.update(dt, sim.ctl.body);
      if (!sim.leaving && !sim.fight.locked && back && sim.ctl.anim.x <= EXIT_L && sim.ctl.anim.vx < 0) { sim.leaving = true; app.switchTo(back, { from: 'underpass' }); }
      // at the shutter and still walking into it (the wall stops the body, so it is the input that says so): under it
      const into = (demo ? sim.pilot.input : input).axisX() > 0;
      if (!sim.leaving && !sim.fight.locked && next && into && sim.ctl.anim.x >= ENDWALL - END - 4) { sim.leaving = true; app.switchTo(next, { from: 'underpass' }); }
    };
    sim.reset();
    return {
      camera: cam,
      enter() { sound.ambience('underpass'); app.renderer.setEnvironment(ENV); app.renderer.preloadPalette('underpass'); app.setLayers(baked); },
      update(/** @type {number} */ dt) { sim.step(dt, app.input); },
      time(/** @type {number} */ t) { sim.reset(); for (let i = 0, n = Math.round(t / STEP); i < n; i++) sim.step(STEP, IDLE); },
      render(/** @type {any} */ r) {
        sim.life.draw(r.batch, 0, r.camera);
        CHALK.draw(r.batch);   // the punch and the guard, chalked before the first drone
        HERO.draw(r);
        sim.fight.draw(r);
        sim.life.draw(r.batch, 1);
        sim.refl.light(B.lamps[0].x, B.lamps[0].y, B.lamps[0].color, B.lamps[0].radius);
        sim.refl.light(COLUMN.x, COLUMN.y, B.lamps[1].color, COLUMN.radius);
        sim.ps.drawInto(r.batch, r.fx);
        sim.life.drawFx(r.fx);
        sim.life.lights(r);
        sim.fight.lights(r);
        r.addLight(COLUMN);
        sim.life.areas(ENV);
      },
      drawUi(/** @type {any} */ ui) { drawSubtitle(ui, W, H); },
      inspect() { const A = sim.ctl.anim; return { scene: 'underpass', ...sim.fight.stats(), x: Math.round(A.x), y: Math.round(A.y), vx: Math.round(A.vx), state: A.state, pose: HERO.states.state, deck: DECK, gap: GAP, floor: FLOOR, endwall: ENDWALL, leaving: sim.leaving, warnings: [...B.warnings, ...sim.life.warnings] }; },
      boxes() { const A = sim.ctl.anim; return [{ name: 'hero', role: 'figure', state: HERO.states.state, x: A.x - px(8), y: A.y - HERO.H - 2, w: px(16), h: HERO.H + 2 }]; },
    };
  };
}
