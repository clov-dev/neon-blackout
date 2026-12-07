// @ts-check
// NEON BLACKOUT — the street, drawn to Grok's notes (docs/기획서.md §5):
//
//   shops      the play plane's three shop houses: a coursed concrete wall whose roofline is bitten on one corner, a
//              cornice and a floor band, upper windows that are NOT a grid (dark glass, boarded, smashed, bricked up,
//              one dim lit pane in the whole street), a storefront (shutter down, half up, or open and gutted), a door,
//              a downpipe and rain stains running from every ledge
//   overpass   the mid plane's broken road deck: panels, a lip, a bent railing, two piers to the ground and a snapped
//              end with rebar hanging out of it (it replaces the old diagonal slab, which read as a render fault)
//   pillar     the fore plane's column: a broken top with rebar, a chipped edge, a clamp band and rain streaks, so it
//              reads as a thing in the street and not a bar across the screen
//   props      one trace of life per screen: a dead vending machine, a bicycle against a shop, bags and a tipped crate;
//              a utility pole whose wires sag to the roofs, one of them snapped and hanging
//
// Light is never added here: everything is unlit albedo in whole ramp steps, and the only emissive is the one lit pane.
// Sizes are shares of the plane's own box or whole px through the Scale (S.px). Everything is seeded.
import {
  hash2, rampFrom, shapeRect, shapeFn, formFlat, formPlane, formRelief, formRound, paintSurface, patternOf, OCC_CAST,
} from './engine/pixelcore.js';
import { CONC, GLASS, WARM, METAL, NEON, SIGN_LOOK, signBox } from './art.js';

// ---- ramps (dark -> light) ------------------------------------------------------------------------------------
export const RUST = rampFrom([0x160c0a, 0x2e1812, 0x4a281c, 0x6a3c28], 4);
export const PLY = rampFrom([0x17120e, 0x281e16, 0x3c2e22, 0x544232], 4);
export const FORE = rampFrom([0x06050a, 0x0c0a12, 0x15121d, 0x201b2a], 4);
export const BAG = rampFrom([0x08080c, 0x121218, 0x1e1e28, 0x30303c], 4);
export const SCENE_RAMPS = [RUST, PLY, FORE, BAG];

/** the plan's shapes this module draws (left out of the blockout's own stages) */
export const SCENE_IDS = new Set(['shop_a', 'shop_b', 'shop_c', 'overpass', 'pillar']);

