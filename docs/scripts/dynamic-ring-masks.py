# Preset pop-out masks: white = the subject may draw over the ring there. Canvas centre = ring centre.
import sys
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1]
N = 512
SIDES = {'top': (0, 0, N, N // 2), 'bottom': (0, N // 2, N, N), 'left': (0, 0, N // 2, N), 'right': (N // 2, 0, N, N)}
PRESETS = {'top': ['top'], 'bottom': ['bottom'], 'left': ['left'], 'right': ['right'],
           'top-left': ['top', 'left'], 'top-right': ['top', 'right'], 'all': ['top', 'bottom'], 'none': []}
RING = 0.8  # ring outer diameter as a share of the canvas (plan default)
tiles = []
for name, sides in PRESETS.items():
    m = Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(m)
    for s in sides: d.rectangle(SIDES[s], fill=255)
    m.save(f'{out}/mask-{name}.png')
    t = Image.new('RGB', (N, N), (30, 30, 34))
    t.paste((124, 92, 255), (0, 0), m)
    td = ImageDraw.Draw(t)
    r = N * RING / 2; c = N / 2
    td.ellipse((c - r, c - r, c + r, c + r), outline=(220, 220, 220), width=int(N * 0.04))
    td.ellipse((c - r * .9, c - r * .9, c + r * .9, c + r * .9), outline=(120, 120, 120), width=2)
    td.text((12, N - 28), name, fill=(255, 255, 255), font=ImageFont.load_default(size=22))
    tiles.append(t.resize((256, 256)))
sheet = Image.new('RGB', (256 * 4, 256 * 2), (0, 0, 0))
for i, t in enumerate(tiles): sheet.paste(t, ((i % 4) * 256, (i // 4) * 256))
sheet.save(f'{out}/masks-overview.png')
