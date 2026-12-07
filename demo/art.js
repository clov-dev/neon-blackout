// @ts-check
// NEON BLACKOUT — the art that the plan's flat boxes cannot say, drawn from code.
//
//   towers   the mid plane's dead high-rises: a lit front face and a shade side face, a grid of dark windows, a few
//            windows still lit (warm or teal, emissive), broken tops on some, a rooftop box and an antenna
//   signs    neon signs on the play and mid planes: a dark metal plate with glyph strokes in emissive tube colour.
//            Glyphs are abstract (seeded 2 px strokes on a 4 x 4 grid), never real text
//
// Every size is a share of the plane's own box (plan places) or whole px through the Scale (S.px), so the art follows
// the frame. Everything is seeded: the same seed draws the same city.
import {
  hash2, rampFrom, shapeRect, shapeFn, formFlat, formPlane, formRelief, paintSurface, patternOf, PAT,
} from './engine/pixelcore.js';

// ---- ramps (dark -> light) ------------------------------------------------------------------------------------
export const CONC = rampFrom([0x110f1a, 0x1e1a2c, 0x2e283f, 0x403854, 0x564c6c, 0x6e6488], 6);
export const GLASS = rampFrom([0x07070e, 0x10121e, 0x1a2032, 0x2a3650], 4);
export const WARM = rampFrom([0x6a3a14, 0xc07a30, 0xf4b45c, 0xffe2a4], 4);
export const TEAL = rampFrom([0x0e3a42, 0x24868c, 0x72dcd2, 0xcafaf0], 4);
export const METAL = rampFrom([0x09090e, 0x16161f, 0x262633, 0x3c3c4c], 4);
/** every place's grade: a little more exposure than the engine's 1, the same in all of them (one city) */
export const GRADE = { exposure: 1.12 };
export const NEON = {
  pink: rampFrom([0x5a0c2c, 0xc0206a, 0xff4c9a, 0xffc4de], 4),
  cyan: rampFrom([0x0a3a4e, 0x18a4cc, 0x5cf0ff, 0xd4ffff], 4),
  amber: rampFrom([0x5a3008, 0xd08020, 0xffc050, 0xfff0c4], 4),
  violet: rampFrom([0x2e0e48, 0x7c2ecc, 0xc280ff, 0xf0dcff], 4),
};
export const ART_RAMPS = [CONC, GLASS, WARM, TEAL, METAL, ...Object.values(NEON)];

/** the plan's shapes this module draws itself (left out of the blockout's own stages) */
export const ART_IDS = new Set(['tower_a', 'tower_b', 'tower_c', 'neon_pink', 'neon_cyan', 'neon_amber', 'neon_violet']);

// ---- towers ---------------------------------------------------------------------------------------------------
/** [x, top, width, broken?] as shares of the mid plane's box; every foot stands at FOOT */
const TOWERS = [
  [0.015, 0.20, 0.085, 0], [0.115, 0.36, 0.055, 1], [0.205, 0.28, 0.07, 0], [0.40, 0.08, 0.11, 0],
  [0.545, 0.32, 0.06, 1], [0.64, 0.18, 0.085, 0], [0.76, 0.40, 0.05, 1], [0.835, 0.14, 0.095, 0], [0.955, 0.30, 0.045, 0],
];
const FOOT = 0.92;

/**
 * @param {any} S the Scale  @param {any} B the blockout  @param {number} seed
 * @returns {import('./engine/world/bake.js').StageDef}
 */
