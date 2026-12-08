// @ts-check
// NEON BLACKOUT — the main menu (docs/기획서.md "말과 메인 메뉴"). Not a drawn screen: the street itself, at night,
// in the rain, the camera on the workshop's door (ajar, the work lamp inside). The robot is not out here yet: it is
// inside, its tube dark. Over the street the title hangs as a dying neon sign, buzzing, one letter failing; on the wet
// ground its reflection breaks in the ripples. 시작 cuts the sign out (the blackout of the title) and the next thing
// the player sees is the tube coming on in the workshop: the city's light goes out, the robot's comes on.
//
//   const menu = createMenu(app, W, H)
//   menu.update(input)   one tick: keys (↑↓ choose, ←→ a volume, Enter/Space/Z confirm, Esc/X back) and the mouse;
//                        returns 'start' once the sign has gone out
//   menu.draw(B, r, camX, camY, ground)   the sign and its reflection into the live batch (scene px), and its light
//   menu.drawUi(ui)      the items (screen px)
//
// Settings: 전체 소리, 효과음, 환경음 in steps of 10 % (engine audio buses master, sfx, ambience; the engine keeps
// them in localStorage, so they hold across visits).
import { liveStyle, Z, hexToLinear } from './engine/pixelcore.js';
import { draw, FONT_UI, FONT_TINY } from './engine/ui/font.js';
import { FONT_KO, measureKo } from './hangul.js';
import { NEON } from './art.js';
import { sound } from './sound.js';
import { tr, lang, setLang, statsLine } from './lang.js';

const TITLE = ['NEON', 'BLACKOUT'];
/** one font px of the sign = K scene px: a K × K cell with a hot 1 px core, so the letters read as bent tube */
const K = 3;
/** the letter that is failing (in 'BLACKOUT': the second O), the one the eye goes to */
const WEAK = [1, 6];
const PINK = NEON.pink, CYAN = NEON.cyan;
const S_TUBE = liveStyle({ z: Z.WALL - 0.01, occ: 0, emis: 96, emisGI: 0, outline: null, shade: 'flat' });
const S_CORE = liveStyle({ z: Z.WALL - 0.011, occ: 0, emis: 120, emisGI: 0, outline: null, shade: 'flat' });
const S_DEAD = liveStyle({ z: Z.WALL - 0.01, occ: 0, emis: 0, emisGI: 0, outline: null, shade: 'flat' });
const S_REFL = liveStyle({ z: Z.FRONT - 0.01, occ: 0, emis: 75, emisGI: 0, outline: null, shade: 'flat' });
const SIGN_LIGHT = { kind: 'point', x: 0, y: 0, z: 40, color: hexToLinear(PINK[2]), intensity: 0.5, radius: 150, soft: true, name: 'title' };

/** the title: with a save, 이어하기 opens the saved place and 새로 시작 the night before again */
const MAIN = ['시작', '설정'], MAIN_SAVED = ['이어하기', '새로 시작', '설정'];
/** the pause card in play (Esc): go on, the same settings, or back to the title */
const PAUSE = ['계속', '저장하기', '설정', '메인 메뉴'];
/** after the ending: back to the ordinary title (its sign buzzing again), or the settings */
const END = ['메인 메뉴', '설정'];
const BUSES = [['전체 소리', 'master'], ['음악', 'music'], ['효과음', 'sfx'], ['환경음', 'ambience']];
const TEXT = 0xe8e2d4, DIM = 0x8a8498, INK = 0x08070c;
/** the start: the sign buzzes (ticks), goes out, a beat of dark, then the workshop */
const CUT = 34, DARK = 40;

/** the lit px of a font glyph line → [[x, y], ...] in font px, and the width @param {any} font @param {string} text */
function inkOf(font, text) {
  const out = [];
  let cx = 0;
  for (const ch of text) {
    const g = font.glyphs.get(ch.charCodeAt(0));
    if (!g || !g.bits) { cx += font.space; continue; }
    const cells = [];
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) if (g.bits[j * g.w + i]) cells.push([cx + i, j + g.yo]);
    out.push(cells);
    cx += g.adv;
  }
  return { letters: out, w: cx - 1 };
}
const LINES = TITLE.map((t) => inkOf(FONT_UI, t));

/**
 * @param {any} app @param {number} W @param {number} H
 * @param {{ pause?: boolean, ending?: boolean, saved?: boolean, run?: { ticks: number, outs: number } | null }} [o] pause: the card over a place in play (계속 · 설정 · 메인 메뉴), no title
 *   sign · ending: after the socket: the sign is lit and steady, no letter failing (it buzzes again from the next start)
 */
