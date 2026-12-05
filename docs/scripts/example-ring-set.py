# The README's example ring set: a sprite sheet with a Medium and a Large frame, each with its background, and its
# ring file in Foundry's layout. Run: python3 docs/scripts/example-ring-set.py docs/example-ring-set
import json, sys
from PIL import Image, ImageDraw
out = sys.argv[1]
THICKNESS = 0.12  # ringThickness: the band's width in half widths of the frame
SIZES = [('med', 512, 1), ('lrg', 1024, 2)]  # name, frame side, gridTarget

def ring(n):
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c, half = n / 2, n / 2
    inner, outer = half * 2 / 3, half * (2 / 3 + THICKNESS)
    d.ellipse((c - outer, c - outer, c + outer, c + outer), fill=(235, 235, 235, 255))
    d.ellipse((c - outer, c - outer, c + outer, c + outer), outline=(120, 120, 120, 255), width=max(2, n // 128))
    d.ellipse((c - inner, c - inner, c + inner, c + inner), fill=(0, 0, 0, 0), outline=(120, 120, 120, 255), width=max(2, n // 128))
    return img

def background(n):
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c, r = n / 2, n / 2 * (2 / 3 + THICKNESS / 2)
    for i in range(32):  # a soft radial glow, dark blue at the edge
        f = i / 31
        rr = r * (1 - f)
        d.ellipse((c - rr, c - rr, c + rr, c + rr), fill=(int(30 + 60 * f), int(40 + 70 * f), int(70 + 110 * f), 255))
    return img

width = sum(2 * n for _, n, _ in SIZES)
height = max(n for _, n, _ in SIZES)
sheet = Image.new('RGBA', (width, height), (0, 0, 0, 0))
frames, x = {}, 0
for name, n, grid in SIZES:
    for suffix, img in (('ring-bkg', background(n)), ('ring', ring(n))):
        sheet.paste(img, (x, 0))
        frame = {'frame': {'x': x, 'y': 0, 'w': n, 'h': n}, 'rotated': False, 'trimmed': False,
                 'sourceSize': {'w': n, 'h': n}, 'anchor': {'x': 0.5, 'y': 0.5}}
        if suffix == 'ring':
            frame.update(gridTarget=grid, ringThickness=THICKNESS)
        frames[f'{name}-{suffix}'] = frame
        x += n
sheet.save(f'{out}/example-rings.webp', lossless=True)
json.dump({'config': {'defaultColorBand': {'startRadius': round(2 / 3, 4), 'endRadius': round(2 / 3 + THICKNESS, 4)}},
           'frames': frames, 'meta': {'image': 'example-rings.webp', 'size': {'w': width, 'h': height}}},
          open(f'{out}/example-rings.json', 'w'), indent=2)
