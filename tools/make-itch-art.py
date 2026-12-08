# The itch page's art in the game's own pixels: section headers (a neon sign on a dark plate, the robot's tube
# filling a step per section), the banner, the page background.
import json, os
from PIL import Image, ImageFilter

SP = r"C:/Users/mbc/AppData/Local/Temp/claude/ea33902f3bd50271/d731bba8-4488-4be5-ae0c-b2fbf38dcbdd/scratchpad"
OUT = r"C:/Users/mbc/Desktop/고우진/neon-blackout/docs/itch"
F = json.load(open(os.path.join(SP, 'fonts.json'), encoding='utf8'))
# the Korean syllables the headers need, traced from a 12 px face (12 rows of 12 px as hex, row 0 dropped like hangul.js)
KO = {'소': '0000000200200500883060200200207fe000', '개': '0000247a40a40a40bc124124224424024004', '싸': '0000042442442442442475a44a4914004004',
      '우': '0001f82042041f80000007fe020020020020', '는': '0002002002003fc0000007fe0002002003fc', '법': '0004444447fc4444447c40002043fc2043fc',
      '도': '0000003fc2002002003fc0200200207fe000', '시': '000004084084084084144144224414004004', '조': '0000003fc0200500883040200200207fe000',
      '작': '0007f40840871442244140003fc004004004', '불': '0002043fc2043fc7fe0203fc0043fc2003fc', '을': '0001f82041f80007fe0003fc0043fc2003fc',
      '지': '0000047f4084084084144144224414004004', '켜': '0000047c407c0447c407c084104604004004', '끝': '0003bc0840841087fe0003fc2003fc2003fc',
      '까': '0000047e4124124124227244444084004004'}

def ink(text, font):
    """lit px of a line [(x, y)] and its width, in font px"""
    out, cx = [], 0
    for ch in text:
        if ch == ' ': cx += 4 if font == 'ui' else 5; continue
        if font == 'ko' and ch in KO:
            h = KO[ch][3:] + '000'
            for y in range(11):
                v = int(h[y * 3:y * 3 + 3], 16)
                for x in range(12):
                    if v & (1 << (11 - x)): out.append((cx + x, y))
            cx += 12; continue
        g = F[font]['g'].get(ch) or F['ui']['g'].get(ch)
        if not g: cx += 4; continue
        for j in range(g['h']):
            for i in range(g['w']):
                if g['bits'][j * g['w'] + i] == '1': out.append((cx + i, j + g['yo']))
        cx += g['adv']
    return out, cx - 1

def hexc(s): return tuple(int(s[i:i + 2], 16) for i in (1, 3, 5))
PINK = [hexc('#6a1f45'), hexc('#ff4fa8'), hexc('#ffc2e2')]
CYAN = [hexc('#1d5c66'), hexc('#3fd8e8'), hexc('#9ff4fa')]
GREEN = [hexc('#16201a'), hexc('#6dff8a'), hexc('#d8ffe0'), hexc('#1e4a2a')]