export function createMenu(app, W, H, o = {}) {
  const pause = !!o.pause, ending = !!o.ending, TOP = pause ? PAUSE : ending ? END : o.saved ? MAIN_SAVED : MAIN;
  let t = 0, page = 'main', sel = 0, going = -1, mode = 'start', msg = '', msgT = 0;
  const vol = (/** @type {string} */ b) => (app.audio && typeof app.audio.getVolume === 'function' ? app.audio.getVolume(b) : 1);
  const setVol = (/** @type {string} */ b, /** @type {number} */ v) => { if (app.audio && typeof app.audio.setVolume === 'function') app.audio.setVolume(b, Math.round(Math.min(1, Math.max(0, v)) * 10) / 10); };
  /** settings: the four volumes, the language, back */
  const LANG_ROW = BUSES.length, BACK_ROW = BUSES.length + 1;
  const items = () => (page === 'main' ? TOP.length : BUSES.length + 2);
  /** the rows' screen boxes, for the mouse @returns {number[][]} */
  const rows = () => {
    const n = items(), y0 = page === 'main' && !pause ? Math.round(H * 0.75) - (n - 2) * 9 : Math.round(H * 0.42);   // under the shop sign; settings over a dark card
    return Array.from({ length: n }, (_, i) => [W / 2 - 90, y0 + i * 18 - 3, 180, 17]);
  };

  /** is letter (line l, index i) lit this tick? the sign buzzes; one letter fails; at the start it all goes */
  function lit(/** @type {number} */ l, /** @type {number} */ i) {
    if (going >= 0) {
      if (going >= CUT) return false;
      return ((going * 7 + l * 3 + i * 5) % 11) > going / 4;   // stutters out, faster and faster
    }
    if (ending) return true;
    if (l === WEAK[0] && i === WEAK[1]) { const k = t % 173; return !(k < 4 || (k > 9 && k < 12) || (k > 60 && k < 63) || (k > 120 && k < 140)); }
    return t % 487 > 3;                                          // the whole sign dips once in a while
  }

  return {
    get page() { return page; },
    get going() { return going >= 0; },
    /** back to the first item of the first page (the pause card opening) */
    reset() { page = 'main'; sel = 0; msgT = 0; },
    /** a short line under the card (저장됨) @param {string} s */
    notice(s) { msg = s; msgT = 100; },
    /** @param {any} input @returns {'start' | 'continue' | 'resume' | 'save' | 'title' | null} start / continue: the title sign is out (menu);
     *  resume / title: the pause card's 계속 (or Esc) / 메인 메뉴 */
    update(input) {
      t++;
      if (msgT > 0) msgT--;
      if (going >= 0) { going++; if (going === 1) sound.play('tube_out'); return going >= CUT + DARK ? /** @type {'start' | 'continue'} */ (mode) : null; }
      const n = items(), P = input.pointer;
      if (input.pressed('up')) { sel = (sel + n - 1) % n; sound.play('step_1'); }
      if (input.pressed('down')) { sel = (sel + 1) % n; sound.play('step_1'); }
      let ok = input.pressed('confirm'), dx = (input.pressed('right') ? 1 : 0) - (input.pressed('left') ? 1 : 0);
      if (P && P.x >= 0) {
        const hit = rows().findIndex(([x, y, w, h]) => P.x >= x && P.x < x + w && P.y >= y && P.y < y + h);
        if (hit >= 0 && (P.moved || P.pressed)) sel = hit;
        if (hit >= 0 && P.pressed) {
          // a click on a volume row: its left half lowers, its right half raises
          if (page === 'settings' && hit < BUSES.length) dx = P.x < W / 2 + 40 ? -1 : 1; else ok = true;
        }
      }
      const pick = ok && page === 'main' ? TOP[sel] : '';
      if (pick === '설정') { page = 'settings'; sel = 0; sound.play('guard'); }
      else if (page === 'main' && pause) {
        if (pick === '계속' || input.pressed('cancel')) { sound.play('guard'); return 'resume'; }
        if (pick === '저장하기') { sound.play('guard'); return 'save'; }
        if (pick === '메인 메뉴') { sound.play('tube_out'); return 'title'; }
      } else if (page === 'main' && ending) {
        if (pick === '메인 메뉴') { sound.play('guard'); return 'title'; }
      } else if (page === 'main') {
        if (pick === '이어하기') { mode = 'continue'; going = 0; }
        else if (pick) { mode = 'start'; going = 0; }
      } else {
        if (sel < BUSES.length && dx) {
          const b = BUSES[sel][1];
          setVol(b, vol(b) + dx * 0.1);
          if (b !== 'ambience') sound.play('punch_hit');      // hear the level (the ambience is already playing)
        }
        if (sel === LANG_ROW && (dx || ok)) { setLang(lang() === 'ko' ? 'en' : 'ko'); sound.play('guard'); }
        if ((ok && sel === BACK_ROW) || input.pressed('cancel')) { page = 'main'; sel = TOP.indexOf('설정'); sound.play('guard'); }
      }
      return null;
    },
    /**
     * The sign over the street and its broken reflection on the wet ground.
     * @param {any} B the live batch @param {any} r the frame @param {number} camX @param {number} camY
     * @param {number} ground the wet ground's top (scene px)
     */
    draw(B, r, camX, camY, ground) {
      const cx = camX + (W >> 1), top = camY + Math.round(H * 0.12), lh = (FONT_UI.height + 3) * K;
      let any = false;
      LINES.forEach((L, l) => {
        const x0 = Math.round(cx - (L.w * K) / 2), y0 = top + l * lh, col = l === 0 ? CYAN : PINK;
        L.letters.forEach((cells, i) => {
          const on = lit(l, i);
          any = any || on;
          // the tube: a K × K cell per font px, its middle px the hot core
          B.style(on ? S_TUBE : S_DEAD);
          for (const [u, v] of cells) B.rect(x0 + u * K, y0 + v * K, K, K, on ? col[1] : 0x1c1824);
          if (!on) return;
          B.style(S_CORE);
          for (const [u, v] of cells) B.rect(x0 + u * K + 1, y0 + v * K + 1, 1, 1, col[3]);
          // the reflection: flipped about the ground's top, squashed to half, every other row lost to the ripples
          B.style(S_REFL);
          for (const [u, v] of cells) {
            const ry = ground + 2 + Math.round((LINES.length * lh - (y0 - top) - v * K) * 0.5);   // the sign's foot lies nearest the ground
            if ((ry + (t >> 3)) % 3 === 0) continue;
            const jx = ((ry * 13 + (t >> 2)) % 5) - 2;
            B.rect(x0 + u * K + jx, ry, K, 1, col[1]);
          }
        });
      });
      if (any && typeof r.addLight === 'function') {
        SIGN_LIGHT.x = cx; SIGN_LIGHT.y = top + lh;
        SIGN_LIGHT.intensity = going >= 0 ? 0.25 : 0.5;
        r.addLight(SIGN_LIGHT);
      }
    },
    /** @param {any} ui */
    drawUi(ui) {
      if (going >= 0) {
        // the dark before the workshop
        const a = Math.min(1, going / CUT);
        ui.rect(0, 0, W, H, INK, a);
        return;
      }
      const R = rows();
      const row = (/** @type {string} */ s, /** @type {number} */ i, /** @type {string} */ [right] = []) => {
        const [x, y] = R[i], on = i === sel, c = on ? TEXT : DIM;
        const tx = right === undefined ? W / 2 : x + 12;
        s = tr(s);
        draw(ui, s, tx, y + 3, { font: FONT_KO, color: c, outline: INK, align: right === undefined ? 'center' : 'left' });
        if (right !== undefined) draw(ui, right, x + 180 - 12, y + 3, { font: FONT_KO, color: c, outline: INK, align: 'right' });
        if (on) {
          const w = right === undefined ? measureKo(s) : 156;
          const lx = right === undefined ? W / 2 - w / 2 - 14 : x;
          draw(ui, '>', lx, y + 3, { font: FONT_KO, color: PINK[2], outline: INK });
        }
      };
      if (pause) ui.rect(0, 0, W, H, INK, 0.45);                 // the place, held and dimmed behind the card
      if (pause || page !== 'main') {
        const [x, y] = R[0];
        ui.rect(x - 6, y - 6, 192, R.length * 18 + 10, INK, 0.72);   // a dark card: the street's signs stay behind it
      }
      if (page === 'main') TOP.forEach((s, i) => row(s, i));
      else {
        BUSES.forEach(([s, b], i) => row(s, i, [`< ${Math.round(vol(b) * 100)}% >`]));
        row('언어', LANG_ROW, [lang() === 'ko' ? '< 한국어 >' : '< English >']);
        row('돌아가기', BACK_ROW);
      }
      if (ending && o.run && page === 'main' && !pause) {   // after the epilogue: the end, and how the run went
        const s = Math.round(o.run.ticks / 60), a = Math.min(1, t / 90);
        draw(ui, tr('끝'), W / 2, Math.round(H * 0.44), { font: FONT_KO, color: TEXT, outline: INK, align: 'center', alpha: a });
        draw(ui, statsLine(s, o.run.outs), W / 2, Math.round(H * 0.44) + 16, { font: FONT_KO, color: DIM, outline: INK, align: 'center', alpha: a });
      }
      if (msgT > 0 && page === 'main') {
        const [, y] = R[R.length - 1];
        draw(ui, msg, W / 2, y + 26, { font: FONT_KO, color: PINK[2], outline: INK, align: 'center', alpha: Math.min(1, msgT / 20) });
      }
      draw(ui, page === 'main' ? (pause ? 'ENTER  SPACE  Z  -  ESC' : 'ENTER  SPACE  Z') : 'LEFT RIGHT  -  ESC  X', W - 6, 6, { font: FONT_TINY, color: DIM, outline: INK, align: 'right' });
    },
  };
}
