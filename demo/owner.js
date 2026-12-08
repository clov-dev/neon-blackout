// @ts-check
// NEON BLACKOUT — the owner, as the flashback shows them (docs/기획서.md "회상 장면과 첫 보스"). A person in a long work
// coat, seen as a silhouette: no face, no expression. The story is told by what the hands do and where the light
// falls, never by acting. The workshop's furniture is built for a person this size: about 96 px, four robots tall.
//
// Drawn at the robot's own scale (1 px), from shapes, not pixels by hand: tapered limbs (two radii along a bone), a
// coat profile that narrows at the waist and flares to the hem, an oval head with the hair over its back. Each part is
// laid into a small grid with its part id; a lighting pass then gives every part a lit edge on the light's side and a
// shaded edge on the other, where it meets the air or another part: that is what makes a body read, not an outline.
// The grid is flushed to the batch as one rect per run of a row.
//
//   const owner = createOwner()
//   owner.set({ x, y, f, pose, hold, light })   pose: 'stand' | 'walk' | 'work' | 'give' | 'press' | 'look'
//                                               hold: '' | 'tube' (lit) | 'tubeoff' (bare glass) | 'plug' (plug, tag)
//                                               light: +1 lit from the front (the way it faces), -1 from behind
//   owner.update(dt, vx)                        the walk follows the distance walked
//   owner.draw(B) · owner.hand(): the near hand, scene px
import { liveStyle, rampFrom, Z } from './engine/pixelcore.js';
import { TUBE } from './hero.js';

export const COAT = rampFrom([0x08070b, 0x14111a, 0x231d29, 0x4a3e4c], 4);
export const SKIN = rampFrom([0x24191a, 0x46302c, 0x7a5848], 3);
const TROU = rampFrom([0x08080c, 0x121219, 0x2a2a38], 3);
const HAIR = rampFrom([0x060506, 0x110d0e, 0x30241f], 3);
export const OWNER_RAMPS = [COAT, SKIN, TROU, HAIR];
const PAPER = 0xa89cae, PLUG = 0x24242e, GLASS_OFF = 0x4a584a;

/** parts: [shade, base, lit] */
const P = /** @type {Record<string, number[]>} */ ({
  coat: [COAT[0], COAT[1], COAT[3]], coatFar: [COAT[0], COAT[0], COAT[2]], collar: [COAT[1], COAT[2], COAT[3]],
  arm: [COAT[0], COAT[2], COAT[3]], armFar: [COAT[0], COAT[0], COAT[1]],
  leg: [TROU[0], TROU[1], TROU[2]], legFar: [TROU[0], TROU[0], TROU[1]], shoe: [0x050405, 0x0c0a0c, TROU[2]],
  skin: [SKIN[0], SKIN[1], SKIN[2]], hair: [HAIR[0], HAIR[1], HAIR[2]],
  mask: [HAIR[0], HAIR[0], HAIR[0]],
});
/** the head is never shown: a black mosaic of MOS px blocks, each block one of these near-blacks (fixed per block) */
const MOS = 3, MOS_TONES = [HAIR[0], COAT[0], HAIR[1], COAT[1], HAIR[0], COAT[2]];
const IDS = Object.keys(P);
/** grid: local px, the feet at (OX, OY) */
const GW = 56, GH = 104, OX = 24, OY = 100;
/** where the near hand goes for each pose, local px from the feet (x forward) */
const HAND = /** @type {Record<string, number[]>} */ ({ stand: [3, -45], walk: [3, -45], work: [17, -67], give: [21, -58], press: [15, -42], look: [9, -86] });
/** how far the head leans forward for each pose (px at the top, 0 at the feet) */
const LEAN = /** @type {Record<string, number>} */ ({ stand: 0, walk: 1, work: 4, give: 2, press: 6, look: 0 });