export function towerStage(S, B, seed) {
  const px = S.px;
  return {
    name: 'art:towers', paint(ctx) {
      const layer = B.layerOf.mid, pb = ctx.layers[layer];
      if (!pb) { ctx.warn('art: no mid layer'); return; }
      const z = ctx.defs[layer].z;
      TOWERS.forEach(([fx, ft, fw, broken], i) => {
        const s = seed + i * 97;
        const x0 = Math.round(fx * pb.w), w = Math.max(px(18), Math.round(fw * pb.w)), y1 = Math.round(FOOT * pb.h);
        const top = Math.round(ft * pb.h), side = Math.max(3, Math.round(w * 0.2));
        // window grid: each tower its own cell
        const cw = px(8) + (i % 3), ch = px(10) + ((i >> 1) % 2), ww = cw - 3, wh = ch - 4, mx = px(4);
        // a broken top: the roofline steps down in seeded bites
        const roof = (/** @type {number} */ x) => {
          if (!broken) return top;
          const k = Math.floor((x - x0) / px(5));
          return top + Math.round(hash2(k, i, s) * px(22)) * (hash2(k + 9, i, s) > 0.35 ? 1 : 0);
        };
        const inFront = (/** @type {number} */ x, /** @type {number} */ y) => (x >= x0 && x < x0 + w - side && y >= roof(x) && y < y1 ? 1 : 0);
        const inSide = (/** @type {number} */ x, /** @type {number} */ y) => (x >= x0 + w - side && x < x0 + w && y >= roof(x) + 2 && y < y1 ? 1 : 0);
        const front = shapeFn(x0, top, w - side, y1 - top, inFront), sideS = shapeFn(x0 + w - side, top, side, y1 - top, inSide);
        const body = { ramp: CONC, body: 2 + (i % 2), pattern: patternOf('grain', { seed: s }), wear: 0.08, occ: 0, seed: s };
        paintSurface(pb, front, formFlat({ origin: [x0, y1] }), body, { z, ztest: false });
        paintSurface(pb, sideS, formPlane({ origin: [x0 + w - side, y1], yaw: -62 }), { ...body, body: 1 }, { z: z + 0.004, ztest: false });
        // windows: dark glass, a few still lit
        const cell = (/** @type {number} */ x, /** @type {number} */ y) => [Math.floor((x - x0 - mx) / cw), Math.floor((y - top - mx) / ch)];
        const isWin = (/** @type {number} */ x, /** @type {number} */ y) => {
          if (!inFront(x, y) || x < x0 + mx || x >= x0 + w - side - mx + 1 || y < roof(x) + mx || y > y1 - px(10)) return 0;
          const lx = (x - x0 - mx) % cw, ly = (y - top - mx) % ch;
          return lx < ww && ly < wh ? 1 : 0;
        };
        const litOf = (/** @type {number} */ x, /** @type {number} */ y) => { const [a, b] = cell(x, y); return hash2(a, b, s + 5); };
        // the grid breaks: a cell in [.05, .16) is bricked up (wall), one in [.16, .185) is blown out (the black spreads
        // over its mullions into a wider hole)
        const blown = (/** @type {number} */ x, /** @type {number} */ y) => {
          if (!inFront(x, y) || x < x0 + mx - 1 || x >= x0 + w - side - mx + 2 || y < roof(x) + mx - 1 || y > y1 - px(10)) return 0;
          const [a, b] = cell(x, y), v = hash2(a, b, s + 5);
          return v >= 0.16 && v < 0.185 ? 1 : 0;
        };
        const dark = shapeFn(x0, top, w - side, y1 - top, (x, y) => { const v = litOf(x, y); return isWin(x, y) && v >= 0.16 ? 1 : 0; });
        paintSurface(pb, shapeFn(x0, top, w - side, y1 - top, blown), formFlat(), { ramp: GLASS, body: 0, occ: 0 }, { z: z - 0.001, ztest: false });
        paintSurface(pb, dark, formFlat({ origin: [x0, y1] }), { ramp: GLASS, body: 1, occ: 0, light: { gloss: 0.5, receive: 0.6 }, seed: s }, { z: z - 0.002, ztest: false });
        const warm = shapeFn(x0, top, w - side, y1 - top, (x, y) => (isWin(x, y) && litOf(x, y) < 0.03 ? 1 : 0));
        const teal = shapeFn(x0, top, w - side, y1 - top, (x, y) => { const v = litOf(x, y); return isWin(x, y) && v >= 0.03 && v < 0.05 ? 1 : 0; });
        paintSurface(pb, warm, formFlat(), { ramp: WARM, body: 2, emis: 64, occ: 0 }, { z: z - 0.002, ztest: false });
        paintSurface(pb, teal, formFlat(), { ramp: TEAL, body: 2, emis: 64, occ: 0 }, { z: z - 0.002, ztest: false });
        // rooftop: a plant box and an antenna on the whole towers
        if (!broken) {
          const bw = Math.round(w * 0.35), bx = x0 + Math.round(w * (0.15 + 0.3 * hash2(i, 3, s))), bh = px(7);
          paintSurface(pb, shapeRect(bx, top - bh, bw, bh), formFlat({ origin: [bx, top] }), { ramp: CONC, body: 1, pattern: patternOf('panels', { cell: [px(6), px(4)], seed: s }), occ: 0 }, { z, ztest: false });
          const ax = x0 + Math.round(w * (0.6 + 0.25 * hash2(i, 7, s))), ah = px(16 + Math.round(hash2(i, 8, s) * 18));
          paintSurface(pb, shapeRect(ax, top - ah, 2, ah), formFlat(), { ramp: METAL, body: 2, occ: 0 }, { z, ztest: false });
        }
      });
    },
  };
}

// ---- neon signs -----------------------------------------------------------------------------------------------
/**
 * One abstract glyph: 2 px strokes on a 4 x 4 grid of 2 px units (8 x 8 px), seeded. Never real text.
 * @param {number} seed @returns {(u: number, v: number) => boolean}  u, v in px 0..7
 */
function glyph(seed) {
  /** @type {Set<number>} */ const on = new Set();
  const strokes = 3 + Math.floor(hash2(seed, 1, 71) * 3);
  for (let k = 0; k < strokes; k++) {
    const horiz = hash2(seed, k, 3) > 0.5, at = Math.floor(hash2(seed, k, 5) * 4);
    const a = Math.floor(hash2(seed, k, 7) * 2), b = Math.min(3, a + 2 + Math.floor(hash2(seed, k, 9) * 2));
    for (let t = a; t <= b; t++) on.add(horiz ? at * 4 + t : t * 4 + at);
  }
  return (u, v) => on.has(Math.floor(v / 2) * 4 + Math.floor(u / 2));
}

