// @ts-check
// NEON BLACKOUT — the owner, as the flashback shows them (docs/기획서.md "회상 장면과 첫 보스"). A person in a long work
// coat, seen only as a silhouette: no face, no expression. The story is told by what the hands do and where the light
// falls, never by acting. The workshop's furniture is built for a person this size: about 96 px, four robots tall.
//
// Drawn like the drone in combat.js: local units of K = 2 px (origin = the feet, -y up), facing right, mirrored for
// the left; what the hand holds (the tube, the plug) is drawn in single px, at the robot's own scale, so the tube in
// the owner's hand is the same tube the robot carries all game. Painted form tones (the edge toward the light a step
// lighter) are allowed for figures.
//
//   const owner = createOwner()
//   owner.set({ x, y, f, pose, hold })   pose: 'stand' | 'walk' | 'work' | 'give' | 'press' | 'look'
//                                        hold: '' | 'tube' (lit) | 'tubeoff' (bare glass) | 'plug' (the plug, its tag)
//   owner.update(dt, vx)                 the walk follows the distance walked
//   owner.draw(B)                        into the live batch · owner.hand(): the hand, scene px
import { liveStyle, rampFrom, Z } from './engine/pixelcore.js';
import { TUBE } from './hero.js';

export const COAT = rampFrom([0x07060a, 0x100d14, 0x1c1720, 0x5a4a52], 4);
export const SKIN = rampFrom([0x1e1514, 0x3e2a26, 0x7a5a4c], 3);
export const OWNER_RAMPS = [COAT, SKIN];
const PAPER = 0xa89cae, PLUG = 0x2a2a36, GLASS_OFF = 0x4a584a;
const K = 2;
/** where the near hand is for each pose (units from the feet) */
const HAND = /** @type {Record<string, number[]>} */ ({ stand: [3, -20], walk: [3, -20], work: [10, -34], give: [12, -27], press: [9, -19], look: [4, -41] });

