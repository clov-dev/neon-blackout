// @ts-check
// NEON BLACKOUT — place 4: the apartment alley (docs/기획서.md §5). A fight that goes up and down: on the stairs.
//
// Through the shutter behind the overpass: a back alley between apartment blocks. The walls go up past the top of the
// frame but for a strip of sky with the rain in it; windows that are not a grid of the same thing (dark glass, bars,
// boards, an air conditioner, one lit), drainpipes, stains. Washing hangs on lines strung across the alley. Steel
// stairs climb the wall to a walkway along the doors of the first floor and come down again on the far side: the way
// on goes up and over (the stairs' feet close the ground under the walkway). High on the middle block a big screen
// is broken: it still throws a blue light that stutters and tears, the alley's only strong light. At the far end
// steps go down to a cellar door: the underground passage.
//
// Same city, same materials (concrete, dead glass, a wet floor that mirrors, the four sign colours); what is this
// place's own: its silhouette (high walls, the zig of the stairs, washing lines), its lead colour (the screen's blue,
// the signs' cyan) and ONE effect: the broken screen's blue flicker, its tearing picture and its light together.
import aplan from './alley.plan.json' with { type: 'json' };
import {
  STEP, setFrame, withUrlEnv, bakeScene, blockoutScene, planGrid, parseGrid, TILE, Z, rampFrom, buildPalette, registerPalette,
  hexToLinear, hash2, shapeFn, shapeRect, formFlat, formPlane, formRelief, formRound, patternOf, paintSurface,
  createTilemap, createMoverWorld, createPlatformer, createPilot, createVirtualInput, createCamera, createWind, createLife,
  createLamp, createCollider, createParticles, createWeather, createSpan, createNet, mixRamps, createReflection, shapeOf, formOf, materialOf, OCC_CAST,
} from './engine/pixelcore.js';
import { ART_RAMPS, CONC, GLASS, METAL, NEON, WARM, GRADE } from './art.js';
import { SCENE_RAMPS, RUST, PLY, FORE, BAG, line, sag, stroke, stains } from './scene-art.js';
import { createDash } from './dash.js';
import { sound } from './sound.js';
import { drawUi as drawSubtitle } from './speech.js';
import { createCombat } from './combat.js';
import { createRobotHero, HERO_RAMPS, CLOAK, SHELL, LEGS, TUBE } from './hero.js';

const plan = /** @type {any} */ (aplan);
const [W, H] = plan.size, S = setFrame(W, H), px = S.px;
const OWN = new Set(['floor', 'stair_up', 'walkway', 'stair_down', 'endwall', 'screen', 'pipe_fore']);
const B = blockoutScene(plan, { view: [W, H], figures: false });
const ART = blockoutScene({ ...plan, shapes: plan.shapes.filter((/** @type {any} */ s) => !OWN.has(s.id)) }, { view: [W, H], figures: false, paint: { shapeOf, formOf, materialOf, paintSurface } });

// ---- the collision grid: the plan's, with the stairs laid as unbroken 45° slopes (the plan's sampling of a thin
// diagonal steps every other tile, and the engine's slope pass only fills single steps)
const G0 = planGrid(plan, [W, H]);
const FROW = (() => { let r = 0; while (r < G0.h && G0.kinds[r * G0.w + 2] !== 1) r++; return r; })();
const box = (/** @type {string} */ id) => plan.shapes.find((/** @type {any} */ s) => s.id === id).shape.box;
const WB = box('walkway'), WROW = Math.round((WB[1] * G0.pxH) / 8), WC0 = Math.round((WB[0] * G0.pxW) / 8), WC1 = Math.round(((WB[0] + WB[2]) * G0.pxW) / 8);
const RISE = FROW - WROW;                                   // tiles from the ground to the walkway
const GRID = (() => {
  const rows = G0.rows.map((r) => r.split(''));
  for (let r = 0; r < FROW; r++) for (let c = WC0 - RISE - 3; c < WC1 + RISE + 3; c++) if (r !== WROW || c < WC0 || c >= WC1) rows[r][c] = '.';
  for (let k = 0; k < RISE; k++) {
    const up = WC0 - RISE + k, dn = WC1 + k, r = FROW - 1 - k, rd = WROW + k;
    rows[r][up] = '/'; rows[rd][dn] = '\\';
    for (const t of [1, 2]) { if (r + t < FROW) rows[r + t][up] = '#'; if (rd + t < FROW) rows[rd + t][dn] = '#'; }
  }
  for (let c = WC0; c < WC1; c++) rows[WROW][c] = '#';
  return parseGrid(rows.map((r) => r.join('')), { '/': [TILE.SLOPE_R, 1], '\\': [TILE.SLOPE_L, 1] }, { seed: plan.seed ?? 1 });
})();
const floorShape = plan.shapes.find((/** @type {any} */ s) => s.id === 'floor');
const GROUND = (floorShape && plan.palette.ramps[floorShape.material.ramp]) || CONC;
const GBODY = Math.min(GROUND.length - 2, Math.max(1, floorShape?.material.body ?? 2));
const X = (/** @type {number} */ f) => Math.round(f * GRID.pxW);
const FLOOR = FROW * 8, WALK_Y = WROW * 8;
/** the stairs in scene px: the up flight's foot and head, the walkway, the down flight's head and foot */
const ST = { up0: (WC0 - RISE) * 8, up1: WC0 * 8, dn0: WC1 * 8, dn1: (WC1 + RISE) * 8 };
const solid = (/** @type {number} */ tx, /** @type {number} */ ty) => GRID.kinds[ty * GRID.w + tx] === 1;
let e0 = GRID.w - 1; while (e0 > 0 && solid(e0 - 1, FROW - 2)) e0--;
const ENDWALL = e0 * 8;
/** the three blocks along the alley: left edge, roofline (shares), wall step */
const BLOCKS = [[0, 0.13, 2], [0.35, 0.06, 1], [0.69, 0.17, 2]];
const SCREEN = (() => { const b = box('screen'); return { x: X(b[0]), y: Math.round(b[1] * H), w: X(b[2]), h: Math.round(b[3] * H) }; })();

