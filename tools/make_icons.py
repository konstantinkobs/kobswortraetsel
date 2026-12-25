#!/usr/bin/env python3
"""Erzeugt die PNG-Icons (KOBS-Raster) in icons/.

Wird von der GitHub Action .github/workflows/icons.yml ausgeführt,
weil die PNG-Dateien nicht als Text ins Repo gepusht werden können.
Lokal:  python3 tools/make_icons.py   (braucht Pillow)
"""
import os

from PIL import Image, ImageDraw, ImageFont

BLUE = (21, 97, 157)        # #15619D
DARK = (25, 19, 8)          # #191308
LIGHT = (255, 251, 252)     # #FFFBFC
GREY = (211, 212, 217)      # #D3D4D9
YELLOW = (255, 224, 138)
SKY = (188, 222, 246)
GREEN = (196, 241, 190)     # #C4F1BE

# 4x4-Raster: (Farbe, Buchstabe oder None)
CELLS = [
    [(GREY, None), (LIGHT, "K"), (LIGHT, "O"), (LIGHT, "B")],
    [(LIGHT, None), (YELLOW, None), (SKY, "S"), (SKY, None)],
    [(LIGHT, None), (GREY, None), (LIGHT, None), (GREEN, None)],
    [(GREY, None), (LIGHT, None), (LIGHT, None), (LIGHT, "?")],
]

FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
]


def load_font(size):
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def make_icon(px):
    img = Image.new("RGB", (px, px), BLUE)
    draw = ImageDraw.Draw(img)
    margin = px * 0.09
    grid = px - 2 * margin
    cell = grid / 4
    line = max(2, round(px * 0.012))
    font = load_font(round(cell * 0.52))
    for row in range(4):
        for col in range(4):
            color, letter = CELLS[row][col]
            x0 = margin + col * cell
            y0 = margin + row * cell
            draw.rectangle([x0, y0, x0 + cell, y0 + cell], fill=color)
            if letter:
                draw.text(
                    (x0 + cell / 2, y0 + cell / 2),
                    letter,
                    font=font,
                    fill=DARK,
                    anchor="mm",
                )
    for i in range(5):
        p = margin + i * cell
        draw.line([p, margin, p, margin + grid], fill=DARK, width=line)
        draw.line([margin, p, margin + grid, p], fill=DARK, width=line)
    return img


def main():
    out_dir = os.path.join(os.path.dirname(__file__), "..", "icons")
    os.makedirs(out_dir, exist_ok=True)
    for name, px in [
        ("icon-512.png", 512),
        ("icon-192.png", 192),
        ("apple-touch-icon.png", 180),
    ]:
        make_icon(px).save(os.path.join(out_dir, name), optimize=True)
        print("geschrieben:", os.path.join("icons", name))


if __name__ == "__main__":
    main()