/**
 * Where a sign's plate sits on its layer: [x0, y0, w, h, cx, cy] px. Shared with scene-art.js (its mounts).
 * @param {any} s a plan shape @param {{ w: number, h: number }} pb @param {(n: number) => number} px
 * @param {'vertical' | 'band' | 'ring'} kind @param {number} glyphs
 */
export function signBox(s, pb, px, kind, glyphs) {
  const b = s.shape.box, g = 8, pad = 4;
  const cx = Math.round((b[0] + b[2] / 2) * pb.w), cy = Math.round((b[1] + b[3] / 2) * pb.h);
  let w, h;
  if (kind === 'vertical') { w = g + pad * 2; h = glyphs * (g + 2) - 2 + pad * 2; }
  else if (kind === 'band') { w = glyphs * (g + 2) - 2 + pad * 2; h = g + pad * 2; }
  else { w = px(34); h = px(34); }
  return [cx - (w >> 1), cy - (h >> 1), w, h, cx, cy];
}
/** each sign's look, by plan id @type {Record<string, { tube: number[], kind: 'vertical' | 'band' | 'ring', glyphs: number }>} */
export const SIGN_LOOK = {
  neon_pink: { tube: NEON.pink, kind: 'vertical', glyphs: 4 },
  neon_cyan: { tube: NEON.cyan, kind: 'band', glyphs: 4 },
  neon_amber: { tube: NEON.amber, kind: 'vertical', glyphs: 3 },
  neon_violet: { tube: NEON.violet, kind: 'ring', glyphs: 0 },
};

/**
 * The signs: plate + tube, on the plane of their plan shape, at its box (shares of that plane's box).
 * @param {any} S @param {any} B @param {any} plan @param {number} seed
 * @returns {import('./engine/world/bake.js').StageDef}
 */
export function signStage(S, B, plan, seed) {
  const px = S.px;
  const LOOK = SIGN_LOOK;
  return {
    name: 'art:signs', paint(ctx) {
      for (const s of /** @type {any[]} */ (plan.shapes)) {
        const look = LOOK[s.id];
        if (!look) continue;
        const layer = B.layerOf[s.plane], pb = ctx.layers[layer];
        if (!pb) { ctx.warn(`art: no layer for ${s.id}`); continue; }
        const z = ctx.defs[layer].z - 0.03, sid = seed + s.id.length * 131;
        const g = 8, pad = 4, [x0, y0, w, h, cx, cy] = signBox(s, pb, px, look.kind, look.glyphs);
        const glyphs = Array.from({ length: Math.max(1, look.glyphs) }, (_, k) => glyph(sid + k * 13));
        /** is (x, y) on the tube? */
        const tube = (/** @type {number} */ x, /** @type {number} */ y) => {
          const u = x - x0 - pad, v = y - y0 - pad;
          if (look.kind === 'ring') {
            const r = Math.hypot(x - cx + 0.5, y - cy + 0.5), R = w / 2 - pad;
            return (r <= R && r > R - 2) || (Math.abs(x - cx + 0.5) < 1 && Math.abs(y - cy) < R - 3) ? 1 : 0;
          }
          if (x === x0 + 1 || x === x0 + w - 2 || y === y0 + 1 || y === y0 + h - 2) return x > x0 && x < x0 + w - 1 && y > y0 && y < y0 + h - 1 ? 1 : 0;
          if (look.kind === 'vertical') { const k = Math.floor(v / (g + 2)), vv = v - k * (g + 2); return u >= 0 && u < g && k >= 0 && k < look.glyphs && vv < g && glyphs[k](u, vv) ? 1 : 0; }
          const k = Math.floor(u / (g + 2)), uu = u - k * (g + 2);
          return v >= 0 && v < g && k >= 0 && k < look.glyphs && uu < g && glyphs[k](uu, v) ? 1 : 0;
        };
        // plate: dark metal with a bevelled rim (the ring sign has none: its tube hangs on a bracket)
        if (look.kind !== 'ring') {
          paintSurface(pb, shapeRect(x0, y0, w, h), formRelief({ shape: shapeRect(x0, y0, w, h), round: 2 }), { ramp: METAL, body: 1, occ: 0, light: { gloss: 0.4 } }, { z, ztest: false });
          // a bracket to the wall above the plate
          paintSurface(pb, shapeRect(cx - 1, y0 - px(4), 2, px(4)), formFlat(), { ramp: METAL, body: 2, occ: 0 }, { z, ztest: false });
        } else {
          paintSurface(pb, shapeRect(cx - 1, y0 - px(6), 2, px(6) + 2), formFlat(), { ramp: METAL, body: 2, occ: 0 }, { z, ztest: false });
        }
        const T = shapeFn(x0, y0, w, h, tube);
        paintSurface(pb, T, formFlat(), { ramp: look.tube, body: 2, emis: 118, occ: 0 }, { z: z - 0.005, ztest: false });
      }
    },
  };
}
