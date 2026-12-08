// @ts-check
// NEON BLACKOUT — the controls, chalked on the walls (no pop-ups, no tutorial text over the picture). The owner wrote
// them for the robot: key caps drawn in chalk, the word for what each does, and the other hand's keys smaller after a
// slash. The workshop's wall has walking, jumping, the dash and the menu; the underpass's first pillar the punch and
// the guard, just before the first drone.
//
//   const chalk = createChalk(ROWS, x, y);   chalk.draw(B, alpha)   (scene px, the top left of the first row)
import { liveStyle, Z } from './engine/pixelcore.js';
import { stampKo, measureKo } from './hangul.js';
import { tr } from './lang.js';

/** chalk on a dark wall: a dusty white, a little self-lit so it reads in the gloom */
const CHALK = 0xd6d0de, CHALK_DIM = 0x8a8496;
/** a 3 × 5 cap font for the key letters (and 5 × 5 arrows) */
const L = /** @type {Record<string, string[]>} */ ({
  A: ['.#.', '#.#', '###', '#.#', '#.#'], C: ['###', '#..', '#..', '#..', '###'], D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'], F: ['###', '#..', '##.', '#..', '#..'], H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'], J: ['..#', '..#', '..#', '#.#', '###'], P: ['##.', '#.#', '##.', '#..', '#..'],
  S: ['###', '#..', '###', '..#', '###'], T: ['###', '.#.', '.#.', '.#.', '.#.'], X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Z: ['###', '..#', '.#.', '#..', '###'], '/': ['..#', '..#', '.#.', '#..', '#..'],
  '<': ['..#..', '.#...', '#####', '.#...', '..#..'], '>': ['..#..', '...#.', '#####', '...#.', '..#..'],
  v: ['..#..', '..#..', '#.#.#', '.###.', '..#..'],
});

/** the rows: [key caps (each a label in the cap font: '<' '>' 'v' are arrows), the word, the other hand's keys] */
export const WORKSHOP_ROWS = [[['<', '>'], '걷기', 'A D'], [['Z'], '점프', 'SPACE'], [['C'], '대시', 'SHIFT'], [['ESC'], '메뉴', 'P']];
export const COMBAT_ROWS = [[['X'], '주먹', 'J'], [['v'], '막기', 'S']];

/** @param {any[]} rows @param {number} x @param {number} y scene px */
export function createChalk(rows, x, y) {
  const S = liveStyle({ z: Z.HERO + 0.012, occ: 0, emis: 64, emisGI: 0, outline: null, shade: 'flat' });
  /** cap-font text at (x, y), every px through `put` @returns {number} its width */
  const text = (/** @type {any} */ B, /** @type {string} */ s, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ c) => {
    let cx = x0;
    for (const ch of s) {
      const g = L[ch];
      if (!g) { cx += 3; continue; }
      g.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') B.rect(cx + i, y0 + j, 1, 1, c); });
      cx += g[0].length + 1;
    }
    return cx - x0 - 1;
  };
  const width = (/** @type {string} */ s) => [...s].reduce((w, ch) => w + (L[ch] ? L[ch][0].length + 1 : 3), -1);
  return {
    /** @param {any} B @param {number} [alpha] 0..1: the chalk fades in (the robot's eyes adjusting) */
    draw(B, alpha = 1) {
      if (alpha <= 0) return;
      S.emis = Math.round(64 * alpha); B.style(S);
      const c = alpha > 0.5 ? CHALK : CHALK_DIM;
      rows.forEach(([caps, word, alt], r) => {
        const y0 = y + r * 16;
        let cx = x;
        for (const cap of caps) {
          const w = Math.max(11, width(cap) + 6);
          // the cap: a chalk outline, broken here and there where the chalk skipped
          for (let i = 0; i < w; i++) { if ((i * 7 + r * 3) % 9) B.rect(cx + i, y0, 1, 1, c); if ((i * 5 + r) % 11) B.rect(cx + i, y0 + 10, 1, 1, c); }
          for (let j = 1; j < 10; j++) { if ((j * 3 + r) % 8) B.rect(cx, y0 + j, 1, 1, c); B.rect(cx + w - 1, y0 + j, 1, 1, c); }
          text(B, cap, cx + Math.round((w - width(cap)) / 2), y0 + 3, c);
          cx += w + 2;
        }
        const wd = tr(word);
        stampKo(B, wd, cx + 3, y0, c);
        cx += 3 + measureKo(wd) + 5;
        text(B, '/', cx, y0 + 3, CHALK_DIM);
        text(B, alt, cx + 6, y0 + 3, CHALK_DIM);
      });
    },
  };
}