// ---- the palette ----------------------------------------------------------------------------------------------------
const LIGHT_COLORS = plan.light.lamps.map((/** @type {any} */ l) => hexToLinear(l.color));
const LIT = mixRamps([CONC, METAL, GLASS], [...LIGHT_COLORS, hexToLinear(TUBE[1])], { fill: 0.1 });
const LIT_HERO = mixRamps([CLOAK, SHELL, LEGS, RUST, PLY], [...LIGHT_COLORS, hexToLinear(TUBE[1])], { fill: 0.1 });
const RAIN = rampFrom([0x2a3048, 0x4a5878, 0x8090b8], 3);
registerPalette('alley', buildPalette({ colors: B.colors, ramps: [...HERO_RAMPS, ...ART_RAMPS, ...SCENE_RAMPS, ...LIT, ...LIT_HERO, RAIN] }));
const ENV = withUrlEnv(B.stack.apply({ ...B.env, grade: { ...B.env.grade, ...GRADE }, palette: 'alley', areas: [], bloom: { halo: 0 }, lights: { dither: 0.02, wobble: 0.12 } }));

// ---- the art --------------------------------------------------------------------------------------------------------
/** @param {any} ctx @param {string} plane @returns {[any, number]} the layer's px and its z */
function layerOf(ctx, plane) {
  const layer = B.layerOf[plane];
  return [ctx.layers[layer], ctx.defs[layer].z];
}

/** The alley's floor: wet concrete that mirrors, a drain channel, puddles. */
const ground = {
  name: 'ground', paint(/** @type {any} */ ctx) {
    const P = ctx.layers.surface, s = ctx.surface, seed = ctx.seed;
    const body = shapeFn(0, 0, s.w, s.h, (x, y) => (y >= FLOOR && s.solid[y * s.w + x] ? 1 : 0));
    const crust = shapeFn(0, 0, s.w, s.h, (x, y) => (y >= FLOOR && s.solid[y * s.w + x] && s.up[y * s.w + x] <= 2 ? 1 : 0));
    paintSurface(P, body, formRelief({ surface: s, round: px(8), bumps: [[0.015 / S.k, S.len(9)]], seed }),
      { ramp: GROUND, body: GBODY, pattern: patternOf('courses', { cell: [px(46), px(7)], seed: seed + 1 }), vary: 0.15, wear: 0.35, occ: 255, seed: seed + 1, light: { reflect: 0.45, receive: 0.8, gloss: 0.7 } }, { z: Z.SURFACE });
    paintSurface(P, crust, formPlane({ pitch: 60 }), { ramp: GROUND, body: Math.min(GROUND.length - 1, GBODY + 2), occ: 255, light: { reflect: 0.5, receive: 0.8, gloss: 0.8 } }, { z: Z.SURFACE, ztest: false });
    for (const [a, b] of [[0.05, 0.17], [0.44, 0.56], [0.82, 0.92]]) {
      const x0 = X(a), x1 = X(b), sd = seed + x0;
      const pool = shapeFn(x0, FLOOR, x1 - x0, px(5), (x, y) => (y - FLOOR < (x - x0 < 5 || x1 - x < 5 ? 1 : 2 + Math.round(hash2(x >> 2, 7, sd) * 2)) ? 1 : 0));
      paintSurface(P, pool, formPlane({ pitch: 80 }), { ramp: GLASS, body: 1, occ: 255, light: { reflect: 0.9, receive: 0.6, gloss: 1 } }, { z: Z.SURFACE - 0.001, ztest: false });
    }
  },
};

