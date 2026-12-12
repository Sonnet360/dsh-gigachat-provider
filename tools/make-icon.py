"""Draws the plugin icon: a rounded green tile with a chat bubble and 'ГЧ'."""
from PIL import Image, ImageDraw, ImageFont
import os, sys

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icon-180.png")
SIZE = 180
img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
# GigaChat brand-ish green gradient tile
for y in range(SIZE):
    t = y / SIZE
    d.line([(0, y), (SIZE, y)], fill=(int(24 + 30 * t), int(170 - 40 * t), int(110 - 30 * t), 255))
# bubble
d.rounded_rectangle([30, 36, 150, 124], radius=26, fill=(255, 255, 255, 255))
d.polygon([(58, 124), (58, 152), (90, 124)], fill=(255, 255, 255, 255))
font = None
for candidate in (
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    r"C:\Windows\Fonts\segoeui.ttf",
):
    if os.path.exists(candidate):
        try:
            font = ImageFont.truetype(candidate, 50)
            break
        except OSError:
            continue
if font is None:
    font = ImageFont.load_default()
text = "ГЧ"
box = d.textbbox((0, 0), text, font=font)
w, h = box[2] - box[0], box[3] - box[1]
d.text(((SIZE - w) / 2 - box[0], (96 + 30 - h) / 2 - box[1] - 4), text, font=font, fill=(18, 140, 92, 255))
img.save(OUT, "PNG")
print("icon written:", os.path.abspath(OUT))