export function createOwner(o = {}) {
  const z = /** @type {any} */ (o).z ?? Z.HERO + 0.004;
  const S_BODY = liveStyle({ z, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
  const S_GLOW = liveStyle({ z: z - 0.006, occ: 0, emis: 112, emisGI: 0, outline: null, shade: 'flat' });
  const st = { x: 0, y: 0, f: 1, pose: 'stand', hold: '', dist: 0, t: 0 };
  /** @type {any} */ let B = null;
  /** a block in units */
  const R = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ c) => {
    if (w <= 0 || h <= 0) return;
    B.rect(st.f > 0 ? st.x + lx * K : st.x - (lx + w) * K, st.y + ly * K, w * K, h * K, c);
  };
  /** a stroke of 2 units' width, in units */
  const seg = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ c, w = 2) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) R(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), w, 1, c);
  };
  /** the walk's phase 0..3 (held poses, one per 8 px walked) */
  const phase = () => Math.floor((st.dist / 8) % 4);
  const handU = () => {
    const [x, y] = HAND[st.pose] ?? HAND.stand;
    return st.pose === 'walk' ? [x + (phase() < 2 ? 2 : -2), y] : [x, y];
  };
  const bob = () => (st.pose === 'walk' && phase() % 2 ? 1 : 0);

  return {
    /** @param {{ x?: number, y?: number, f?: number, pose?: string, hold?: string }} s */
    set(s) { Object.assign(st, s); st.x = Math.round(st.x); st.y = Math.round(st.y); },
    get x() { return st.x; },
    get pose() { return st.pose; },
    /** @param {number} dt @param {number} vx */
    update(dt, vx) { st.t++; st.dist += Math.abs(vx) * dt; },
    /** the hand, scene px @returns {number[]} */
    hand() { const [hx, hy] = handU(); return [st.f > 0 ? st.x + hx * K + 1 : st.x - hx * K - 1, st.y + (hy + bob()) * K]; },
    /** @param {any} batch */
    draw(batch) {
      B = batch;
      B.style(S_BODY);
      const b = bob(), hip = -22 + b;
      // ---- the legs: trousers below the coat; the walk swings them in four held poses
      const sw = st.pose === 'walk' ? [[5, -4], [1, 0], [-4, 5], [0, 1]][phase()] : st.pose === 'work' ? [2, -2] : [1, -2];
      seg(-1, hip, sw[1] - 1, -1, COAT[0]); R(sw[1] - 1, -1, 4, 1, COAT[0]);
      seg(0, hip, sw[0], -1, COAT[1]); R(sw[0], -1, 5, 1, COAT[0]);
      // ---- the coat: shoulders to just under the knees, a little flared, the back edge in shade, the front lit
      const top = -48 + b, sh = top + 9, hem = -10 + b;
      for (let ly = sh; ly <= hem; ly++) {
        const k = (ly - sh) / (hem - sh), back = -6 - Math.round(k * 2), front = 5 + Math.round(k);
        R(back, ly, front - back, 1, ly === sh ? COAT[2] : COAT[1]);
        R(back, ly, 1, 1, COAT[0]);
        R(front - 1, ly, 1, 1, COAT[3]);
        if (ly > sh + 4) R(back + 4, ly, 1, 1, COAT[0]);                       // a fold down the back
        if (ly === -24 + b) R(back + 1, ly, front - back - 2, 1, COAT[0]);     // the belt
      }
      R(-5, sh - 1, 9, 1, COAT[3]);                                           // the collar
      // ---- the head: hair over the back, the face only an edge toward the light and the nose's bump
      const bow = st.pose === 'work' || st.pose === 'press' ? 1 : st.pose === 'look' ? -1 : 0, hx = bow > 0 ? 1 : 0, hy = top + Math.max(0, bow);
      R(hx - 1, hy + 7, 3, 2, SKIN[0]);                                       // the neck
      R(hx - 3, hy, 7, 7, SKIN[0]);
      R(hx - 3, hy - 1, 6, 2, COAT[0]); R(hx - 4, hy, 3, 5, COAT[0]);         // the hair
      R(hx + 3, hy + 1, 1, 5, SKIN[1]);                                       // the face's edge
      R(hx + 4, hy + 3, 1, 1, SKIN[1]);                                       // the nose
      // ---- the near arm: shoulder, elbow, hand; the pose is where the hand is
      const [ax, ay] = handU(), sx = 1, sy = sh + 2;
      const ex = Math.round((sx + ax) / 2) - 2, ey = Math.round((sy + ay + b) / 2) + 2;
      seg(sx, sy, ex, ey, COAT[2]); seg(ex, ey, ax, ay + b, COAT[2]);
      R(ax, ay + b, 2, 2, SKIN[1]);
      // ---- what the hand holds, at the robot's scale (1 px)
      const [gx, gy] = this.hand();
      if (st.hold === 'plug') {
        B.rect(gx - 2, gy + 2, 5, 4, PLUG); B.rect(gx - 1, gy + 6, 1, 2, PLUG); B.rect(gx + 1, gy + 6, 1, 2, PLUG);   // the plug, its pins
        for (let i = 0; i < 8; i++) B.rect(gx - 3 - (i >> 1), gy + 3 + i, 1, 1, PLUG);                                // its cord
        B.rect(gx + 3, gy + 5, 3, 4, PAPER);                                                                         // the tag
      } else if (st.hold === 'tubeoff') {
        B.rect(gx - 1, gy - 4, 2, 9, GLASS_OFF); B.rect(gx - 1, gy - 5, 2, 1, COAT[0]); B.rect(gx - 1, gy + 5, 2, 1, COAT[0]);
      } else if (st.hold === 'tube') {
        B.style(S_GLOW);
        B.rect(gx - 1, gy - 4, 2, 9, TUBE[1]); B.rect(gx - (st.f > 0 ? 0 : 1), gy - 3, 1, 7, TUBE[2]);
        B.style(S_BODY);
        B.rect(gx - 1, gy - 5, 2, 1, COAT[0]); B.rect(gx - 1, gy + 5, 2, 1, COAT[0]);
      }
    },
  };
}
