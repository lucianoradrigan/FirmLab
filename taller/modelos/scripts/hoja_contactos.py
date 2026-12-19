"""Pone imágenes PNG en una grilla con su nombre (para revisar). python3 hoja_contactos.py out.png a.png b.png …"""
import sys
from PIL import Image, ImageDraw
out, files = sys.argv[1], sys.argv[2:]
n = len(files); cols = min(4, n); rows = (n + cols - 1) // cols
S = 320
sheet = Image.new("RGB", (cols * S, rows * (S + 20)), "#e9eaec")
d = ImageDraw.Draw(sheet)
for k, f in enumerate(files):
    im = Image.open(f).convert("RGBA")
    x, y = (k % cols) * S, (k // cols) * (S + 20)
    sheet.paste(im, (x, y), im)
    d.text((x + 6, y + S + 4), f.rsplit("/", 1)[-1], fill="#222")
sheet.save(out)
