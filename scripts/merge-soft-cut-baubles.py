"""Merge the PNG from /scripts/soft-cut-baubles-bake.html into the campaign board atlas."""

import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image


ATLAS = Path(__file__).resolve().parents[1] / "public/assets/bauble-bandit/baked"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("body_cells", type=Path, help="PNG downloaded from the local bake page")
    parser.add_argument("--baseline", type=Path, default=ATLAS / "board.png")
    parser.add_argument("--output", type=Path, default=ATLAS / "board.png")
    args = parser.parse_args()
    frames = json.loads((ATLAS / "manifest.json").read_text())["frames"]
    body = {key: frame for key, frame in frames.items() if key.startswith("body-")}
    if len(body) != 45:
        raise ValueError(f"Expected 45 body cells, got {len(body)}")
    with Image.open(args.baseline) as source, Image.open(args.body_cells) as sprites:
        if source.mode != "RGBA" or sprites.mode != "RGBA":
            raise ValueError("Both input PNGs must use RGBA.")
        merged = source.copy()
        for key, frame in body.items():
            x, y, width, height = (frame[axis] for axis in ("x", "y", "w", "h"))
            right, bottom = x + width, y + height
            if min(x, y) < 0 or right > min(source.width, sprites.width) or bottom > min(source.height, sprites.height):
                raise ValueError(f"{key} exceeds the existing atlas or the baked sprite sheet.")
            tile = sprites.crop((x, y, right, bottom))
            bounds = tile.getchannel("A").getbbox()
            if not bounds or min(bounds[0], bounds[1], width - bounds[2], height - bounds[3]) < 1:
                raise ValueError(f"{key} is empty or touches the crop edge.")
            merged.paste(tile, (x, y))
        merged.save(args.output, optimize=True)
    encoded = args.output.read_bytes()
    print(f"{merged.width} × {merged.height}, {len(encoded):,} bytes, SHA-256 {hashlib.sha256(encoded).hexdigest()}")


if __name__ == "__main__":
    main()
