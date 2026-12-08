// @ts-check
// NEON BLACKOUT — a Hangul pixel font for the few words the world says (subtitles, notes, the menu). The engine's
// fonts (engine/ui/font.js) are Latin only. Each syllable is a 12 × 12 cell of 1-bit pixels written here as hex
// rows (3 hex digits = 12 px, left bit first), traced once from a 12 px bitmap face: no font file, no image.
// Only the syllables the game uses are here; a missing one draws as an empty box (add it to G below).
//
//   FONT_KO                 a Font for engine/ui/font.js draw(ui, text, x, y, { font: FONT_KO, ... })
//   measureKo(text)         px width of one line
//   stampKo(B, text, x, y, color, clip?)   draw into a live batch (scene px) through B.rect; clip = [x0, y0, x1, y1]

import { FONT_UI } from './engine/ui/font.js';

/** syllable → 12 rows of 12 px as hex */
const G = {
  이: '004384444444444444444444384004004000', 불: '2043fc2043fc7fe0203fc0043fc2003fc000', 만: '7c44444444474447c40040042002003fc000',
  은: '1f82042041f80000007fe0002002003fc000', 꺼: '0047e412412413c224244444084004004000', 지: '0047f4084084084144144224414004004000',
  않: '38444444744438400401027e2182243d8000', 게: '0147940940940f4114114214414014004000', 해: '324024fe402433c4a44a44a4324024004000',
  마: '0047c44444444444474444447c4004004000', 막: '7c44444474447c40040003fc004004004000', 작: '7f40840871442244140003fc004004004000',
  업: '38444447c4443840040002043fc2043fc000', 미: '0047c44444444444444444447c4004004000', 완: '1c42242241c70840847f40042002003fc000',
  료: '0003fc0043fc2002003fc0900907fe000000', 어: '00438444444447c444444444384004004000', 서: '00410410410413c284284444824004004000',
  오: '0001f82042042041f80200200207fe000000', 세: '0142142142142f4214514514894014004000', 요: '0001f82042042041f80900900907fe000000',
  늘: '2002003fc0007fe0003fc0043fc2003fc000', 도: '0003fc2002002003fc0200200207fe000000', 상: '0840840841472244140001f82042041f8000',
  광: '7e40241241471047f40001f82042041f8000', 원: '1c42242241c40047f408409c2042003fc000', 제: '014f942142142f4214514514894014004000',
  거: '0047c404404407c084084104604004004000', 근: '3fc0040040040087fe0000002002003fc000', 무: '3fc2042043fc0000007fe020020020020000',
  종: '3fc0200d032c0207fe0001f82042041f8000', 신: '0840841441442244140040042002003fc000', 호: '0f00003fc0901081080f00200207fe000000',
  가: '0047c4044044044087084104604004004000', 없: '38444447c4443840040002483c82543e2000', 습: '02006009030c0007fe0002043fc2043fc000',
  니: '00440440440440440440441c7e4004004000', 다: '0047c440440440440740441c7e4004004000', 여: '00438444447c44444447c444384004004000',
  기: '0047c4044044044084084104604004004000', 까: '0047e4124124124227244444084004004000', 시: '004084084084084144144224414004004000',
  설: '1041041bc244c240003fc0043fc2003fc000', 정: '7c410413c2844448240001f82042041f8000', 전: 'fe410413c2844448240040042002003fc000',
  체: '714014f942142f4214514514894014004000', 소: '0000200200500883060200200207fe000000', 리: '0047c40440447c440440441c7e4004004000',
  효: '0f00003fc0901081080f00900907fe000000', 과: '0047e40240241241271441047f4004004000', 음: '1f82042041f80007fe0003fc2042043fc000',
  환: '0847f41442241c70847f40042002003fc000', 경: '7c407c04408413c6040001f82042041f8000', 돌: '3fc2003fc0207fe0003fc0043fc2003fc000',
  아: '004384444444444447444444384004004000', 켜: '0047c407c0447c407c084104604004004000', 끄: '0003bc0840840840841041080007fe000000',
  계: '0147940f4094094174114214414014004000', 속: '02006009032c0207fe0003fc004004004000', 메: '0147944944944f4494494494794014004000',
  인: '3844444444444443840040042002003fc000', 뉴: '2002002003fc0000007fe108108108108000',
  빛: '4444447c44447c40040700001fc05038e000', 줘: '0047f40841446340047f40840bc084004000',
  날: '40440440741c7e40003fc0043fc2003fc000', 밤: '4444447c74444447c40003fc2042043fc000', 비: '0044444444447c44444444447c4004004000', 차: '1c40047f4084084147144224414004004000', 단: '7e440440440741c7e40040042002003fc000',
  랜: '79409479441c4147d40140042002003fc000', 간: '7c40440440470841046040042002003fc000', 흘: '0203fc1080f07fe0003fc0043fc2003fc000', 렀: '7c40447dc4044047e4000088088154222000', 라: '0047c40440447c440740441c7e4004004000', 면: '7c447c44444447c7c40040042002003fc000',
  악: '3844444474443840040003fc004004004000', 끝: '3bc0840841087fe0003fc2003fc2003fc000', 플: '3fc0903fc0007fe0003fc0043fc2003fc000', 레: '0147940940947f44144144147d4014004000', 진: '7f40840841442244140040042002003fc000', 횟: '0847f41442241c40847f40000200d8304000', 수: '02006009030c0000007fe020020020020000', 걷: '7c404407c0841046040003fc2002003fc000', 점: '7c410413c2844448240003fc2042043fc000', 프: '0003fc0900900903fc0000000007fe000000', 주: '3fe0200500883060007ff020020020020000', 먹: '7c444447c4447c40040003fc004004004000', 대: '0247a442442443c4244244247e4024004000', 분: '2043fc2043fc0007fe0200202202003fc000', 초: '0700001fc0200500883040200207fe000000', 번: '4444447fc4444447c40040042002003fc000',
  꽂: '3bc0840841280207fe0003fc06009030c000',
  등: '3fc2002003fc0007fe0001f82042041f8000',
  록: '3fc0043fc2003fc0207fe0003fc004004000',
  안: '3844444444474443840040042002003fc000',
  끕: '3bc0840841087fe0000002043fc2043fc000',
  한: '384004fe42874444443840042002003fc000',
  국: '3fc0040040087fe0200203fc004004004000',
  언: '38444447c4444443840040042002003fc000',
  을: '1f82041f80007fe0003fc0043fc2003fc000',
  는: '2002002003fc0000007fe0002002003fc000',
  중: '3fc0200d030c0007fe0201f82042041f8000',
  하: '384004fe4004384447444444384004004000', 새: '02422422422423c2245245248a4024004000', 저: '004fe410410413c284284444824004004000',
  장: '7f40840871442244140001f82042041f8000', 됨: '3e42042043e40847f40003fc2042043fc000',
  된: '7e44044047e40840847fc0042002003fc000', 그: '0003fc0040040040040040080087fe000000', 뒤: '0043f42042043f40047fc084084084004000', 로: '0003fc0043fc2002003fc0200207fe000000', 았: '384444447444384004000088088154222000',
  '—': '000000000000000fff000000000000000000',
};
/** Latin and punctuation the lines need, as string art on the same 11 px body (rows top to bottom) */
const P = {
  '.': ['', '', '', '', '', '', '', '', '##', '##'],
  '…': ['', '', '', '', '', '', '', '', '#.#.#'],
  ',': ['', '', '', '', '', '', '', '', '##', '##', '#'],
  '%': ['', '', '##...#', '##..#', '...#', '..#', '.#', '#..##', '...##'],
  '0': ['', '', '.###', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###'],
  '1': ['', '', '..#', '.##', '..#', '..#', '..#', '..#', '.###'],
  '2': ['', '', '.###', '#...#', '....#', '..##', '.#', '#', '#####'],
  '3': ['', '', '####', '....#', '....#', '.###', '....#', '....#', '####'],
  '4': ['', '', '...#', '..##', '.#.#', '#..#', '#####', '...#', '...#'],
  '5': ['', '', '#####', '#', '####', '....#', '....#', '#...#', '.###'],
  '6': ['', '', '.###', '#', '#', '####', '#...#', '#...#', '.###'],
  '7': ['', '', '#####', '....#', '...#', '..#', '..#', '..#', '..#'],
  '8': ['', '', '.###', '#...#', '#...#', '.###', '#...#', '#...#', '.###'],
  '9': ['', '', '.###', '#...#', '#...#', '.####', '....#', '....#', '.###'],
  '<': ['', '', '', '...#', '..#', '.#', '#', '.#', '..#', '...#'],
  '>': ['', '', '', '#', '.#', '..#', '...#', '..#', '.#', '#'],
};
const H = 11;

/** @param {string} hex @returns {{ bits: Uint8Array, w: number, h: number, adv: number, yo: number }} */
function fromHex(hex) {
  const bits = new Uint8Array(12 * H);
  let w = 0;
  for (let y = 0; y < H; y++) {
    const v = parseInt(hex.slice(y * 3, y * 3 + 3), 16);
    for (let x = 0; x < 12; x++) if (v & (1 << (11 - x))) { bits[y * 12 + x] = 1; w = Math.max(w, x + 1); }
  }
  return { bits, w: 12, h: H, adv: 12, yo: 0 };
}
/** @param {string[]} rows */
function fromArt(rows) {
  const w = Math.max(1, ...rows.map((r) => r.length)), bits = new Uint8Array(w * H);
  rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x] === '#') bits[y * w + x] = 1; });
  return { bits, w, h: H, adv: w + 2, yo: 0 };
}