// ---- strokes: 1 px lines, sagging wires, as shapes ------------------------------------------------------------
/** Bresenham from (x0, y0) to (x1, y1) into pts. @param {number[][]} pts */
export function line(pts, x0, y0, x1, y1) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy;
  for (;;) {
    pts.push([x0, y0]);
    if (x0 === x1 && y0 === y1) return pts;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x0 += sx; }
    if (e2 <= dx) { e += dx; y0 += sy; }
  }
}
/** a wire hung from (x0, y0) to (x1, y1) that sags `sag` px at its middle @param {number[][]} pts */
export function sag(pts, x0, y0, x1, y1, s) {
  const n = Math.max(2, Math.ceil(Math.abs(x1 - x0) / 2));
  let px = x0, py = y0;
  for (let i = 1; i <= n; i++) {
    const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t + s * 4 * t * (1 - t);
    line(pts, px, py, x, y); px = x; py = y;
  }
  return pts;
}
/** the px of a list as a shape @param {number[][]} pts */
export function ptsShape(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const on = new Set();
  for (const [x, y] of pts) { on.add(x * 4096 + y); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return shapeFn(x0, y0, x1 - x0 + 1, y1 - y0 + 1, (x, y) => (on.has(x * 4096 + y) ? 1 : 0));
}
/** paint a stroke list flat in one ramp step */
export function stroke(pb, pts, ramp, body, z) {
  if (pts.length) paintSurface(pb, ptsShape(pts), formFlat(), { ramp, body, occ: 0 }, { z, ztest: false });
}
/** rain streaks under a ledge from x0 to x1 at y: seeded 1 px runs a shade darker @param {any} pb */
export function stains(pb, x0, x1, y, len, seed, z, ramp = CONC, body = 1) {
  /** @type {number[][]} */ const pts = [];
  for (let x = x0; x < x1; x++) {
    const h = hash2(x, 3, seed);
    if (h < 0.22) { const l = Math.round(len * (0.35 + hash2(x, 5, seed) * 0.65)); line(pts, x, y, x, y + l); }
  }
  stroke(pb, pts, ramp, body, z);
}

// ---- shops --------------------------------------------------------------------------------------------------------
/**
 * windows: per window [state] picked from the seed unless the look fixes some · storefront kind · roof bites side
 * @type {Record<string, { rows: number, front: 'closed' | 'half' | 'open', bite: -1 | 1, lit: number[] | null, awning?: boolean, pipe: -1 | 1 }>}
 */
const SHOPS = {
  shop_a: { rows: 2, front: 'closed', bite: -1, lit: null, pipe: 1 },
  shop_b: { rows: 2, front: 'half', bite: 1, lit: [1, 0], pipe: -1 },
  shop_c: { rows: 1, front: 'open', bite: 1, lit: null, awning: true, pipe: -1 },
};

/**
 * @param {any} S the Scale @param {any} B the blockout @param {any} plan @param {number} seed
 * @returns {import('./engine/world/bake.js').StageDef}
 */
export function shopStage(S, B, plan, seed) {
  const px = S.px;
  return {
    name: 'art:shops', paint(ctx) {
      for (const s of /** @type {any[]} */ (plan.shapes)) {
        const look = SHOPS[s.id];
        if (!look) continue;
        const layer = B.layerOf[s.plane], pb = ctx.layers[layer];
        if (!pb) { ctx.warn(`art: no layer for ${s.id}`); continue; }
        const z = ctx.defs[layer].z, b = s.shape.box, sd = seed + s.id.charCodeAt(5) * 977;
        const x0 = Math.round(b[0] * pb.w), y0 = Math.round(b[1] * pb.h), w = Math.round(b[2] * pb.w), y1 = Math.round((b[1] + b[3]) * pb.h);
        // the roofline: one corner bitten down in steps (a ruin, not a box)
        const biteW = Math.round(w * 0.32), cellW = px(5);
        const roof = (/** @type {number} */ x) => {
          const k = look.bite > 0 ? x - (x0 + w - biteW) : x0 + biteW - 1 - x;
          if (k < 0) return y0;
          const c = Math.floor(k / cellW), deep = Math.min(1, (k + cellW) / biteW);
          return y0 + Math.round((0.4 + 0.6 * hash2(c, 1, sd)) * deep * px(16));
        };
        const wall = shapeFn(x0, y0, w, y1 - y0, (x, y) => (y >= roof(x) ? 1 : 0));
        paintSurface(pb, wall, formRelief({ shape: wall, round: 2 }), { ramp: CONC, body: 2, pattern: patternOf('courses', { cell: [px(18), px(6)], seed: sd }),
          vary: 0.18, wear: { amount: 0.1 }, occ: OCC_CAST, seed: sd, light: { receive: 0.9 } }, { z, ztest: false });
        // cornice on the whole part of the roof, a floor band over the storefront
        const corn = shapeFn(x0 - 2, y0, w + 4, 3, (x) => (roof(Math.max(x0, Math.min(x0 + w - 1, x))) === y0 ? 1 : 0));
        paintSurface(pb, corn, formPlane({ pitch: 55 }), { ramp: CONC, body: 3, occ: OCC_CAST }, { z, ztest: false });
        const gy = y1 - px(34);   // the storefront's top
        paintSurface(pb, shapeRect(x0, gy - 2, w, 2), formPlane({ pitch: 55 }), { ramp: CONC, body: 3, occ: OCC_CAST }, { z, ztest: false });
        stains(pb, x0, x0 + w, gy, px(9), sd + 3, z - 0.004);
        stains(pb, x0, x0 + w, y0 + 3, px(14), sd + 4, z - 0.004);
        // upper windows: no two neighbours alike, a few never made it (bricked), one pane in the street still lit
        const ww = px(13), wh = px(15), gap = px(9), n = Math.max(1, Math.floor((w - px(10)) / (ww + gap)));
        const left = x0 + Math.round((w - (n * ww + (n - 1) * gap)) / 2);
        for (let r = 0; r < look.rows; r++) {
          const wy = y0 + px(10) + r * (wh + px(9));
          if (wy + wh > gy - px(6)) break;
          for (let i = 0; i < n; i++) {
            const wx = left + i * (ww + gap);
            if (roof(wx) > wy - 2 || roof(wx + ww - 1) > wy - 2) continue;      // the bite took this one
            const h = hash2(i, r, sd + 11);
            const lit = look.lit && look.lit[0] === r && look.lit[1] === i;
            const state = lit ? 'lit' : h < 0.2 ? 'brick' : h < 0.45 ? 'board' : h < 0.7 ? 'smash' : 'dark';
            const ws = sd + r * 31 + i * 7;
            if (state === 'brick') {   // filled in later: a patch of other courses, no recess
              paintSurface(pb, shapeRect(wx, wy, ww, wh), formFlat(), { ramp: CONC, body: 1, pattern: patternOf('courses', { cell: [px(7), px(4)], seed: ws }), vary: 0.3, occ: OCC_CAST, seed: ws }, { z: z - 0.002, ztest: false });
              continue;
            }
            // the recess and the sill
            paintSurface(pb, shapeRect(wx - 1, wy - 1, ww + 2, wh + 2), formFlat(), { ramp: CONC, body: 0, occ: OCC_CAST }, { z: z - 0.002, ztest: false });
            paintSurface(pb, shapeRect(wx - 2, wy + wh + 1, ww + 4, 2), formPlane({ pitch: 55 }), { ramp: CONC, body: 3, occ: OCC_CAST }, { z: z - 0.004, ztest: false });
            stains(pb, wx - 1, wx + ww + 1, wy + wh + 3, px(10), ws, z - 0.004);
            const pane = shapeRect(wx, wy, ww, wh);
            if (state === 'lit') {
              paintSurface(pb, pane, formFlat(), { ramp: WARM, body: 1, emis: 46, occ: 0 }, { z: z - 0.006, ztest: false });
              // a blind half down, a sash bar: the light is a room, not a lamp
              paintSurface(pb, shapeRect(wx, wy, ww, Math.round(wh * 0.4)), formFlat(), { ramp: WARM, body: 0, emis: 24, occ: 0 }, { z: z - 0.008, ztest: false });
              paintSurface(pb, shapeRect(wx + (ww >> 1), wy, 1, wh), formFlat(), { ramp: METAL, body: 1, occ: 0 }, { z: z - 0.008, ztest: false });
            } else if (state === 'board') {   // boards nailed across, one missing
              const miss = Math.floor(hash2(i, r, sd + 13) * 4);
              const boards = shapeFn(wx, wy, ww, wh, (x, y) => { const k = Math.floor((y - wy) / 4); return (y - wy) % 4 < 3 && k !== miss ? 1 : 0; });
              paintSurface(pb, pane, formFlat(), { ramp: GLASS, body: 0, occ: 0 }, { z: z - 0.006, ztest: false });
              paintSurface(pb, boards, formFlat(), { ramp: PLY, body: 2, pattern: patternOf('boards', { cell: [px(10), 3], seed: ws }), vary: 0.4, occ: 0, seed: ws }, { z: z - 0.008, ztest: false });
            } else if (state === 'smash') {   // a black hole, glass teeth left in the corners
              paintSurface(pb, pane, formFlat(), { ramp: GLASS, body: 0, occ: 0 }, { z: z - 0.006, ztest: false });
              const t1 = 2 + Math.floor(hash2(i, r, sd + 17) * 4), t2 = 2 + Math.floor(hash2(i, r, sd + 19) * 4);
              const teeth = shapeFn(wx, wy, ww, wh, (x, y) => { const u = x - wx, v = y - wy; return u + v < t1 || (ww - 1 - u) + (wh - 1 - v) < t2 ? 1 : 0; });
              paintSurface(pb, teeth, formFlat(), { ramp: GLASS, body: 2, occ: 0, light: { gloss: 0.7, receive: 0.7 } }, { z: z - 0.008, ztest: false });
            } else {   // whole dark glass with a sash bar
              paintSurface(pb, pane, formFlat(), { ramp: GLASS, body: 1, occ: 0, light: { gloss: 0.6, receive: 0.7, reflect: 0.2 } }, { z: z - 0.006, ztest: false });
              paintSurface(pb, shapeRect(wx, wy + (wh >> 1), ww, 1), formFlat(), { ramp: CONC, body: 1, occ: 0 }, { z: z - 0.008, ztest: false });
            }
          }
        }
        // the storefront: an opening, a door beside it
        const fx0 = x0 + px(6), dw = px(11), fx1 = x0 + w - px(6) - dw - px(4), fy = gy + px(4);
        paintSurface(pb, shapeRect(fx0 - 1, fy - 1, fx1 - fx0 + 2, y1 - fy + 1), formFlat(), { ramp: CONC, body: 0, occ: OCC_CAST }, { z: z - 0.002, ztest: false });
        const dark = shapeRect(fx0, fy, fx1 - fx0, y1 - fy);
        paintSurface(pb, dark, formFlat(), { ramp: GLASS, body: 0, occ: 0 }, { z: z - 0.004, ztest: false });
        const shut = look.front === 'closed' ? y1 - fy : look.front === 'half' ? Math.round((y1 - fy) * 0.55) : 0;
        if (shut > 0) {   // slats, rust from the bottom rail
          const slats = shapeRect(fx0, fy, fx1 - fx0, shut);
          paintSurface(pb, slats, formPlane({ pitch: 4 }), { ramp: METAL, body: 2, pattern: patternOf('courses', { cell: [fx1 - fx0, 3], seed: sd }), vary: 0.1, wear: { amount: 0.15 }, occ: 0, seed: sd, light: { gloss: 0.35, receive: 0.8 } }, { z: z - 0.006, ztest: false });
          paintSurface(pb, shapeRect(fx0, fy + shut - 2, fx1 - fx0, 2), formFlat(), { ramp: RUST, body: 2, occ: 0 }, { z: z - 0.008, ztest: false });
          stains(pb, fx0, fx1, fy + shut, look.front === 'half' ? px(3) : 0, sd + 5, z - 0.008, RUST, 1);
        } else {          // gutted: glass teeth on the frame, a fallen shelf inside
          paintSurface(pb, shapeRect(fx0, fy, fx1 - fx0, 2), formFlat(), { ramp: METAL, body: 2, occ: 0 }, { z: z - 0.006, ztest: false });
          const tw = fx1 - fx0, th = y1 - fy;
          paintSurface(pb, shapeFn(fx0, fy, tw, th, (x, y) => { const u = x - fx0, v = y - fy; return (u < 5 && v < 9 - u * 1.6) || (tw - u < 6 && v < 6 - (tw - u) * 0.8) ? 1 : 0; }),
            formFlat(), { ramp: GLASS, body: 2, occ: 0, light: { gloss: 0.7 } }, { z: z - 0.008, ztest: false });
          /** @type {number[][]} */ const shelf = [];
          line(shelf, fx0 + 4, y1 - 2, fx0 + Math.round(tw * 0.6), y1 - px(12));
          line(shelf, fx0 + 4, y1 - 3, fx0 + Math.round(tw * 0.6), y1 - px(12) - 1);
          stroke(pb, shelf, METAL, 1, z - 0.006);
        }
        const dx = fx1 + px(4);
        paintSurface(pb, shapeRect(dx - 1, fy - 3, dw + 2, y1 - fy + 3), formFlat(), { ramp: CONC, body: 0, occ: OCC_CAST }, { z: z - 0.002, ztest: false });
        paintSurface(pb, shapeRect(dx, fy - 2, dw, y1 - fy + 2), formRelief({ shape: shapeRect(dx, fy - 2, dw, y1 - fy + 2), round: 1 }),
          { ramp: METAL, body: 1, pattern: patternOf('panels', { cell: [dw, px(9)], seed: sd }), occ: 0, light: { gloss: 0.3 } }, { z: z - 0.004, ztest: false });
        paintSurface(pb, shapeRect(dx + dw - 3, fy + px(12), 2, 1), formFlat(), { ramp: METAL, body: 3, occ: 0 }, { z: z - 0.006, ztest: false });
        if (look.awning) {   // a torn awning over the open front
          const ax0 = fx0 - 2, ax1 = fx1 + 2, ay = gy - 1, ad = px(9);
          const awn = shapeFn(ax0, ay, ax1 - ax0, ad + 3, (x, y) => {
            const v = y - ay, rag = Math.floor(hash2(Math.floor((x - ax0) / 3), 4, sd) * 4), torn = hash2(Math.floor((x - ax0) / 7), 6, sd) < 0.25;
            return v < (torn ? ad - 4 : ad) + (rag & 1) - (rag >> 1) ? 1 : 0;
          });
          paintSurface(pb, awn, formPlane({ pitch: -35 }), { ramp: RUST, body: 2, pattern: patternOf('boards', { cell: [px(7), ad], seed: sd }), vary: 0.25, occ: 0, seed: sd }, { z: z - 0.01, ztest: false });
        }
        // a downpipe down one side, clamped
        const pxp = look.pipe > 0 ? x0 + w - 4 : x0 + 2;
        paintSurface(pb, shapeRect(pxp, roof(pxp) + 2, 2, y1 - roof(pxp) - 2), formRound({ of: 'cylinder', box: [pxp, roof(pxp) + 2, 2, y1 - roof(pxp) - 2] }), { ramp: METAL, body: 2, occ: 0, light: { gloss: 0.5 } }, { z: z - 0.01, ztest: false });
        for (let y = roof(pxp) + px(10); y < y1 - 4; y += px(24)) paintSurface(pb, shapeRect(pxp - 1, y, 4, 1), formFlat(), { ramp: METAL, body: 3, occ: 0 }, { z: z - 0.012, ztest: false });
      }
    },
  };
}

// ---- overpass (mid plane) ---------------------------------------------------------------------------------------
/**
 * @param {any} S @param {any} B @param {any} plan @param {number} seed
 * @returns {import('./engine/world/bake.js').StageDef}
 */
export function overpassStage(S, B, plan, seed) {
  const px = S.px;
  return {
    name: 'art:overpass', paint(ctx) {
      const s = /** @type {any[]} */ (plan.shapes).find((q) => q.id === 'overpass');
      if (!s) return;
      const layer = B.layerOf[s.plane], pb = ctx.layers[layer];
      if (!pb) { ctx.warn('art: no layer for overpass'); return; }
      const z = ctx.defs[layer].z - 0.01, b = s.shape.box, sd = seed + 4441;
      const x0 = Math.round(b[0] * pb.w), y0 = Math.round(b[1] * pb.h), w = Math.round(b[2] * pb.w), h = Math.max(px(12), Math.round(b[3] * pb.h));
      const foot = Math.round(0.92 * pb.h);
      // the snapped end: each 2-row band ends at its own x
      const end = (/** @type {number} */ y) => x0 + w - Math.round(hash2(Math.floor((y - y0) / 2), 1, sd) * px(9));
      // piers first (the deck sits on them)
      for (const f of [0.2, 0.6]) {
        const pw = px(8), pxx = x0 + Math.round(w * f);
        const box = [pxx, y0 + h, pw, foot - y0 - h];
        paintSurface(pb, shapeRect(pxx, y0 + h, pw, foot - y0 - h), formRound({ of: 'cylinder', box, bands: 3 }), { ramp: CONC, body: 2, wear: { amount: 0.12 }, occ: 0, seed: sd + pxx }, { z: z + 0.004, ztest: false });
        paintSurface(pb, shapeRect(pxx - 2, y0 + h, pw + 4, 3), formPlane({ pitch: -30 }), { ramp: CONC, body: 1, occ: 0 }, { z: z + 0.002, ztest: false });
        stains(pb, pxx, pxx + pw, y0 + h + 3, px(26), sd + pxx, z);
      }
      // the deck: two long panel courses, a lit lip on top, a shade band under it
      const deck = shapeFn(x0, y0, w, h, (x, y) => (x < end(y) ? 1 : 0));
      paintSurface(pb, deck, formFlat({ origin: [x0, y0 + h] }), { ramp: CONC, body: 2, pattern: patternOf('panels', { cell: [px(30), Math.ceil(h / 2)], seed: sd }), vary: 0.2, wear: { amount: 0.12 }, occ: 0, seed: sd }, { z, ztest: false });
      paintSurface(pb, shapeFn(x0, y0, w, 2, (x, y) => (x < end(y) ? 1 : 0)), formPlane({ pitch: 60 }), { ramp: CONC, body: 3, occ: 0 }, { z: z - 0.002, ztest: false });
      paintSurface(pb, shapeFn(x0, y0 + h - 2, w, 2, (x, y) => (x < end(y) ? 1 : 0)), formPlane({ pitch: -60 }), { ramp: CONC, body: 0, occ: 0 }, { z: z - 0.002, ztest: false });
      stains(pb, x0, x0 + w - px(10), y0 + h, px(6), sd + 7, z - 0.002);
      // the railing: posts, a top rail that stops short, the last post bent out
      /** @type {number[][]} */ const rail = [];
      const railEnd = x0 + w - px(22);
      for (let x = x0 + 2; x < railEnd; x += px(9)) line(rail, x, y0 - 1, x, y0 - px(6));
      line(rail, x0, y0 - px(6), railEnd - px(6), y0 - px(6));
      line(rail, railEnd, y0 - 1, railEnd + px(5), y0 - px(5));
      sag(rail, railEnd - px(6), y0 - px(6), railEnd + px(5), y0 - px(5), px(3));
      stroke(pb, rail, METAL, 2, z - 0.004);
      // rebar out of the break, bent down by its own weight
      /** @type {number[][]} */ const bars = [];
      for (let k = 0; k < 5; k++) {
        const y = y0 + 2 + Math.round((h - 4) * (k / 4)), x = end(y) - 1, l = px(6) + Math.round(hash2(k, 3, sd) * px(10));
        sag(bars, x, y, x + Math.round(l * 0.6), y + Math.round(l * 0.8), Math.round(l * 0.3));
      }
      stroke(pb, bars, RUST, 2, z - 0.004);
    },
  };
}

// ---- the fore pillar ----------------------------------------------------------------------------------------------
/**
 * @param {any} S @param {any} B @param {any} plan @param {number} seed
 * @returns {import('./engine/world/bake.js').StageDef}
 */
export function pillarStage(S, B, plan, seed) {
  const px = S.px;
  return {
    name: 'art:pillar', paint(ctx) {
      const s = /** @type {any[]} */ (plan.shapes).find((q) => q.id === 'pillar');
      if (!s) return;
      const layer = B.layerOf[s.plane], pb = ctx.layers[layer];
      if (!pb) { ctx.warn('art: no layer for pillar'); return; }
      const z = ctx.defs[layer].z, b = s.shape.box, sd = seed + 777;
      const w = Math.max(px(10), Math.round(b[2] * pb.w)), x0 = Math.round(b[0] * pb.w), top = Math.round(0.1 * pb.h), y1 = pb.h;
      // the top snapped in bites, a chip out of the left edge two fifths down
      const topAt = (/** @type {number} */ x) => top + Math.round(hash2(Math.floor((x - x0) / 2), 1, sd) * px(7));
      const chipY = Math.round(pb.h * 0.42), chipH = px(14);
      const col = shapeFn(x0, top, w, y1 - top, (x, y) => {
        if (y < topAt(x)) return 0;
        const d = y - chipY;
        if (d >= 0 && d < chipH && x - x0 < Math.min(d, chipH - d) * 0.45) return 0;
        return 1;
      });
      paintSurface(pb, col, formRound({ of: 'cylinder', box: [x0, top, w, y1 - top], bands: 3 }), { ramp: FORE, body: 1, wear: { amount: 0.1 }, occ: OCC_CAST, seed: sd }, { z, ztest: false });
      // a clamp band, rain streaks down the lit side, rebar out of the break
      paintSurface(pb, shapeRect(x0 - 1, Math.round(pb.h * 0.6), w + 2, 3), formRound({ of: 'cylinder', box: [x0 - 1, Math.round(pb.h * 0.6), w + 2, 3], bands: 3 }), { ramp: FORE, body: 2, occ: OCC_CAST }, { z: z - 0.004, ztest: false });
      /** @type {number[][]} */ const streak = [];
      for (let k = 0; k < 3; k++) {
        const x = x0 + 1 + Math.round(hash2(k, 2, sd) * (w * 0.45)), y = topAt(x) + px(8) + Math.round(hash2(k, 4, sd) * px(60));
        line(streak, x, y, x, y + px(20) + Math.round(hash2(k, 6, sd) * px(40)));
      }
      stroke(pb, streak, FORE, 2, z - 0.002);
      /** @type {number[][]} */ const bars = [];
      sag(bars, x0 + 1, topAt(x0 + 1), x0 - px(3), top - px(9), -px(2));
      line(bars, x0 + (w >> 1), topAt(x0 + (w >> 1)), x0 + (w >> 1) + 1, top - px(14));
      sag(bars, x0 + w - 2, topAt(x0 + w - 2), x0 + w + px(4), top - px(5), -px(3));
      stroke(pb, bars, FORE, 3, z - 0.002);
    },
  };
}

// ---- props: one trace of life per screen ------------------------------------------------------------------------
/**
 * @param {any} S @param {any} B @param {any} plan @param {number} seed
 * @returns {import('./engine/world/bake.js').StageDef}
 */
export function propStage(S, B, plan, seed) {
  const px = S.px;
  return {
    name: 'art:props', paint(ctx) {
      const layer = B.layerOf.play, pb = ctx.layers[layer];
      if (!pb) { ctx.warn('art: no play layer'); return; }
      const z = ctx.defs[layer].z - 0.02, W = pb.w, gy = Math.floor((0.89 * pb.h) / 8) * 8;
      const box = (/** @type {string} */ id) => /** @type {any[]} */ (plan.shapes).find((q) => q.id === id)?.shape.box;
      // screen 1: a dead vending machine beside the first shop
      {
        const vw = px(16), vh = px(34), vx = Math.round(0.226 * W), vy = gy - vh, sd = seed + 91;
        const body = shapeRect(vx, vy, vw, vh);
        paintSurface(pb, body, formRelief({ shape: body, round: 2 }), { ramp: METAL, body: 2, wear: { amount: 0.18 }, occ: 0, seed: sd, light: { gloss: 0.4 } }, { z, ztest: false });
        const gw = vw - px(7), gh = Math.round(vh * 0.52);
        paintSurface(pb, shapeRect(vx + 2, vy + 3, gw, gh), formFlat(), { ramp: GLASS, body: 1, occ: 0, light: { gloss: 0.7, reflect: 0.25 } }, { z: z - 0.004, ztest: false });
        for (let k = 1; k < 4; k++) paintSurface(pb, shapeRect(vx + 3, vy + 3 + Math.round((gh * k) / 4), gw - 2, 1), formFlat(), { ramp: GLASS, body: 2, occ: 0 }, { z: z - 0.006, ztest: false });
        // a crack across the glass
        /** @type {number[][]} */ const crack = [];
        line(crack, vx + 3, vy + 6, vx + 2 + Math.round(gw * 0.6), vy + 3 + Math.round(gh * 0.45));
        line(crack, vx + 2 + Math.round(gw * 0.6), vy + 3 + Math.round(gh * 0.45), vx + gw, vy + gh - 1);
        stroke(pb, crack, GLASS, 3, z - 0.008);
        paintSurface(pb, shapeRect(vx + vw - px(4), vy + 4, 2, px(9)), formFlat(), { ramp: METAL, body: 1, occ: 0 }, { z: z - 0.004, ztest: false });
        paintSurface(pb, shapeRect(vx + 2, gy - px(8), vw - px(6), px(4)), formFlat(), { ramp: GLASS, body: 0, occ: 0 }, { z: z - 0.004, ztest: false });
        stains(pb, vx, vx + vw, vy + vh - px(6), px(5), sd, z - 0.004, RUST, 1);
      }
      // a utility pole between the first two shops: wires to both roofs, one snapped and hanging
      const sa = box('shop_a'), sb = box('shop_b');
      if (sa && sb) {
        const pw = 3, pxx = Math.round(0.352 * W), top = Math.round(0.24 * pb.h), sd = seed + 92;
        paintSurface(pb, shapeRect(pxx, top, pw, gy - top), formRound({ of: 'cylinder', box: [pxx, top, pw, gy - top], bands: 3 }), { ramp: PLY, body: 1, occ: 0, seed: sd }, { z, ztest: false });
        const arm = top + px(6), aw = px(14);
        paintSurface(pb, shapeRect(pxx - aw, arm, aw * 2 + pw, 2), formFlat(), { ramp: PLY, body: 2, occ: 0 }, { z: z - 0.002, ztest: false });
        paintSurface(pb, shapeRect(pxx + pw, arm + px(10), px(7), px(9)), formRelief({ shape: shapeRect(pxx + pw, arm + px(10), px(7), px(9)), round: 1 }), { ramp: METAL, body: 2, occ: 0 }, { z: z - 0.002, ztest: false });
        /** @type {number[][]} */ const wires = [];
        const ax = Math.round((sa[0] + sa[2]) * W) - 3, ay = Math.round(sa[1] * pb.h) + 2;
        const bx = Math.round(sb[0] * W) + 3, by = Math.round(sb[1] * pb.h) + 2;
        sag(wires, pxx - aw + 1, arm - 1, ax, ay, px(16));
        sag(wires, pxx - aw + 5, arm - 1, ax, ay + 4, px(22));
        sag(wires, pxx + pw + aw - 2, arm - 1, bx, by, px(18));
        // the snapped one: from the arm's end it hangs and curls on the ground
        sag(wires, pxx + pw + aw - 6, arm - 1, pxx + pw + aw + px(10), gy - px(3), px(10));
        line(wires, pxx + pw + aw + px(10), gy - px(3), pxx + pw + aw + px(18), gy - 1);
        stroke(pb, wires, BAG, 1, z - 0.004);
        for (const ix of [pxx - aw + 1, pxx - aw + 5, pxx + pw + aw - 2, pxx + pw + aw - 6]) paintSurface(pb, shapeRect(ix - 1, arm - 3, 2, 2), formFlat(), { ramp: CONC, body: 3, occ: 0 }, { z: z - 0.006, ztest: false });
      }
      // screen 2: a bicycle against the second shop, its front wheel buckled
      if (sb) {
        const r = px(8), cy = gy - r - 1, rx = Math.round((sb[0] + 0.012) * W) + r, fx = rx + Math.round(r * 2.5), sd = seed + 93;
        /** @type {number[][]} */ const bike = [];
        for (let a = 0; a < 64; a++) {
          const t = (a / 64) * Math.PI * 2, t2 = ((a + 1) / 64) * Math.PI * 2;
          line(bike, rx + Math.cos(t) * r, cy + Math.sin(t) * r, rx + Math.cos(t2) * r, cy + Math.sin(t2) * r);
          const k = 1 + 0.18 * Math.sin(t * 2 + 1), k2 = 1 + 0.18 * Math.sin(t2 * 2 + 1);
          line(bike, fx + Math.cos(t) * r * 0.82 * k, cy + Math.sin(t) * r, fx + Math.cos(t2) * r * 0.82 * k2, cy + Math.sin(t2) * r);
        }
        const seat = [rx + Math.round(r * 0.8), cy - Math.round(r * 1.25)], head = [fx - Math.round(r * 0.45), cy - Math.round(r * 1.35)], crank = [rx + Math.round(r * 1.2), cy];
        line(bike, rx, cy, seat[0], seat[1]); line(bike, rx, cy, crank[0], crank[1]); line(bike, crank[0], crank[1], seat[0], seat[1]);
        line(bike, crank[0], crank[1], head[0], head[1]); line(bike, seat[0], seat[1] + 2, head[0], head[1] + 1); line(bike, head[0], head[1], fx, cy);
        line(bike, seat[0] - 2, seat[1] - 1, seat[0] + 2, seat[1] - 1);
        line(bike, head[0], head[1], head[0] - 2, head[1] - 3); line(bike, head[0] - 2, head[1] - 3, head[0] + 1, head[1] - 4);
        stroke(pb, bike, METAL, 3, z - 0.006);
        paintSurface(pb, shapeRect(rx - 1, cy - 1, 2, 2), formFlat(), { ramp: METAL, body: 3, occ: 0 }, { z: z - 0.008, ztest: false });
        void sd;
      }
      // screen 3: bags and a tipped crate where the street meets the last shop
      {
        const cx = Math.round(0.735 * W), sd = seed + 94;
        const cw = px(15), ch = px(11);
        const crate = shapeFn(cx, gy - ch - 3, cw + 3, ch + 3, (x, y) => { const u = x - cx, v = gy - y; return v > 0 && v <= ch + Math.round(u * 0.2) - 2 && u < cw ? 1 : 0; });
        paintSurface(pb, crate, formRelief({ shape: crate, round: 1 }), { ramp: PLY, body: 2, pattern: patternOf('boards', { cell: [cw, 3], seed: sd }), vary: 0.3, occ: 0, seed: sd }, { z, ztest: false });
        for (const [bx, br, bh] of [[cx - px(14), px(8), px(10)], [cx - px(5), px(7), px(8)], [cx + cw + px(2), px(9), px(11)]]) {
          const bag = shapeFn(bx - br, gy - bh, br * 2, bh, (x, y) => { const u = (x + 0.5 - bx) / br, v = (gy - y - 0.5) / bh; return u * u + (v - 0.15) * (v - 0.15) * 1.1 < 1 && v >= 0 ? 1 : 0; });
          paintSurface(pb, bag, formRound({ of: 'dome', box: [bx - br, gy - bh, br * 2, bh], bands: 3 }), { ramp: BAG, body: 1, occ: 0, light: { gloss: 0.8, receive: 0.9 } }, { z: z - 0.002, ztest: false });
          paintSurface(pb, shapeRect(bx - 1, gy - bh - 2, 2, 3), formFlat(), { ramp: BAG, body: 2, occ: 0 }, { z: z - 0.004, ztest: false });
        }
      }
    },
  };
}

// ---- sign mounts: what ties each sign to its wall -----------------------------------------------------------------
/**
 * Clips at the plate's top and bottom, a cable that leaves it (into a conduit, up to the roof, or hanging loose), a
 * hanger arm for the ring, and rust that has run down the wall under each plate.
 * @param {any} S @param {any} B @param {any} plan @param {number} seed
 * @returns {import('./engine/world/bake.js').StageDef}
 */
export function signMountStage(S, B, plan, seed) {
  const px = S.px;
  return {
    name: 'art:sign-mounts', paint(ctx) {
      for (const s of /** @type {any[]} */ (plan.shapes)) {
        const look = SIGN_LOOK[s.id];
        if (!look) continue;
        const layer = B.layerOf[s.plane], pb = ctx.layers[layer];
        if (!pb) continue;
        const zw = ctx.defs[layer].z, zs = zw - 0.034, sd = seed + s.id.length * 53;
        const [x0, y0, w, h, cx] = signBox(s, pb, px, look.kind, look.glyphs);
        const gy = Math.floor((0.89 * pb.h) / 8) * 8;
        stains(pb, x0 + 1, x0 + w - 1, y0 + h, px(16), sd, zw - 0.014, RUST, 1);
        /** @type {number[][]} */ const steel = [], cable = [];
        if (look.kind === 'ring') {   // a hanger arm out of the wall with a brace under it
          const ay = y0 - px(6), ax = cx - px(12);
          line(steel, ax, ay, cx + 1, ay); line(steel, ax, ay + 1, cx + 1, ay + 1);
          line(steel, ax, ay + px(9), cx - 3, ay + 2);
          paintSurface(pb, shapeRect(ax - 1, ay - 2, 3, px(13)), formFlat(), { ramp: METAL, body: 1, occ: 0 }, { z: zs, ztest: false });
          sag(cable, cx + 2, y0 + h - 3, cx + px(9), gy - px(26), px(5));
          line(cable, cx + px(9), gy - px(26), cx + px(9), gy - 2);
        } else {
          for (const cy of [y0 + 2, y0 + h - 4]) { line(steel, x0 - 2, cy, x0 + 1, cy); line(steel, x0 + w - 2, cy, x0 + w + 1, cy); line(steel, x0 - 2, cy + 1, x0 - 2, cy + 1); line(steel, x0 + w + 1, cy + 1, x0 + w + 1, cy + 1); }
          if (s.plane === 'play' && look.kind === 'vertical') {        // into a conduit down the wall
            const kx = x0 - px(7);
            sag(cable, x0 + 3, y0 + h, kx, y0 + h + px(10), px(4));
            line(cable, kx, y0 + h + px(10), kx, gy - px(10));
            paintSurface(pb, shapeRect(kx - 2, gy - px(10), 5, px(7)), formRelief({ shape: shapeRect(kx - 2, gy - px(10), 5, px(7)), round: 1 }), { ramp: METAL, body: 2, occ: 0 }, { z: zs, ztest: false });
          } else if (look.kind === 'band') {                         // up over the cornice to the roof
            sag(cable, x0 + w - 2, y0 + h - 2, x0 + w + px(12), y0 - px(12), px(7));
          } else {                                                     // cut loose: it hangs and sways in nothing
            sag(cable, x0 + w - 4, y0 + h, x0 + w + px(5), y0 + h + px(20), px(6));
            sag(cable, x0 + 4, y0 + h, x0 - px(2), y0 + h + px(9), px(3));
          }
        }
        stroke(pb, steel, METAL, 3, zs);
        stroke(pb, cable, BAG, 1, zs + 0.002);
        void sd;
      }
    },
  };
}

// ---- the workshop's front: where the street begins ------------------------------------------------------------------
/**
 * The owner's shop at the street's left end: a narrow brick front, the old sign over the door gone dark, the door
 * ajar with the work lamp's amber in the gap (the plan's lamp there is that light), a step. Walk into it: the workshop.
 * @param {any} S @param {any} B @param {any} plan @param {number} seed
 * @returns {import('./engine/world/bake.js').StageDef}
 */
/** the front's box on the play plane, in shares of the street (not a plan shape: its tone would cost palette) */
export const HOME_BOX = [0, 0.4, 0.072, 0.49];
/** where its door's light sits (shares) */
export const HOME_LAMP = { x: 0.02, y: 0.8, radius: 0.12 };
export function homeStage(S, B, plan, seed) {
  const px = S.px;
  return {
    name: 'art:home', paint(ctx) {
      const layer = B.layerOf.play, pb = ctx.layers[layer];
      if (!pb) return;
      const z = ctx.defs[layer].z, b = HOME_BOX, sd = seed + 313;
      const x1 = Math.round((b[0] + b[2]) * pb.w), y0 = Math.round(b[1] * pb.h), gy = Math.floor((0.89 * pb.h) / 8) * 8;
      const wall = shapeRect(0, y0, x1, gy - y0);
      paintSurface(pb, wall, formRelief({ shape: wall, round: 2 }), { ramp: CONC, body: 2, pattern: patternOf('courses', { cell: [px(12), px(5)], seed: sd }), vary: 0.25, wear: { amount: 0.1 }, occ: OCC_CAST, seed: sd }, { z, ztest: false });
      paintSurface(pb, shapeRect(0, y0, x1 + 3, 3), formPlane({ pitch: 55 }), { ramp: CONC, body: 3, occ: OCC_CAST }, { z: z - 0.002, ztest: false });
      stains(pb, 0, x1, y0 + 3, px(16), sd, z - 0.004);
      // a high window, boarded
      const wx = Math.round(x1 * 0.55), wy = y0 + px(10), ww = px(14), wh = px(16);
      paintSurface(pb, shapeRect(wx - 1, wy - 1, ww + 2, wh + 2), formFlat(), { ramp: CONC, body: 0, occ: OCC_CAST }, { z: z - 0.004, ztest: false });
      paintSurface(pb, shapeFn(wx, wy, ww, wh, (x, y) => ((y - wy) % 4 < 3 ? 1 : 0)), formFlat(), { ramp: PLY, body: 2, pattern: patternOf('boards', { cell: [px(10), 3], seed: sd }), vary: 0.4, occ: 0, seed: sd }, { z: z - 0.006, ztest: false });
      // the door: frame, the amber of the lamp inside in the gap, the slab swung in
      const dx = px(10), dw = px(22), dh = px(40), dy = gy - dh;
      paintSurface(pb, shapeRect(dx - 2, dy - 2, dw + 4, dh + 2), formRelief({ shape: shapeRect(dx - 2, dy - 2, dw + 4, dh + 2), round: 1 }), { ramp: CONC, body: 3, occ: OCC_CAST }, { z: z - 0.004, ztest: false });
      paintSurface(pb, shapeRect(dx, dy, dw, dh), formFlat(), { ramp: WARM, body: 0, emis: 70, occ: 0 }, { z: z - 0.006, ztest: false });
      paintSurface(pb, shapeRect(dx + px(5), dy, dw - px(5), dh), formPlane({ yaw: -25 }), { ramp: METAL, body: 2, pattern: patternOf('panels', { cell: [dw, px(14)], seed: sd }), wear: { amount: 0.15 }, occ: 0, seed: sd }, { z: z - 0.008, ztest: false });
      paintSurface(pb, shapeRect(dx - 3, gy - 2, dw + 6, 2), formPlane({ pitch: 60 }), { ramp: CONC, body: 3, occ: OCC_CAST }, { z: z - 0.01, ztest: false });
      // the shop's own sign over the door, its tubes dark
      const sx = dx - 2, sy = dy - px(18), sw = dw + px(12), sh = px(12);
      paintSurface(pb, shapeRect(sx, sy, sw, sh), formRelief({ shape: shapeRect(sx, sy, sw, sh), round: 1 }), { ramp: METAL, body: 1, occ: 0 }, { z: z - 0.01, ztest: false });
      /** @type {number[][]} */ const tube = [];
      for (let k = 0; k < 3; k++) { const gx = sx + 4 + k * Math.round((sw - 8) / 3), gw = Math.round((sw - 8) / 3) - 3; line(tube, gx, sy + 3, gx, sy + sh - 4); line(tube, gx, sy + (k % 2 ? 3 : sh - 4), gx + gw, sy + (k % 2 ? 3 : sh - 4)); line(tube, gx + gw, sy + 3, gx + gw, sy + ((sh - 1) >> 1)); }
      stroke(pb, tube, NEON.amber, 0, z - 0.012);
    },
  };
}