def header(num, label, font, level, path, col=PINK):
    W0, H0, S = 210, 30, 3
    base = Image.new('RGB', (W0, H0), hexc('#0b0912'))
    px = base.load()
    for y in range(H0):                       # a dark brick wall
        for x in range(W0):
            row, off = y // 5, (y // 5 % 2) * 6
            if y % 5 == 4 or (x + off) % 12 == 11: px[x, y] = hexc('#08070d')
            elif (x * 7 + y * 3) % 29 == 0: px[x, y] = hexc('#100d18')
    for x in range(W0): px[x, 0] = hexc('#2b2733'); px[x, H0 - 1] = hexc('#2b2733')
    # the tube: a housing, the green fill rising a fifth per section
    tx, ty = 8, 4
    for y in range(ty - 1, ty + 23):
        for x in range(tx - 1, tx + 6): px[x, y] = hexc('#2b2733')
    for y in range(ty + 1, ty + 21):
        for x in range(tx + 1, tx + 4): px[x, y] = GREEN[0]
    top = ty + 21 - round(20 * level / 5)
    for y in range(top, ty + 21):
        for x in range(tx + 1, tx + 4): px[x, y] = GREEN[1]
        px[tx + 2, y] = GREEN[2]
    # the number, dim
    pts, w = ink(num, 'ui')
    for (x, y) in pts: px[20 + x, 12 + y] = hexc('#8a8496')
    big = base.resize((W0 * S, H0 * S), Image.NEAREST)
    # the sign: K x K cells with a hot core, over a soft glow
    K = 2
    pts, w = ink(label, font)
    hgt = 7 * K if font == 'ui' else 22
    x0, y0 = 38, (H0 - hgt) // 2
    sign = Image.new('RGBA', (W0 * S, H0 * S), (0, 0, 0, 0))
    sp = sign.load()
    for (u, v) in pts:
        for a in range(K * S):
            for b in range(K * S):
                X, Y = (x0 + u * K) * S + a, (y0 + v * K) * S + b
                if 0 <= X < W0 * S and 0 <= Y < H0 * S:
                    core = S <= a < 2 * S and S <= b < 2 * S if K == 2 else False
                    sp[X, Y] = (*(col[2] if core else col[1]), 255)
    glow = Image.new('RGBA', sign.size, (0, 0, 0, 0))
    glow.paste(Image.new('RGBA', sign.size, (*col[1], 150)), mask=sign.split()[3])
    glow = glow.filter(ImageFilter.GaussianBlur(7))
    tglow = Image.new('RGBA', big.size, (0, 0, 0, 0))   # the tube's glow
    tg = Image.new('L', big.size, 0); tgp = tg.load()
    for y in range(top * S, (ty + 21) * S):
        for x in range((tx + 1) * S, (tx + 4) * S): tgp[x, y] = 170
    tglow.paste(Image.new('RGBA', big.size, (*GREEN[1], 255)), mask=tg.filter(ImageFilter.GaussianBlur(6)))
    img = big.convert('RGBA')
    img = Image.alpha_composite(img, tglow)
    img = Image.alpha_composite(img, glow)
    img = Image.alpha_composite(img, sign)
    img.convert('RGB').save(path)

EN = [('01', 'ABOUT'), ('02', 'HOW TO FIGHT'), ('03', 'THE CITY'), ('04', 'CONTROLS'), ('05', 'KEEP IT LIT')]
KOR = [('01', '소개'), ('02', '싸우는 법'), ('03', '도시'), ('04', '조작'), ('05', '불을 지켜')]
for i, (n, l) in enumerate(EN): header(n, l, 'ui', i + 1, os.path.join(OUT, f'h_en_{i + 1}.png'), PINK if i % 2 == 0 else CYAN)
for i, (n, l) in enumerate(KOR): header(n, l, 'ko', i + 1, os.path.join(OUT, f'h_ko_{i + 1}.png'), PINK if i % 2 == 0 else CYAN)

# the banner: the title over the street (the menu without its rows), the tagline in the game's letters under it
src = Image.open(os.path.join(SP, 'cover_src.png')).convert('RGB')   # 960 x 540, the title at scale 2
# the title sits at the banner's middle, so a wide crop of it (a Notion cover) still shows all of it; the sky above
# the street's top is filled with the sky's commonest colour
sky = max(src.crop((0, 0, 960, 1)).convert('RGB').getcolors(4096))[1]
ban = Image.new('RGB', (960, 300), sky); ban.paste(src.crop((0, 0, 960, 267)), (0, 33))
ban = ban.convert('RGBA')
shade = Image.new('RGBA', ban.size, (0, 0, 0, 0)); sh = shade.load()
for y in range(ban.size[1]):
    a = max(0, int(200 * (y - 215) / 85)) if y > 215 else 0
    for x in range(ban.size[0]): sh[x, y] = (7, 6, 12, min(220, a))
ban = Image.alpha_composite(ban, shade)
bp = ban.load()
for text, font, y, c in [('A small robot. The last light in a city going dark.', 'ui', 266, hexc('#d6d0de'))]:
    pts, w = ink(text, font); x0 = (960 - w * 2) // 2
    for (u, v) in pts:
        for a in range(2):
            for b in range(2): bp[x0 + u * 2 + a, y + v * 2 + b] = (*c, 255)
ban.convert('RGB').save(os.path.join(OUT, 'banner.png'))

# the page background: the street, darkened, at twice its size
bg = src.resize((1920, 1080), Image.NEAREST).convert('RGBA')
bg = Image.alpha_composite(bg, Image.new('RGBA', bg.size, (7, 6, 12, 165)))
bg.convert('RGB').save(os.path.join(OUT, 'page_bg.png'))
print('ok')