const glyphs = new Map();
for (const [ch, hex] of Object.entries(G)) glyphs.set(ch.charCodeAt(0), fromHex(hex));
for (const [ch, rows] of Object.entries(P)) glyphs.set(ch.charCodeAt(0), fromArt(rows));
// Latin for the English lines: every printable ASCII char this face lacks, from the engine's 5 × 7 UI font, set on
// the same body as the digits above (its cap top on row 2)
for (let c = 33; c < 127; c++) {
  if (glyphs.has(c)) continue;
  const g = FONT_UI.glyphs.get(c);
  if (!g || !g.bits) continue;
  const bits = new Uint8Array(g.w * H);
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) if (g.bits[j * g.w + i] && j + g.yo + 2 < H) bits[(j + g.yo + 2) * g.w + i] = 1;
  glyphs.set(c, { bits, w: g.w, h: H, adv: g.adv, yo: 0 });
}
const BOX = fromArt(['', '#########', '#.......#', '#.......#', '#.......#', '#.......#', '#.......#', '#.......#', '#########']);

/** @type {any} */
export const FONT_KO = { name: 'ko', height: H, lineHeight: 15, space: 5, glyphs, kern: new Map(), missing: BOX, scale: 1 };

/** @param {string} text */
export function measureKo(text) {
  let w = 0;
  for (const ch of text) w += ch === ' ' ? FONT_KO.space : (glyphs.get(ch.charCodeAt(0)) ?? BOX).adv;
  return w;
}