/** The apartment blocks along the back: rooflines, coursed walls, windows that are not a grid of one thing, drainpipes, a bar's small sign. */
const wallStage = {
  name: 'al:wall', paint(/** @type {any} */ ctx) {
    const [pb, zp] = layerOf(ctx, 'play'), z = zp + 0.04, sd = B.seed + 11;
    BLOCKS.forEach(([f, top, body], i) => {
      const x0 = X(f), x1 = i + 1 < BLOCKS.length ? X(BLOCKS[i + 1][0]) : pb.w, y0 = Math.round(top * pb.h), s = sd + i * 41;
      const wall = shapeRect(x0, y0, x1 - x0, FLOOR - y0);
      paintSurface(pb, wall, formRelief({ shape: wall, round: 2 }), { ramp: CONC, body, pattern: patternOf(i === 1 ? 'panels' : 'courses', { cell: i === 1 ? [px(60), px(30)] : [px(16), px(7)], seed: s }), vary: 0.2, wear: { amount: 0.12 }, occ: 0, seed: s }, { z: z + i * 0.001, ztest: false });
      paintSurface(pb, shapeRect(x0, y0, x1 - x0, 3), formPlane({ pitch: 55 }), { ramp: CONC, body: body + 2, occ: 0 }, { z: z - 0.001, ztest: false });
      stains(pb, x0, x1, y0 + 3, px(26), s, z - 0.002);
      // windows: rows of them, each one its own state; the alley's last lit one is on the right block
      const cw = px(36), ch = px(34), ww = px(16), wh = px(20);
      for (let wy = y0 + px(14), r = 0; wy + wh < FLOOR - px(40); wy += ch, r++) {
        if (i === 1 && wy + wh > WALK_Y - px(36) && wy < WALK_Y + px(14)) continue;   // the walkway's doors are there
        for (let wx = x0 + px(14), c = 0; wx + ww < x1 - px(8); wx += cw, c++) {
          if (i === 1 && wy < SCREEN.y + SCREEN.h + px(6) && wx + ww > SCREEN.x - px(6) && wx < SCREEN.x + SCREEN.w + px(6)) continue;
          const k = hash2(c, r, s), lx = X(plan.light.lamps[1].x), ly = Math.round(plan.light.lamps[1].y * pb.h);
          const lit = Math.abs(wx + (ww >> 1) - lx) < cw / 2 && Math.abs(wy + (wh >> 1) - ly) < ch / 2;
          paintSurface(pb, shapeRect(wx - 1, wy - 1, ww + 2, wh + 3), formRelief({ shape: shapeRect(wx - 1, wy - 1, ww + 2, wh + 3), round: 1 }), { ramp: CONC, body: body + 1, occ: 0 }, { z: z - 0.002, ztest: false });
          if (lit) paintSurface(pb, shapeRect(wx, wy, ww, wh), formFlat(), { ramp: WARM, body: 1, emis: 70, occ: 0 }, { z: z - 0.004, ztest: false });
          else if (k < 0.16) paintSurface(pb, shapeFn(wx, wy, ww, wh, (x, y) => ((y - wy) % 4 < 3 ? 1 : 0)), formFlat(), { ramp: PLY, body: 2, pattern: patternOf('boards', { cell: [ww, 3], seed: s + c }), occ: 0, seed: s + c }, { z: z - 0.004, ztest: false });
          else paintSurface(pb, shapeRect(wx, wy, ww, wh), formFlat(), { ramp: GLASS, body: 1 + (k > 0.7 ? 1 : 0), occ: 0, light: { gloss: 0.3, reflect: 0.1 } }, { z: z - 0.004, ztest: false });
          /** @type {number[][]} */ const bars = [];
          if (k > 0.16 && k < 0.4) for (let bx = wx + 3; bx < wx + ww; bx += 4) line(bars, bx, wy - 1, bx, wy + wh);
          if (bars.length) stroke(pb, bars, METAL, 2, z - 0.006);
          if (k > 0.82) paintSurface(pb, shapeRect(wx + 1, wy + wh + 3, ww - 2, px(9)), formRelief({ shape: shapeRect(wx + 1, wy + wh + 3, ww - 2, px(9)), round: 1 }), { ramp: CONC, body: 3, pattern: patternOf('boards', { cell: [ww, 2], seed: s }), occ: OCC_CAST, seed: s }, { z: z - 0.006, ztest: false });
          stains(pb, wx, wx + ww, wy + wh + 2, px(10), s + c * 7 + r, z - 0.003);
        }
      }
      // a drainpipe at each block's edge, brackets, a kink near the ground
      /** @type {number[][]} */ const pipe = [];
      const dx = x1 - px(6);
      line(pipe, dx, y0, dx, FLOOR - px(12)); line(pipe, dx + 1, y0, dx + 1, FLOOR - px(12)); line(pipe, dx, FLOOR - px(12), dx - px(5), FLOOR - 2); line(pipe, dx + 1, FLOOR - px(12), dx - px(4), FLOOR - 2);
      stroke(pb, pipe, METAL, 2, z - 0.008);
    });
    // the small bar sign at street level on the left block: pink tubes, a door under it
    const bx = X(0.1), by = Math.round(0.58 * pb.h);
    paintSurface(pb, shapeRect(bx, by, px(30), px(12)), formRelief({ shape: shapeRect(bx, by, px(30), px(12)), round: 1 }), { ramp: METAL, body: 1, occ: 0 }, { z: z - 0.01, ztest: false });
    /** @type {number[][]} */ const glyph = [];
    for (let k = 0; k < 3; k++) { const gx = bx + 4 + k * px(8), gw = px(5); line(glyph, gx, by + 3, gx + gw, by + 3); line(glyph, gx + (k % 2 ? gw : 0), by + 3, gx + (k % 2 ? gw : 0), by + px(12) - 4); line(glyph, gx, by + px(12) - 4, gx + gw, by + px(12) - 4); }
    paintSurface(pb, shapeFn(bx, by, px(30), px(12), (x, y) => (glyph.some((p) => p[0] === x && p[1] === y) ? 1 : 0)), formFlat(), { ramp: NEON.pink, body: 2, emis: 108, occ: 0 }, { z: z - 0.012, ztest: false });
    paintSurface(pb, shapeRect(bx + px(4), FLOOR - px(40), px(22), px(40)), formFlat(), { ramp: CONC, body: 0, occ: 0 }, { z: z - 0.01, ztest: false });
    // the broken screen: a frame on brackets, dark glass, the cracks (its picture is drawn live, over this)
    const { x: sx, y: sy, w: sw, h: sh } = SCREEN;
    paintSurface(pb, shapeRect(sx - 3, sy - 3, sw + 6, sh + 6), formRelief({ shape: shapeRect(sx - 3, sy - 3, sw + 6, sh + 6), round: 1 }), { ramp: METAL, body: 2, occ: 0, light: { gloss: 0.4 } }, { z: z - 0.01, ztest: false });
    paintSurface(pb, shapeRect(sx, sy, sw, sh), formFlat(), { ramp: GLASS, body: 0, occ: 0, light: { gloss: 0.9 } }, { z: z - 0.012, ztest: false });
    /** @type {number[][]} */ const br = [];
    line(br, sx + (sw >> 2), sy + sh + 3, sx + (sw >> 2), sy + sh + px(10)); line(br, sx + sw - (sw >> 2), sy + sh + 3, sx + sw - (sw >> 2), sy + sh + px(10));
    stroke(pb, br, METAL, 2, z - 0.01);
  },
};

