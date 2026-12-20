"""Repack the Under the Bough glass into the campaign's registered Pixi frames."""

import json
import math
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
BAKED = ROOT / "public/assets/bauble-bandit/baked"
MASTER = ROOT / "art/under-the-bough/painted-ornaments.webp"
COLORS = ("red", "orange", "yellow", "green", "blue", "purple", "cyan", "pink", "gray")
POWERS = ("bomb", "crossburst", "color-sweep")
SOURCE_CELL = 240


def source_cell(master, column, row):
    x, y = column * SOURCE_CELL, row * SOURCE_CELL
    sprite = master.crop((x, y, x + SOURCE_CELL, y + SOURCE_CELL))
    return sprite.crop(sprite.getchannel("A").getbbox())


def glass_pose(sprite, angle):
    """Keep the round shell registered while its painted latitudes roll with the conveyor."""
    w, h = sprite.size
    cap = h - w
    body = sprite.crop((0, cap, w, h))
    mesh = []
    for y in range(0, w, 3):
        end = min(w, y + 3)
        # A spherical latitude moves furthest at center and vanishes at the limb.
        def source_y(line):
            position = 2 * line / w - 1
            return line + .34 * w * math.sin(angle) * (1 - position ** 2)

        lo, hi = source_y(y), source_y(end)
        mesh.append(((0, y, w, end), (0, lo, 0, hi, w, hi, w, lo)))
    body = body.transform(body.size, Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)
    cap_height = max(1, round(cap * math.cos(angle)))
    result = Image.new("RGBA", (w, w + cap_height))
    result.paste(sprite.crop((0, 0, w, cap)).resize((w, cap_height), Image.Resampling.LANCZOS))
    result.paste(body, (0, cap_height))
    return result


def register(atlas, frame, sprite, width, height, center_y=None):
    x, y, w, h = (frame[key] for key in ("x", "y", "w", "h"))
    assert width <= w and height <= h
    cell = Image.new("RGBA", (w, h))
    sprite = sprite.resize((width, height), Image.Resampling.LANCZOS)
    cell.paste(sprite, ((w - width) // 2, (center_y or h // 2) - height // 2))
    atlas.paste(cell, (x, y))


def main():
    manifest = json.loads((BAKED / "manifest.json").read_text())
    with Image.open(MASTER) as source:
        master = source.convert("RGBA")
    assert master.size == (9 * SOURCE_CELL, 5 * SOURCE_CELL)
    board_path, powers_path = BAKED / "board.png", BAKED / "boosters.png"
    with Image.open(board_path) as source:
        board = source.convert("RGBA")
    with Image.open(powers_path) as source:
        powers = source.convert("RGBA")
    frames = manifest["frames"]
    for col, color in enumerate(COLORS):
        normal = source_cell(master, col, 0)
        for i, tilt in enumerate(manifest["tilt"]):
            sprite = glass_pose(normal, tilt)
            height = round(119 * sprite.height / sprite.width)
            register(board, frames[f"body-{color}-{i}"], sprite, 119, height, 89)
        for row, kind in enumerate(POWERS, start=1):
            sprite = source_cell(master, col, row)
            key = f"booster-{kind}-{color}-2"
            register(powers, manifest["boosterFrames"][key], sprite, 124, 141, 89)

    intact = source_cell(master, 0, 4)
    cracked = source_cell(master, 1, 4).resize(intact.size, Image.Resampling.LANCZOS)
    for i, ice in enumerate((intact, Image.blend(intact, cracked, .45), cracked)):
        register(board, frames[f"ice-{i}"], ice, 143, 146)
    register(board, frames["star"], source_cell(master, 2, 4), 63, 64)
    board.save(board_path)
    powers.save(powers_path)


if __name__ == "__main__":
    main()