/**
 * Draw one line into a live batch in scene px, run by run (B.rect), optionally clipped to [x0, y0, x1, y1).
 * @param {any} B @param {string} text @param {number} x @param {number} y @param {number} color
 * @param {number[]} [clip] @param {number} [count] how many characters (a typewriter)
 */
export function stampKo(B, text, x, y, color, clip, count = Infinity) {
  let cx = Math.round(x), n = 0;
  const [x0, y0, x1, y1] = clip ?? [-1e9, -1e9, 1e9, 1e9];
  for (const ch of text) {
    if (n++ >= count) break;
    if (ch === ' ') { cx += FONT_KO.space; continue; }
    const g = glyphs.get(ch.charCodeAt(0)) ?? BOX;
    if (cx + g.w >= x0 && cx < x1) {
      for (let j = 0; j < g.h; j++) {
        const py = Math.round(y) + j;
        if (py < y0 || py >= y1) continue;
        for (let i = 0; i < g.w; i++) {
          if (!g.bits[j * g.w + i]) continue;
          let e = i; while (e + 1 < g.w && g.bits[j * g.w + e + 1]) e++;   // one rect per run
          const a = Math.max(cx + i, x0), b = Math.min(cx + e + 1, x1);
          if (b > a) B.rect(a, py, b - a, 1, color);
          i = e;
        }
      }
    }
    cx += g.adv;
  }
  return cx;
}