/** The washing lines across the alley and what hangs on them: live kits (a line that sags, cloths pinned along it
 * that the wind and a passing body move), laid out once here. Each line: [from, y, to, y (shares), sag px]. */
const LAUNDRY = (() => {
  const lines = [[0.02, 0.3, 0.22, 0.3, 14], [0.27, 0.36, 0.45, 0.33, 12], [0.58, 0.31, 0.8, 0.35, 16], [0.75, 0.24, 0.97, 0.26, 12]];
  const ramps = [CONC.slice(2), PLY, RUST, CONC.slice(3), NEON.pink.slice(0, 3), NEON.amber.slice(0, 2), NEON.cyan.slice(0, 2)];
  /** @type {{ x0: number, y0: number, x1: number, y1: number, sag: number }[]} */ const cords = [];
  /** @type {{ x: number, y: number, w: number, h: number, colors: number[] }[]} */ const cloths = [];
  const sd = B.seed + 31;
  lines.forEach(([a, ya, b, yb, s], i) => {
    const x0 = X(a), y0 = Math.round(ya * H), x1 = X(b), y1 = Math.round(yb * H), dip = px(s);
    cords.push({ x0, y0, x1, y1, sag: dip });
    // the cord's height at x: the same parabola the span kit hangs (4u(1-u) x sag below the chord)
    const at = (/** @type {number} */ x) => { const u = (x - x0) / (x1 - x0); return Math.round(y0 + (y1 - y0) * u + 4 * u * (1 - u) * dip); };
    for (let x = x0 + px(8), k = 0; x < x1 - px(14); k++) {
      const kind = Math.floor(hash2(k, i, sd) * 4), w = kind === 0 ? px(18) : kind === 1 ? px(24) : kind === 2 ? px(8) : px(14), h = kind === 0 ? px(20) : kind === 1 ? px(16) : kind === 2 ? px(11) : px(26);
      cloths.push({ x, y: at(x + (w >> 1)) + 1, w, h, colors: ramps[Math.floor(hash2(k, i + 9, sd) * ramps.length)] });
      x += w + px(5) + Math.round(hash2(k, i, sd + 1) * px(10));
    }
  });
  return { cords, cloths };
})();

