// @ts-check
// NEON BLACKOUT — the loading card, in the game's own pixels. It runs before main.js (index.html loads it first) and
// needs only the fonts: a small street at night, the title as neon tube (one letter failing, as on the menu), the
// robot's green tube blinking on, the words "불을 켜는 중…", rain. Drawn ONCE into low-res canvases shown at a whole
// scale (image-rendering: pixelated); everything that moves is a CSS animation of opacity or transform, so it keeps
// moving while main.js bakes the scenes and blocks the page's thread. main.js fades the card out on its first frames.
import { FONT_UI } from './engine/ui/font.js';
import { FONT_KO } from './hangul.js';
import { tr } from './lang.js';

const W0 = 240, H0 = 135, K = 2;
const CYAN = ['#1d5c66', '#3fd8e8', '#9ff4fa'], PINK = ['#6a1f45', '#ff4fa8', '#ffc2e2'], DEAD = '#1c1824';
const GREEN = ['#1e4a2a', '#6dff8a', '#d8ffe0'];

const box = document.getElementById('load');
if (box) {
  box.textContent = '';
  const stage = document.createElement('div');
  stage.className = 'stage';
  box.appendChild(stage);
  /** a canvas layer at the card's size @param {string} cls */
  const layer = (cls) => {
    const c = document.createElement('canvas');
    c.width = W0; c.height = cls === 'rain' ? H0 * 2 : H0; c.className = cls;
    stage.appendChild(c);
    return /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  };
  const px = (/** @type {CanvasRenderingContext2D} */ g, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {string} */ c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  /** a font line's lit px → [[x, y]...] per letter, and its width */
  const ink = (/** @type {any} */ font, /** @type {string} */ text) => {
    const out = []; let cx = 0;
    for (const ch of text) {
      const g = font.glyphs.get(ch.charCodeAt(0));
      if (!g || !g.bits) { cx += font.space; out.push([]); continue; }
      const cells = [];
      for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) if (g.bits[j * g.w + i]) cells.push([cx + i, j + g.yo]);
      out.push(cells); cx += g.adv;
    }
    return { letters: out, w: cx - 1 };
  };

  // ---- the street: sky, two rows of blocks, a few windows still lit, the wet ground --------------------------------
  const bg = layer('bg');
  for (let y = 0; y < H0; y++) px(bg, 0, y, W0, 1, y < 60 ? '#08070e' : y < 100 ? '#0a0811' : '#06050a');
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let x = 0; x < W0;) {   // the far blocks, then the near ones
    const w = 14 + Math.floor(rnd() * 22), top = 54 + Math.floor(rnd() * 26);
    px(bg, x, top, w, 112 - top, '#0d0b15');
    for (let wy = top + 4; wy < 104; wy += 6) for (let wx = x + 3; wx < x + w - 3; wx += 5) if (rnd() < 0.07) px(bg, wx, wy, 2, 3, rnd() < 0.6 ? '#3a2f1c' : '#173a3e');
    x += w + 1;
  }
  for (let x = -6; x < W0;) {
    const w = 26 + Math.floor(rnd() * 30), top = 84 + Math.floor(rnd() * 14);
    px(bg, x, top, w, 112 - top, '#110e19'); px(bg, x, top, w, 1, '#1b1726');
    x += w + 2;
  }
  px(bg, 0, 112, W0, 1, '#2a2436');
  for (let y = 113; y < H0; y++) for (let x = 0; x < W0; x += 1) if (((x * 7 + y * 13) % 23) === 0) px(bg, x, y, 3, 1, '#151120');   // wet ground streaks

  // ---- the title: neon tube, a K × K cell per font px with a hot core; its reflection on the ground ------------------
  const title = layer('title');
  const lines = [ink(FONT_UI, 'NEON'), ink(FONT_UI, 'BLACKOUT')], cols = [CYAN, PINK], lh = (FONT_UI.height + 3) * K, top = 16;
  /** the failing letter (BLACKOUT's second O) is drawn on its own layer so it can flicker */
  const dead = layer('dead'), weak = layer('weak');
  lines.forEach((L, l) => {
    const x0 = Math.round(W0 / 2 - (L.w * K) / 2), y0 = top + l * lh, col = cols[l];
    L.letters.forEach((cells, i) => {
      const g = l === 1 && i === 6 ? weak : title;
      for (const [u, v] of cells) {
        px(g, x0 + u * K, y0 + v * K, K, K, col[1]); px(g, x0 + u * K + 1, y0 + v * K + 1, 1, 1, col[2]);
        if (g === weak) px(dead, x0 + u * K, y0 + v * K, K, K, DEAD);
        const ry = 114 + Math.round((2 * lh - (y0 - top) - v * K) * 0.35);   // the broken reflection
        if (ry % 3) px(g, x0 + u * K + ((ry * 5) % 3) - 1, ry, K, 1, col[0]);
      }
    });
  });

  // ---- the robot's tube: a housing, the green tube blinking on ----------------------------------------------------
  const tubeOff = layer('tube-base'), tube = layer('tube');
  const tx = (W0 >> 1) - 2, ty = 66;
  px(tubeOff, tx - 2, ty - 2, 8, 2, '#2b2733'); px(tubeOff, tx - 2, ty + 18, 8, 2, '#2b2733');
  px(tubeOff, tx, ty, 4, 18, '#16201a');
  px(tube, tx, ty, 4, 18, GREEN[1]); px(tube, tx + 1, ty + 1, 1, 16, GREEN[2]);
  px(tube, tx - 1, ty + 3, 1, 12, GREEN[0]); px(tube, tx + 4, ty + 3, 1, 12, GREEN[0]);

  // ---- the words ------------------------------------------------------------------------------------------------
  const words = layer('words'), msg = ink(FONT_KO, tr('불을 켜는 중…'));
  const mx = Math.round(W0 / 2 - msg.w / 2);
  for (const cells of msg.letters) for (const [u, v] of cells) px(words, mx + u, 92 + v, 1, 1, '#8a8496');

  // ---- rain: two screens of 1 × 3 streaks, slid down by CSS --------------------------------------------------------
  const rain = layer('rain');
  for (let n = 0; n < 140; n++) { const x = Math.floor(rnd() * W0), y = Math.floor(rnd() * H0); for (const o of [0, H0]) px(rain, x, y + o, 1, 3, '#2c3a52'); }

  // the whole card at the largest whole scale that fits
  const fit = () => { const s = Math.max(1, Math.floor(Math.min(innerWidth / W0, innerHeight / H0))); stage.style.setProperty('--s', String(s)); };
  fit(); addEventListener('resize', fit);
}
