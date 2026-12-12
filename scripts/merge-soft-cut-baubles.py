"""Merge the registered PNG cells from /scripts/soft-cut-baubles-bake.html into a campaign atlas."""

import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image


ATLAS = Path(__file__).resolve().parents[1] / "public/assets/bauble-bandit/baked"
COLORS = ("red", "orange", "yellow", "green", "blue", "purple", "cyan", "pink", "gray")
BOOSTERS = ("bomb", "crossburst", "color-sweep")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cells", type=Path, help="PNG downloaded from the local bake page")
    parser.add_argument("--atlas", choices=("board", "boosters"), default="board")
    parser.add_argument("--include-shadow", action="store_true", help="Merge the board contact shadow with the bodies")
    parser.add_argument("--preserve-alpha", action="store_true", help="Retain the original silhouettes for a lighting-only bake")
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    manifest = json.loads((ATLAS / "manifest.json").read_text())
    asset = ATLAS / f"{args.atlas}.png"
    output = args.output or asset
    if args.atlas == "boosters":
        if args.include_shadow:
            parser.error("--include-shadow applies to the board atlas")
        frames = manifest["boosterFrames"]
        keys = [f"booster-{kind}-{color}-2" for kind in BOOSTERS for color in COLORS]
    else:
        frames = manifest["frames"]
        keys = [f"body-{color}-{tilt}" for color in COLORS for tilt in range(5)]
        if args.include_shadow:
            keys.append("shadow")
    missing = [key for key in keys if key not in frames]
    if missing:
        raise ValueError(f"Missing registered cells: {', '.join(missing)}")
    cells = {key: frames[key] for key in keys}
    with Image.open(args.baseline or asset) as source, Image.open(args.cells) as sprites:
        if source.mode != "RGBA" or sprites.mode != "RGBA":
            raise ValueError("Both input PNGs must use RGBA.")
        merged = source.copy()
        for key, frame in cells.items():
            x, y, width, height = (frame[axis] for axis in ("x", "y", "w", "h"))
            right, bottom = x + width, y + height
            if min(x, y) < 0 or right > min(source.width, sprites.width) or bottom > min(source.height, sprites.height):
                raise ValueError(f"{key} exceeds the existing atlas or the baked sprite sheet.")
            tile = sprites.crop((x, y, right, bottom))
            bounds = tile.getchannel("A").getbbox()
            if not bounds or min(bounds[0], bounds[1], width - bounds[2], height - bounds[3]) < 1:
                raise ValueError(f"{key} is empty or touches the crop edge.")
            if args.preserve_alpha and key != "shadow":
                alpha = source.crop((x, y, right, bottom)).getchannel("A")
                if alpha.getbbox() != bounds:
                    raise ValueError(f"{key} changed silhouette bounds.")
                tile.putalpha(alpha)
            merged.paste(tile, (x, y))
        merged.save(output, optimize=True)
    encoded = output.read_bytes()
    print(f"{merged.width} × {merged.height}, {len(encoded):,} bytes, SHA-256 {hashlib.sha256(encoded).hexdigest()}")


if __name__ == "__main__":
    main()