export function createOwner() {
  const z = Z.HERO + 0.004;
  const S_BODY = liveStyle({ z, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
  const S_GLOW = liveStyle({ z: z - 0.006, occ: 0, emis: 112, emisGI: 0, outline: null, shade: 'flat' });
  const st = { x: 0, y: 0, f: 1, pose: 'stand', hold: '', light: 1, dist: 0, t: 0 };
  const grid = new Int8Array(GW * GH), tone = new Int8Array(GW * GH);
  /** lay part `id` at local (x, y) */
  const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ id) => {
    const gx = Math.round(x) + OX, gy = Math.round(y) + OY;
    if (gx >= 0 && gy >= 0 && gx < GW && gy < GH) grid[gy * GW + gx] = id;
  };
  /** a tapered limb: every px within r(t) of the bone from (x0, y0) to (x1, y1) */
  const limb = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ r0, /** @type {number} */ r1, /** @type {number} */ id) => {
    const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1, R = Math.max(r0, r1);
    for (let y = Math.floor(Math.min(y0, y1) - R); y <= Math.ceil(Math.max(y0, y1) + R); y++)
      for (let x = Math.floor(Math.min(x0, x1) - R); x <= Math.ceil(Math.max(x0, x1) + R); x++) {
        const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L2)), px = x0 + dx * t - x, py = y0 + dy * t - y;
        if (px * px + py * py <= (r0 + (r1 - r0) * t) ** 2 + 0.25) put(x, y, id);
      }
  };
  const oval = (/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ rx, /** @type {number} */ ry, /** @type {number} */ id, /** @type {(x: number, y: number) => boolean} */ keep = () => true) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++)
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.05 && keep(x, y)) put(x, y, id);
  };
  const id = (/** @type {string} */ n) => IDS.indexOf(n) + 1;
  const phase = () => (st.dist / 26) % 1;   // one stride pair per 26 px walked
  /** the near hand, local px */
  const handL = () => {
    const [x, y] = HAND[st.pose] ?? HAND.stand;
    return st.pose === 'walk' ? [x + Math.round(Math.sin(phase() * 2 * Math.PI) * 4), y] : [x, y];
  };

  /** lay the whole figure into the grid */
  const build = () => {
    grid.fill(0);
    const walk = st.pose === 'walk', ph = phase(), lean = LEAN[st.pose] ?? 0, bob = walk && Math.abs(Math.sin(ph * 2 * Math.PI)) > 0.7 ? 1 : 0;
    const lx = (/** @type {number} */ y) => Math.round((lean * -y) / 96);   // the lean at height y
    // ---- legs: far one first; a walk swings them as two bones with a knee, the feet planted in turn
    const foot = (/** @type {number} */ q) => walk ? [Math.round(Math.sin(q * 2 * Math.PI) * 9), -Math.max(0, Math.round(Math.cos(q * 2 * Math.PI) * 3))] : [0, 0];
    const hipY = -48 + bob;
    for (const [side, q, nm, sn] of /** @type {[number, number, string, string][]} */ ([[-1, ph + 0.5, 'legFar', 'shoe'], [1, ph, 'leg', 'shoe']])) {
      const [fx, fy] = foot(q), stance = st.pose === 'work' ? side * 3 : side * 2;
      const ax = fx + stance, ay = -4 + fy, hx = lx(hipY) + side, kx = Math.round((hx + ax) / 2) + 2, ky = Math.round((hipY + ay) / 2);
      limb(hx, hipY, kx, ky, 3.6, 3, id(nm)); limb(kx, ky, ax, ay, 3, 2.4, id(nm));
      for (let x = ax - 3; x <= ax + 7; x++) for (let y = ay; y <= ay + 3; y++) if (!(x === ax + 7 && y === ay)) put(x, y, id(sn));   // the shoe
    }
    // ---- the far arm, behind the coat
    limb(lx(-74) - 3, -74 + bob, lx(-60) - 5, -58 + bob, 3, 2.6, id('armFar')); limb(lx(-60) - 5, -58 + bob, lx(-46) - 3, -44 + bob, 2.6, 2.2, id('armFar'));
    // ---- the coat: a profile from the shoulders to just under the knees; back and front edges by height
    const top = -78 + bob, hem = -27 + bob;
    for (let y = top; y <= hem; y++) {
      const u = (y - top) / (hem - top);
      const back = -7 + (u < 0.1 ? 2 - u * 20 : 0) + (u > 0.45 ? -Math.round((u - 0.45) * 7) : 0);
      const front = 6 - (u > 0.3 && u < 0.55 ? 1 : 0) + (u > 0.6 ? Math.round((u - 0.6) * 4) : 0) - (u < 0.06 ? 2 : 0);
      for (let x = back; x <= front; x++) put(x + lx(y), y, id('coat'));
    }
    // the collar turned up round the neck
    for (let y = top - 3; y <= top + 3; y++) for (let x = -4; x <= 3; x++) if (!(y < top && (x < -3 || x > 2))) put(x + lx(y), y, id('collar'));
    // ---- the head: an oval leaning forward with the pose, the hair over its top and back; the neck
    const hx = 1 + lx(-89), hy = -89 + bob + (st.pose === 'work' || st.pose === 'press' ? 1 : 0);
    // the head and neck as a censor mosaic: whole MOS × MOS blocks inside an oval, each a fixed near-black
    for (let j = 0; j < 6; j++) for (let i = 0; i < 5; i++) {
      const bx = Math.round(hx) - 7 + i * MOS, by = Math.round(hy) - 8 + j * MOS;
      if (((bx + 1 - hx) / 7) ** 2 + ((by + 1 - hy - 1.5) / 8.6) ** 2 > 1) continue;
      const k = (i * 7 + j * 13 + ((i * j) % 5)) % MOS_TONES.length;
      for (let v = 0; v < MOS; v++) for (let u = 0; u < MOS; u++) {
        put(bx + u, by + v, id('mask'));
        const gx = bx + u + OX, gy = by + v + OY;
        if (gx >= 0 && gy >= 0 && gx < GW && gy < GH) tone[gy * GW + gx] = k;
      }
    }
    // ---- the near arm: shoulder, elbow, hand; the pose is where the hand is
    const [ax, ay] = handL(), sx = 1 + lx(-74), sy = -74 + bob, ex = Math.round((sx + ax) / 2) - (ay < -60 ? -1 : 3), ey = Math.round((sy + ay + bob) / 2) + (ay < -60 ? 5 : 1);
    limb(sx, sy, ex, ey, 3.2, 2.8, id('arm')); limb(ex, ey, ax, ay + bob, 2.8, 2.3, id('arm'));
    oval(ax + 1, ay + bob + 1, 2.2, 2.4, id('skin'));
  };

  return {
    /** @param {{ x?: number, y?: number, f?: number, pose?: string, hold?: string, light?: number }} s */
    set(s) { Object.assign(st, s); st.x = Math.round(st.x); st.y = Math.round(st.y); },
    get x() { return st.x; },
    get pose() { return st.pose; },
    /** @param {number} dt @param {number} vx */
    update(dt, vx) { st.t++; st.dist += Math.abs(vx) * dt; },
    /** the near hand, scene px @returns {number[]} */
    hand() { const [x, y] = handL(); return [st.f > 0 ? st.x + x + 1 : st.x - x - 2, st.y + y + 1]; },
    /** @param {any} B */
    draw(B) {
      build();
      B.style(S_BODY);
      // light the parts: the edge toward the light lit, the edge away in shade, the rest the part's own tone
      const lit = st.light;   // +1: the light is in front (the +x side of the grid)
      for (let gy = 0; gy < GH; gy++) {
        let run = -1, runC = 0;
        const flush = (/** @type {number} */ gx) => {
          if (run < 0) return;
          const lx0 = run - OX, w = gx - run;
          B.rect(st.f > 0 ? st.x + lx0 : st.x - lx0 - w, st.y + gy - OY, w, 1, runC);
          run = -1;
        };
        for (let gx = 0; gx <= GW; gx++) {
          const p = gx < GW ? grid[gy * GW + gx] : 0;
          let c = 0;
          if (p) {
            const ramp = P[IDS[p - 1]];
            if (ramp === P.mask) { c = MOS_TONES[tone[gy * GW + gx]]; if (c !== runC || run < 0) { flush(gx); run = gx; runC = c; } continue; }
            const ahead = gx + lit >= 0 && gx + lit < GW ? grid[gy * GW + gx + lit] : 0, behind = gx - lit >= 0 && gx - lit < GW ? grid[gy * GW + gx - lit] : 0;
            const above = gy > 0 ? grid[(gy - 1) * GW + gx] : 0;
            c = ahead !== p ? ramp[2] : behind !== p ? ramp[0] : above !== p && above === 0 ? ramp[2] : ramp[1];
          }
          if (c !== runC || !p) { flush(gx); if (p) { run = gx; runC = c; } }
        }
      }
      // ---- what the hand holds, at the robot's scale
      const [gx, gy] = this.hand();
      if (st.hold === 'plug') {
        B.rect(gx - 2, gy + 2, 5, 4, PLUG); B.rect(gx - 1, gy + 6, 1, 2, PLUG); B.rect(gx + 1, gy + 6, 1, 2, PLUG);
        for (let i = 0; i < 9; i++) B.rect(gx - 3 - (i >> 1) * st.f, gy + 3 + i, 1, 1, PLUG);
        B.rect(gx + 3 * st.f, gy + 5, 3, 4, PAPER);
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
