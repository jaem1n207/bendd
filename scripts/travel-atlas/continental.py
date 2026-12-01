"""Bake medium-altitude coasts and VIIRS lights from the 2016 3 km NASA JPEG."""

import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from prepare_map import (
    EXTENT,
    OUT,
    ROOT,
    SIZE,
    SPAN,
    TILE,
    geographic,
    parts,
    read_tile,
    tile_coords,
)

REGIONS = {"europe": (4, 47.4, 5), "japan": (137.1, 36.2, 6), "malaya": (103.8, 1.8, 6)}


def prepare(region, world, cache):
    lon, lat, zoom = REGIONS[region]
    cx, cy = tile_coords(lon, lat, zoom)
    x0, y0 = round(cx - SPAN / 2), round(cy - SPAN / 2)
    cache = cache / f"continental-{zoom}"
    cache.mkdir(exist_ok=True, parents=True)
    water = Image.new("L", (SIZE, SIZE))
    pairs = [(x, y) for y in range(y0, y0 + SPAN) for x in range(x0, x0 + SPAN)]
    with ThreadPoolExecutor(max_workers=3) as pool:
        for x, y, layers in pool.map(lambda p: read_tile(p, cache, zoom), pairs):
            patch = Image.new("L", (TILE, TILE))
            pen = ImageDraw.Draw(patch)
            for feature in layers.get("water", {}).get("features", []):
                for poly in parts(feature, "Polygon"):
                    for i, ring in enumerate(poly):
                        pen.polygon(
                            [(a * TILE / EXTENT, b * TILE / EXTENT) for a, b in ring],
                            fill=255 if i == 0 else 0,
                        )
            water.paste(patch, ((x - x0) * TILE, (y - y0) * TILE))
    # Each row of the equirectangular source is remapped into the tile's Mercator UV.
    xs = np.linspace(x0, x0 + SPAN, SIZE, endpoint=False)
    ys = np.linspace(y0, y0 + SPAN, SIZE, endpoint=False)
    latitudes = np.arctan(np.sinh(np.pi * (1 - 2 * ys / 2**zoom)))
    rows = np.clip(
        ((0.5 - latitudes / np.pi) * world.height).astype(int), 0, world.height - 1
    )
    cols = np.clip((xs / 2**zoom * world.width).astype(int), 0, world.width - 1)
    crop = world.crop(
        (int(cols.min()), int(rows.min()), int(cols.max()) + 1, int(rows.max()) + 1)
    )
    sat = (
        np.asarray(crop)[
            rows[:, None] - rows.min(), cols[None, :] - cols.min(), :3
        ].astype("float32")
        / 255
    )
    sea = np.asarray(water).astype("float32")[:, :, None] / 255
    soft = (
        np.asarray(water.filter(ImageFilter.GaussianBlur(3))).astype("float32")[
            :, :, None
        ]
        / 255
    )
    lum = sat @ [0.30, 0.52, 0.18]
    light = np.clip((lum - 0.16) / 0.66, 0, 1) ** 1.24
    land = np.array([24, 36, 46]) + lum[:, :, None] * np.array([32, 38, 38])
    ocean = np.array([8, 23, 41]) + lum[:, :, None] * np.array([15, 19, 26])
    coast = np.maximum(0, soft - sea) * np.array([30, 40, 44])
    ground = (
        land * (1 - sea)
        + ocean * sea
        + coast
        + light[:, :, None] * np.array([238, 169, 99]) * (1 - sea * 0.8)
    )
    Image.fromarray(np.uint8(np.clip(ground, 0, 255))).save(
        OUT / f"{region}-coasts.webp", quality=91
    )
    return {
        "nw": geographic(x0, y0, zoom),
        "se": geographic(x0 + SPAN, y0 + SPAN, zoom),
        "tile": [zoom, x0, y0, SPAN],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("world", type=Path)
    parser.add_argument("--cache", type=Path, required=True)
    args = parser.parse_args()
    Image.MAX_IMAGE_PIXELS = 100000000
    with Image.open(args.world) as world:
        sheets = {region: prepare(region, world, args.cache) for region in REGIONS}
    (ROOT / "src/components/travel-atlas/model/regions.json").write_text(
        json.dumps(sheets, indent=2) + "\n"
    )