/** The steel stairs up the wall, the walkway along the first-floor doors, its posts; the cellar steps at the far end. */
const stairStage = {
  name: 'al:stairs', paint(/** @type {any} */ ctx) {
    const [pb, zp] = layerOf(ctx, 'play'), z = zp + 0.005, sd = B.seed + 51;
    // the doors along the walkway, on the wall behind it
    for (const [k, f] of [0.33, 0.42, 0.55, 0.64].entries()) {
      const dx = X(f), dw = px(18), dh = px(30);
      paintSurface(pb, shapeRect(dx - 2, WALK_Y - dh - 2, dw + 4, dh + 2), formRelief({ shape: shapeRect(dx - 2, WALK_Y - dh - 2, dw + 4, dh + 2), round: 1 }), { ramp: CONC, body: 3, occ: 0 }, { z: z + 0.03, ztest: false });
      paintSurface(pb, shapeRect(dx, WALK_Y - dh, dw, dh), formFlat(), k === 2 ? { ramp: CONC, body: 0, occ: 0 } : { ramp: METAL, body: 2, pattern: patternOf('panels', { cell: [dw, px(14)], seed: sd + k }), wear: { amount: 0.2 }, occ: 0, seed: sd + k }, { z: z + 0.028, ztest: false });
      paintSurface(pb, shapeRect(dx + dw - 4, WALK_Y - (dh >> 1), 2, 2), formFlat(), { ramp: METAL, body: 3, occ: 0 }, { z: z + 0.026, ztest: false });
    }
    // the walkway: a steel deck, its edge, brackets back to the wall, posts to the ground, a rail
    paintSurface(pb, shapeRect(ST.up1, WALK_Y, ST.dn0 - ST.up1, 3), formPlane({ pitch: 60 }), { ramp: CONC, body: 4, occ: OCC_CAST, light: { gloss: 0.5 } }, { z, ztest: false });
    paintSurface(pb, shapeRect(ST.up1, WALK_Y + 3, ST.dn0 - ST.up1, 5), formFlat(), { ramp: CONC, body: 2, pattern: patternOf('panels', { cell: [px(24), 5], seed: sd }), occ: OCC_CAST, seed: sd }, { z, ztest: false });
    /** @type {number[][]} */ const steel = [], rail = [];
    for (let x = ST.up1 + px(30); x < ST.dn0 - px(10); x += px(70)) { line(steel, x, WALK_Y + 8, x, FLOOR - 1); line(steel, x + 1, WALK_Y + 8, x + 1, FLOOR - 1); line(steel, x, WALK_Y + 8, x - px(10), WALK_Y + px(20)); }
    const rh = px(16);
    for (let x = ST.up1; x <= ST.dn0; x += px(12)) line(rail, x, WALK_Y - rh, x, WALK_Y - 1);
    line(rail, ST.up1, WALK_Y - rh, ST.dn0, WALK_Y - rh); line(rail, ST.up1, WALK_Y - (rh >> 1), ST.dn0, WALK_Y - (rh >> 1));
    // the flights: a stringer along the slope, a tread on each step, a rail at hand height
    for (const [a, b, dir] of [[ST.up0, ST.up1, 1], [ST.dn0, ST.dn1, -1]]) {
      const yAt = (/** @type {number} */ x) => (dir > 0 ? FLOOR - (x - a) : WALK_Y + (x - a));
      const lo = Math.min(yAt(a), yAt(b)), hi = Math.max(yAt(a), yAt(b));
      const band = shapeFn(a, lo, b - a, hi - lo + 9, (x, y) => { const d = y - yAt(x); return d >= 2 && d < 9 ? 1 : 0; });
      paintSurface(pb, band, formRelief({ shape: band, round: 1 }), { ramp: CONC, body: 3, pattern: patternOf('panels', { cell: [px(30), 7], seed: sd + a }), occ: OCC_CAST, seed: sd + a }, { z, ztest: false });
      const treads = shapeFn(a, lo - 2, b - a, hi - lo + 4, (x, y) => { const d = y - yAt(x); return (x - a) % 8 < 6 && d >= -1 && d < 2 ? 1 : 0; });
      paintSurface(pb, treads, formPlane({ pitch: 60 }), { ramp: CONC, body: 5, occ: OCC_CAST, light: { gloss: 0.4 } }, { z: z - 0.001, ztest: false });
      line(rail, a, yAt(a) - rh, b, yAt(b) - rh);
      for (let x = a + 4; x < b; x += px(16)) line(rail, x, yAt(x) - rh, x, yAt(x));
    }
    stroke(pb, steel, CONC, 3, z - 0.002);
    stroke(pb, rail, CONC, 5, z - 0.004);
    // the cellar at the far end: steps down under a low concrete hood, a door in the dark, a handrail going down
    const cx = ENDWALL - px(44), hood = FLOOR - px(40);
    paintSurface(pb, shapeRect(cx, hood, pb.w - cx, px(6)), formRelief({ shape: shapeRect(cx, hood, pb.w - cx, px(6)), round: 2 }), { ramp: CONC, body: 3, occ: OCC_CAST }, { z: zp - 0.02, ztest: false });
    paintSurface(pb, shapeRect(cx + px(6), hood + px(6), pb.w - cx - px(6), FLOOR - hood - px(6)), formFlat(), { ramp: CONC, body: 0, occ: 0 }, { z: zp - 0.018, ztest: false });
    /** @type {number[][]} */ const steps = [];
    for (let k = 1; k < 5; k++) line(steps, cx + px(6) + k * px(7), FLOOR - px(30) + k * px(7), pb.w, FLOOR - px(30) + k * px(7));
    line(steps, cx + px(4), FLOOR - px(18), cx + px(40), FLOOR + px(2));
    stroke(pb, steps, CONC, 1, zp - 0.021);
    paintSurface(pb, shapeRect(ENDWALL, Math.round(0.2 * pb.h), pb.w - ENDWALL, hood - Math.round(0.2 * pb.h)), formRelief({ shape: shapeRect(ENDWALL, Math.round(0.2 * pb.h), pb.w - ENDWALL, hood - Math.round(0.2 * pb.h)), round: 2 }), { ramp: CONC, body: 2, occ: OCC_CAST }, { z: zp - 0.022, ztest: false });
  },
};

