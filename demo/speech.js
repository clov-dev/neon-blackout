// @ts-check
// NEON BLACKOUT — the words the world left behind (docs/기획서.md "말과 메인 메뉴"). No speech bubbles, no dialogue:
// the owner is gone and the robot does not speak. One line per place, in one of four forms:
//
//   say(text, { sfx })              a SUBTITLE: one line at the bottom of the screen, typed out, held, gone
//                                   (the owner's recording, the security speaker). drawUi(ui, W, H) draws it.
//   createNote(text, x, y, reach)   a NOTE: a paper card that unfolds over a thing when the robot stands by it
//                                   (the work sheet, the socket's tag): reading what is too small to see
//   createTicker(text, box)         a TICKER: a dead lightbox that still scrolls its one message, flickering
//   createCaption(text, x, y)       a BROADCAST: words typed out beside a speaker, cut off mid-sentence at "—"
//
// The world forms draw into the scene's live batch in scene px; their clock is the scene's tick (update()).
import { liveStyle, Z } from './engine/pixelcore.js';
import { draw } from './engine/ui/font.js';
import { FONT_KO, measureKo, stampKo } from './hangul.js';
import { EYE, SHELL, TUBE } from './hero.js';
import { sound } from './sound.js';
import { tr, lang } from './lang.js';

const INK = SHELL[0], PAPER = EYE[2], TEXT = 0xe8e2d4, CPS = 11;

// ---- subtitles ---------------------------------------------------------------------------------------------------
/** @type {{ text: string, t0: number, hold: number, cps: number } | null} */ let line = null;
/** seconds on the game's own clock (main.js: setClock(() => app.tick * STEP)): a line keeps pace with play, through
 *  hitches and stepped captures; wall time until it is set */
let clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
/** @param {() => number} f */
export function setClock(f) { clock = f; }

/** Show a line at the bottom of the screen. @param {string} text @param {{ sfx?: string, hold?: number }} [o] */
export function say(text, o = {}) {
  line = { text: tr(text), t0: clock(), hold: o.hold ?? 3.2, cps: lang() === 'en' ? CPS * 2 : CPS };   // English runs about twice the letters: typed twice as fast, same time on screen
  if (o.sfx) sound.play(o.sfx);
}
/** true while a subtitle is still being typed */
export function typing() { return !!line && (clock() - line.t0) * line.cps < [...line.text].length; }
/** forget the current subtitle (a scene switch) */
export function hush() { line = null; }

// ---- the curtain: a black dissolve over everything (the tube went out: down, a beat of black, up on the room again) --
/** @type {{ t0: number, down: number, hold: number, up: number } | null} */ let curtainS = null;
/** Start the curtain: `down` s to black, `hold` s black, `up` s back. @param {number} down @param {number} hold @param {number} up */
export function curtain(down, hold, up) { curtainS = { t0: clock(), down, hold, up }; }
/** @param {any} ui @param {number} W @param {number} H */
function drawCurtain(ui, W, H) {
  if (!curtainS) return;
  const t = clock() - curtainS.t0, { down, hold, up } = curtainS;
  if (t > down + hold + up) { curtainS = null; return; }
  const a = t < down ? t / down : t < down + hold ? 1 : 1 - (t - down - hold) / up;
  ui.rect(0, 0, W, H, 0x000000, Math.max(0, Math.min(1, a)));
}

/** the bottom line, typed out, then held, then faded; and the curtain over all of it @param {any} ui @param {number} W @param {number} H */
export function drawUi(ui, W, H) {
  drawLine(ui, W, H);
  drawCurtain(ui, W, H);
}
/** @param {any} ui @param {number} W @param {number} H */
function drawLine(ui, W, H) {
  if (!line) return;
  const t = clock() - line.t0, n = [...line.text].length, typed = Math.min(n, Math.floor(t * line.cps)), end = n / line.cps + line.hold;
  if (t > end + 0.6) { line = null; return; }
  const alpha = t > end ? 1 - (t - end) / 0.6 : 1;
  draw(ui, line.text, W >> 1, H - 30, { font: FONT_KO, color: TEXT, outline: 0x08070c, shadow: 0x08070c, align: 'center', alpha, maxChars: typed });
}

