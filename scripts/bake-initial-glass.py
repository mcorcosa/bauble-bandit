"""Bake the cream campaign's satin baubles into the existing Pixi frame rectangles."""

import json
import math
import runpy
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
BAKED = ROOT / "public/assets/bauble-bandit/baked"
SOURCE = ROOT / "art/initial-polish/glass.webp"

# Both sets use the same frame registration and source cell layout.
# Load the existing helpers without invoking the other campaign's bake.
layout = runpy.run_path(str(Path(__file__).with_name("bake-painted-ornaments.py")))
source_cell = layout["source_cell"]
register = layout["register"]


def glass_pose(sprite, angle):
    """Roll the soft motif over the round face, keeping the cap and silhouette fixed."""
    if angle == 0:
        return sprite
    width, height = sprite.size
    top = height - width
    radius = width / 2
    body = sprite.crop((0, top, width, height))
    travel = radius * math.sin(angle)

    def sample(x, y):
        distance = math.hypot(x - radius, y - radius) / radius
        # Stop displacement where the surface turns away.
        depth = max(0, 1 - (distance / .94) ** 2)
        return x, y + travel * depth

    mesh = []
    for y in range(0, width, 6):
        for x in range(0, width, 6):
            right, bottom = min(x + 6, width), min(y + 6, width)
            corners = (*sample(x, y), *sample(x, bottom), *sample(right, bottom), *sample(right, y))
            mesh.append(((x, y, right, bottom), corners))
    rolled = body.transform(body.size, Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)
    rolled.putalpha(body.getchannel("A"))
    result = sprite.copy()
    result.paste(rolled, (0, top))
    return result


def register_bauble(atlas, frame, sprite, width):
    # The same stamp is sampled at 35–55 px on the board and smaller in the HUD.
    # Prefilter in premultiplied alpha to soften stair steps without dark fringes.
    sprite = sprite.convert("RGBa").filter(ImageFilter.GaussianBlur(1.25)).convert("RGBA")
    height = round(width * sprite.height / sprite.width)
    register(atlas, frame, sprite, width, height, 89)


def contact_shadow():
    """The renderer already projects this stamp onto the board beneath the ball."""
    shadow = Image.new("RGBA", (180, 180))
    for box, color, blur in (
        ((37, 83, 148, 107), (152, 78, 20, 72), 8),
        ((54, 86, 126, 100), (84, 40, 14, 111), 4),
    ):
        layer = Image.new("RGBA", shadow.size)
        ImageDraw.Draw(layer).ellipse(box, fill=color)
        shadow.alpha_composite(layer.filter(ImageFilter.GaussianBlur(blur)))
    return shadow


def main():
    manifest = json.loads((BAKED / "manifest.json").read_text())
    frames = manifest["frames"]
    with Image.open(SOURCE) as image:
        master = image.convert("RGBA")
    cell = layout["SOURCE_CELL"]
    assert master.size == (9 * cell, 5 * cell)
    with Image.open(BAKED / "board.png") as image:
        board = image.convert("RGBA")
    with Image.open(BAKED / "boosters.png") as image:
        powers = image.convert("RGBA")

    for column, color in enumerate(layout["COLORS"]):
        normal = source_cell(master, column, 0)
        for index, angle in enumerate(manifest["tilt"]):
            pose = glass_pose(normal, angle)
            # Keep the full cap inside the 140 px square used by goal and teaching icons.
            register_bauble(board, frames[f"body-{color}-{index}"], pose, 120)
        for row, kind in enumerate(layout["POWERS"], 1):
            frame = manifest["boosterFrames"][f"booster-{kind}-{color}-2"]
            register_bauble(powers, frame, source_cell(master, column, row), 122)

    clear = source_cell(master, 0, 4)
    cracked = source_cell(master, 1, 4).resize(clear.size, Image.Resampling.LANCZOS)
    for index, frost in enumerate((clear, Image.blend(clear, cracked, .45), cracked)):
        register(board, frames[f"ice-{index}"], frost, 141, 143)
    register(board, frames["star"], source_cell(master, 2, 4), 63, 61)
    register(board, frames["shadow"], contact_shadow(), 180, 180)

    board.save(BAKED / "board.png")
    powers.save(BAKED / "boosters.png")


if __name__ == "__main__":
    main()