/** A drainpipe on the fore plane, close to the camera. */
const foreStage = {
  name: 'al:fore', paint(/** @type {any} */ ctx) {
    const [pb, z] = layerOf(ctx, 'fore'), s = plan.shapes.find((/** @type {any} */ q) => q.id === 'pipe_fore');
    const x0 = Math.round(s.shape.box[0] * pb.w), w = Math.max(px(14), Math.round(s.shape.box[2] * pb.w));
    paintSurface(pb, shapeRect(x0, 0, w, pb.h), formRound({ of: 'cylinder', box: [x0, 0, w, pb.h], bands: 3 }), { ramp: FORE, body: 1, occ: OCC_CAST }, { z, ztest: false });
    for (const f of [0.2, 0.55, 0.9]) paintSurface(pb, shapeRect(x0 - 2, Math.round(f * pb.h), w + 4, px(5)), formFlat(), { ramp: FORE, body: 2, occ: OCC_CAST }, { z: z - 0.002, ztest: false });
  },
};

// ---- the scene ------------------------------------------------------------------------------------------------------
const HERO = createRobotHero({ seed: B.seed });
const END = Math.ceil(HERO.H / 2);
const MAP = createTilemap(GRID, { inset: END });
const IDLE = createVirtualInput(['left', 'right', 'up', 'down', 'jump']);
const WALK = { RUN_MAX: 64 };
const EXIT_L = END + 10;
const SCREEN_LIGHT = { x: SCREEN.x + (SCREEN.w >> 1), y: SCREEN.y + SCREEN.h + px(6), radius: Math.round(plan.light.lamps[0].radius * H), color: hexToLinear(plan.light.lamps[0].color), kind: 'point', soft: true, aspect: 0.8, intensity: 0 };
/** the screen's picture: scanline rows, and the cracks that stay dark over it */
const CRACKS = (() => {
  /** @type {number[][]} */ const c = [];
  const { x, y, w, h } = SCREEN, ox = x + Math.round(w * 0.62), oy = y + Math.round(h * 0.4);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * 6.283 + hash2(k, 1, 77) * 0.6, len = (0.25 + hash2(k, 2, 77) * 0.35) * w, kink = (hash2(k, 3, 77) - 0.5) * 0.9;
    const mx = ox + Math.cos(a) * len * 0.5, my = oy + Math.sin(a) * len * 0.35, ex = ox + Math.cos(a + kink) * len, ey = oy + Math.sin(a + kink) * len * 0.6;
    const cx = (v) => Math.max(x, Math.min(x + w - 1, Math.round(v))), cy = (v) => Math.max(y, Math.min(y + h - 1, Math.round(v)));
    line(c, ox, oy, cx(mx), cy(my)); line(c, cx(mx), cy(my), cx(ex), cy(ey));
  }
  line(c, ox - 2, oy - 1, ox + 2, oy + 1); line(c, ox - 1, oy + 1, ox + 2, oy - 2);
  return c;
})();

/** the first standing place at or after column x @param {number} x */
function standAt(x) {
  for (let e = (END >> 3) + 1, tx = Math.max(e, Math.min(GRID.w - 1 - e, x >> 3)); tx < GRID.w - e; tx++)
    for (let ty = 1; ty < GRID.h; ty++) if (solid(tx, ty) && !solid(tx, ty - 1) && ty * 8 >= FLOOR) return [tx * 8 + 4, ty * 8];
  return [x, FLOOR];
}