// ---- world forms -------------------------------------------------------------------------------------------------
const S_CARD = liveStyle({ z: Z.HERO - 0.02, occ: 0, emis: 40, emisGI: 0, outline: null, shade: 'flat' });
const S_INK = liveStyle({ z: Z.HERO - 0.021, occ: 0, emis: 0, emisGI: 0, outline: null, shade: 'flat' });
const S_GLOW = liveStyle({ z: Z.HERO + 0.012, occ: 0, emis: 90, emisGI: 0, outline: null, shade: 'flat' });
const S_CAPTION = liveStyle({ z: Z.HERO - 0.02, occ: 0, emis: 85, emisGI: 0, outline: null, shade: 'flat' });

/**
 * A paper card over a thing, unfolding while the robot is within `reach` px of x.
 * @param {string} text lines split by '\n' @param {number} x centre @param {number} y the card's bottom (scene px)
 * @param {number} [reach]
 */
export function createNote(text, x, y, reach = 40) {
  text = tr(text);
  const lines = text.split('\n'), w = Math.max(...lines.map(measureKo)) + 10, h = lines.length * 14 + 6;
  let open = 0;
  return {
    /** @param {number} hx the robot's x */
    update(hx) { open = Math.max(0, Math.min(6, open + (Math.abs(hx - x) < reach ? 1 : -1))); },
    get open() { return open; },
    /** @param {any} B */
    draw(B) {
      if (!open) return;
      const ch = Math.round(h * open / 6), x0 = Math.round(x - w / 2), y0 = Math.round(y - ch);
      B.style(S_CARD);
      B.rect(x0, y0, w, ch, PAPER);
      B.rect(x0 + 1, y0 + ch, w - 1, 1, SHELL[1]);                 // its shadow
      B.rect(x0 + (w >> 1) - 1, y0 - 2, 3, 2, SHELL[1]);           // the pin
      if (open < 6) return;
      B.style(S_INK);
      lines.forEach((l, i) => stampKo(B, l, x0 + 5, y0 + 4 + i * 14, INK));
    },
  };
}

/**
 * A dead lightbox still scrolling its message. @param {string} text @param {number[]} box [x, y, w, h] scene px
 * @param {number} [color]
 */
export function createTicker(text, box, color = TUBE[2]) {
  text = tr(text);
  const [bx, by, bw, bh] = box, span = measureKo(text) + 40;
  let t = 0;
  return {
    update() { t++; },
    /** @param {any} B */
    draw(B) {
      // a dying screen: it skips a few frames now and then, and the glow sags
      const k = t % 211;
      if (k > 180 && k < 186) return;
      S_GLOW.emis = k > 186 && k < 200 ? 50 : 90; B.style(S_GLOW);
      const x = bx + bw - Math.floor(t / 3) % (span + bw), y = by + ((bh - 11) >> 1);
      stampKo(B, text, x, y, color, [bx, by, bx + bw, by + bh]);
    },
  };
}

/**
 * Words from a speaker, typed out once, cut at "—" with a stutter, gone. @param {string} text @param {number} x centre
 * @param {number} y top (scene px)
 */
export function createCaption(text, x, y) {
  text = tr(text);
  const chars = [...text], cut = chars.indexOf('—') < 0 ? chars.length : chars.indexOf('—') + 1;
  let t = -1;
  return {
    /** start it (once) */
    play() { if (t < 0) t = 0; },
    get done() { return t > cut * 6 + 50; },
    update() { if (t >= 0) t++; },
    /** @param {any} B */
    draw(B) {
      if (t < 0 || t > cut * 6 + 50) return;
      const n = Math.min(cut, Math.floor(t / 6) + 1), after = t - cut * 6;
      if (after > 0 && (after >> 2) % 2 === 1) return;             // the cut: it stutters, then it is gone
      const jx = after > 0 ? ((after >> 1) % 3) - 1 : 0;
      B.style(S_CAPTION);
      stampKo(B, text, Math.round(x - measureKo(text) / 2) + jx, y, TEXT, undefined, n);
    },
  };
}
