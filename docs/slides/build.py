# 발표 자료 빌드: deck.html?s=1..20을 헤드리스 Chrome으로 1920×1080 찍어 out/slides/NN.jpg, out/og.jpg,
# out/NeonBlackout_발표자료.pdf를 만든다. out/은 clov-dev/neon-blackout-slides 저장소에 그대로 복사해 올린다.
#   python docs/slides/build.py            (CHROME 환경 변수로 Chrome 경로를 바꿀 수 있다)
import os, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE / 'out'
CHROME = os.environ.get('CHROME', r'C:\Program Files\Google\Chrome\Application\chrome.exe')
N = 20

(OUT / 'slides').mkdir(parents=True, exist_ok=True)
deck = (HERE / 'deck.html').as_uri()
with tempfile.TemporaryDirectory() as prof:
    for i in range(1, N + 1):
        png = OUT / 'slides' / f'{i:02d}.png'
        subprocess.run([CHROME, '--headless=new', f'--user-data-dir={prof}', '--hide-scrollbars', '--force-device-scale-factor=1',
                        '--window-size=1920,1080', '--virtual-time-budget=4000', '--allow-file-access-from-files',
                        f'--screenshot={png}', f'{deck}?s={i}'], check=True, capture_output=True)
        im = Image.open(png).convert('RGB')
        if im.size != (1920, 1080): sys.exit(f'slide {i}: {im.size}')
        im.save(png.with_suffix('.jpg'), quality=90, optimize=True)
        png.unlink()
        print('slide', i)

jpgs = [Image.open(OUT / 'slides' / f'{i:02d}.jpg').convert('RGB') for i in range(1, N + 1)]
jpgs[0].resize((1200, 675)).crop((0, 22, 1200, 652)).save(OUT / 'og.jpg', quality=88)
jpgs[0].save(OUT / 'NeonBlackout_발표자료.pdf', save_all=True, append_images=jpgs[1:], resolution=144)
print('ok')