/**
 * The apartment alley. `back`: the scene its left end leads to (under the overpass); `next`: the one down the cellar
 * steps at its right end (the underground passage).
 * @param {string} back @param {string} [next] @returns {(app: any, data?: any) => any}
 */
export function alleyScene(back, next) {
  return (/** @type {any} */ app, /** @type {any} */ data) => {
    const baked = bakeScene({ grid: GRID, layers: B.stack.layers, stages: [ground, ...ART.stages, wallStage, stairStage, foreStage], view: [W, H], size: B.size, seed: B.seed });
    const up = !!next && data?.from === next;   // back up from the cellar: at its steps, facing down the alley
    const seed = app.seed, demo = !!app.param('demo', false), [sx, sy] = standAt(up ? ENDWALL - px(60) : X(plan.start[0]));
    const cam = createCamera({ viewW: W, viewH: H, seed });
    /** @type {any} */ const sim = { leaving: false };
    sim.reset = () => {
      sim.world = createMoverWorld(MAP);
      sim.ctl = createPlatformer(sim.world, sx - 4, sy - 16, { feel: WALK, onEvent: (/** @type {string} */ t, /** @type {any} */ e) => app.events.emit(t, e) });
      sim.dash = createDash(sim.ctl);
      sim.pilot = createPilot(sim.ctl, [{ to: ENDWALL + 8 }]);
      if (up) { sim.ctl.facing = -1; sim.ctl.anim.facing = -1; }
      HERO.reset(sim.ctl.anim.x, sim.ctl.anim.y, up ? -1 : 1);
      sim.wind = createWind({ x: 0.15, gust: 0.35, seed });
      ENV.areas.length = 0;
      sim.ps = createParticles({ capacity: 256, seed });
      sim.col = createCollider({ tilemap: MAP });
      sim.life = createLife({ wind: sim.wind, particles: sim.ps, events: app.events, collider: sim.col, view: [W, H], seed, layers: B.stack });
      const lamps = [null, { model: 'steady', gain: 0.4 }, null];   // the bar sign's tubes glow, but it is too small to light the wall
      for (const [i, l] of B.lamps.entries()) {
        const m = lamps[i];
        if (!m) continue;   // the screen's light is the effect, driven with its picture below; the bar sign casts none
        sim.life.add(createLamp({ x: l.x, y: l.y, color: hexToLinear(plan.light.lamps[i].color), intensity: m.gain, soft: true, radius: l.radius, model: m.model, name: `al-lamp${i + 1}`, seed: seed + i }));
      }
      // the washing: each line a span, each cloth a small banner pinned along its top, in the alley's wind
      for (const [k, c] of LAUNDRY.cords.entries()) sim.life.add(createSpan({ ...c, th: 1, colors: CONC.slice(2, 5), windGain: 0.4, seed: seed + 60 + k }));
      for (const [k, c] of LAUNDRY.cloths.entries()) sim.life.add(createNet({ preset: 'banner', x: c.x, y: c.y, w: c.w, h: c.h, stripes: 1, colors: c.colors, windGain: 1.2, seed: seed + 80 + k }));
      // rain in the strip of sky; the walkway keeps it off whoever is under it
      sim.life.add(createWeather(sim.ps, { kind: 'rain', density: 0.5, colors: [RAIN[1], RAIN[2]], collider: createCollider({ tilemap: createTilemap(GRID, { walls: false }) }) }));
      const gTop = Math.round(plan.light.mirrors[0].line * GRID.pxH);
      sim.refl = sim.life.add(createReflection({ axis: 'y', line: gTop, x: 0, y: gTop, w: GRID.pxW, h: GRID.pxH - gTop, src: [Z.FRONT, Z.WALL], row: 2, jitter: 1, gap: 0.3, fade: 0.55, stretch: 1.5, seed }));
      // the fight: one drone over the walkway; the stairs bring the hero up to its height
      sim.fight = createCombat({ grid: GRID, hero: HERO, ctl: sim.ctl, dash: sim.dash, ps: sim.ps, seed, walk: WALK.RUN_MAX, demo,
        drones: [{ x0: X(0.34), x1: X(0.66), y: WALK_Y - px(46), yMin: 30, yMax: FLOOR - 18, floor: WALK_Y }] });
      cam.setScene({ pxW: GRID.pxW, pxH: GRID.pxH });
      cam.snap(sim.ctl.body);
      sim.tick = 0;
      sim.leaving = false;
    };
    /** the screen this tick: brightness 0..1 and a tear (a row band shifted); held 3 ticks at a time */
    const screen = () => {
      const t = sim.tick >> 2, k = hash2(t, 1, seed), dropout = hash2(t >> 3, 2, seed) < 0.18;
      return { level: dropout ? (k < 0.5 ? 0 : 0.25) : 0.55 + k * 0.45, tear: hash2(t, 3, seed) < 0.3 ? Math.floor(hash2(t, 4, seed) * SCREEN.h) : -1, shift: (hash2(t, 5, seed) < 0.5 ? -1 : 1) * (2 + Math.floor(hash2(t, 6, seed) * 6)) };
    };
    sim.step = (/** @type {number} */ dt, /** @type {any} */ input) => {
      sim.tick++;
      if (demo) sim.pilot.update(dt);
      sim.fight.step(dt, demo ? sim.pilot.input : input, cam, (/** @type {any} */ inp) => { sim.world.update(dt); sim.ctl.update(dt, sim.dash.update(inp, sim.ctl.anim)); });
      if (sim.fight.restart) { sim.reset(); return; }   // the tube went out: the room again, from where the hero came in
      HERO.update(dt, sim.ctl.anim, sim.wind.sample, sim.dash.k);
      sim.life.actor(sim.ctl.body, sim.ctl.anim.vx, sim.ctl.anim.vy);
      sim.life.update(dt, cam);
      sim.ps.update(dt, sim.col, sim.wind.sample);
      cam.update(dt, sim.ctl.body);
      if (!sim.leaving && !sim.fight.locked && back && sim.ctl.anim.x <= EXIT_L && sim.ctl.anim.vx < 0) { sim.leaving = true; app.switchTo(back, { from: 'alley' }); }
      const into = (demo ? sim.pilot.input : input).axisX() > 0;
      if (!sim.leaving && !sim.fight.locked && next && into && sim.ctl.anim.x >= ENDWALL - END - 4) { sim.leaving = true; app.switchTo(next, { from: 'alley' }); }
    };
    sim.reset();
    return {
      camera: cam,
      enter() { sound.ambience('alley'); app.renderer.setEnvironment(ENV); app.renderer.preloadPalette('alley'); app.setLayers(baked); },
      update(/** @type {number} */ dt) { sim.step(dt, app.input); },
      time(/** @type {number} */ t) { sim.reset(); for (let i = 0, n = Math.round(t / STEP); i < n; i++) sim.step(STEP, IDLE); },
      render(/** @type {any} */ r) {
        sim.life.draw(r.batch, 0, r.camera);
        // the broken screen's picture: blue scanlines at this tick's level, one band torn sideways, the cracks dark
        const sc = screen(), { x, y, w, h } = SCREEN, C = NEON.cyan;
        if (sc.level > 0) {
          r.batch.style({ z: Z.FRONT, occ: 0, emis: Math.round(60 + sc.level * 60), emisGI: 0, outline: null, shade: 'flat' });
          for (let yy = 0; yy < h; yy += 2) {
            const torn = sc.tear >= 0 && yy >= sc.tear && yy < sc.tear + 6, dx = torn ? sc.shift : 0, c = sc.level > 0.8 && yy % 6 === 0 ? C[3] : sc.level > 0.4 ? C[2] : C[1];
            const x0 = Math.max(x, x + dx), x1 = Math.min(x + w, x + w + dx);
            r.batch.rect(x0, y + yy, x1 - x0, 1, torn ? C[3] : c);
          }
          r.batch.style({ z: Z.FRONT, occ: 0, emis: 0, emisGI: 0, outline: null, shade: 'flat' });
          for (const p of CRACKS) r.batch.rect(p[0], p[1], 1, 1, GLASS[0]);
        }
        HERO.draw(r);
        sim.fight.draw(r);
        sim.life.draw(r.batch, 1);
        sim.refl.light(SCREEN_LIGHT.x, SCREEN_LIGHT.y, B.lamps[0].color, SCREEN_LIGHT.radius);
        sim.ps.drawInto(r.batch, r.fx);
        sim.life.drawFx(r.fx);
        sim.life.lights(r);
        sim.fight.lights(r);
        if (sc.level > 0) { SCREEN_LIGHT.intensity = 0.25 + sc.level * 0.45; r.addLight(SCREEN_LIGHT); }
        sim.life.areas(ENV);
      },
      drawUi(/** @type {any} */ ui) { drawSubtitle(ui, W, H); },
      inspect() { const A = sim.ctl.anim; return { scene: 'alley', ...sim.fight.stats(), x: Math.round(A.x), y: Math.round(A.y), vx: Math.round(A.vx), grounded: !!A.grounded, state: A.state, pose: HERO.states.state, floor: FLOOR, walk: WALK_Y, stairs: ST, endwall: ENDWALL, leaving: sim.leaving, warnings: [...B.warnings, ...sim.life.warnings] }; },
      boxes() { const A = sim.ctl.anim; return [{ name: 'hero', role: 'figure', state: HERO.states.state, x: A.x - px(8), y: A.y - HERO.H - 2, w: px(16), h: HERO.H + 2 }]; },
    };
  };
}
