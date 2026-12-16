"""Bake the installed Forever UNIT_NAME_FONT into a local, ignored 36px glyph sheet."""
import argparse
import base64
import io
import json
import math
from pathlib import Path
import runpy
import sys

import freetype as ft

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parent / "scripts"))
SIZE = 36


def bake(data):
    face = ft.Face(io.BytesIO(data))
    if not face.family_name.startswith(b"Friz Quadrata"):
        raise ValueError(f"Unexpected unit font {face.family_name}")
    face.set_pixel_sizes(0, SIZE)
    # Use the same FreeType unhinted coverage, rounded bearings and integer
    # advances as benilla-app/src/ui_text/engine. No outline or drop shadow.
    width = 512
    alpha = bytearray()
    glyphs = {}
    x = y = 1
    line = 0
    for cp, gid in face.get_chars():
        if not gid or not chr(cp).isprintable():
            continue
        face.load_glyph(gid, ft.FT_LOAD_NO_HINTING | ft.FT_LOAD_RENDER | ft.FT_LOAD_NO_BITMAP)
        glyph = face.glyph
        bitmap = glyph.bitmap
        w, h = bitmap.width, bitmap.rows
        if x + w >= width:
            y, x, line = y + line + 2, 1, 0
        line = max(h, line)
        length = width * (y + line + 1)
        if length > len(alpha):
            alpha.extend(bytes(length - len(alpha)))
        pixels = bytes(bitmap.buffer)
        for row in range(h):
            start = (y + row) * width + x
            alpha[start:start+w] = pixels[row*bitmap.pitch:row*bitmap.pitch+w]
        glyphs[chr(cp)] = [x, y, w, h, math.ceil(glyph.metrics.horiBearingX/64),
                           glyph.bitmap_top, glyph.advance.x // 64 + 1]
        x += w + 2
    kern = {}
    if face.has_kerning:
        for a in glyphs:
            for b in glyphs:
                offset = face.get_kerning(a, b, ft.FT_KERNING_UNSCALED).x
                step = math.ceil(offset * SIZE / face.units_per_EM)
                if step < 0:
                    kern[a+b] = step
    return dict(pitch=SIZE, width=width, height=len(alpha)//width,
                alpha=base64.b64encode(alpha).decode("ascii"), glyphs=glyphs, kern=kern)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("install", "library", "wow-definitions"):
        parser.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args()
    assets = runpy.run_path(str(ROOT.parent / "scripts/classic-assets.py"))
    with assets["CascStorage"](args.install, args.library, "wowf", definitions=args.wow_definitions) as storage:
        sheet = bake(storage.read("id:615960"))  # Fonts/FRIZQT__.TTF
    output = ROOT / "private/unit-font.json"
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(sheet, separators=(",", ":")), encoding="utf-8")
    print(output, len(sheet["glyphs"]), "glyphs,", len(sheet["kern"]), "kerned pairs")


if __name__ == "__main__":
    main()
