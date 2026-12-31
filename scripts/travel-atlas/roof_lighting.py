"""Shade OSM rooftops in the central four-by-four zoom-14 tiles of an atlas sheet."""

import math
from itertools import pairwise

import numpy as np
from PIL import Image, ImageDraw


def shade_roofs(base, tiles, sheet, lat):
    zoom, x0, y0, span = sheet
    # Supersample the small footprints before adding them to the existing light plate.
    scale = 2
    tile_px = base.width * scale / (span * 2)
    metre = tile_px * 2 ** (zoom + 1) / (40075017 * math.cos(math.radians(lat)))
    tiles = list(tiles)
    west = min(t[0] for t in tiles)
    north = min(t[1] for t in tiles)
    relief = Image.new("RGB", (round(tile_px * 4), round(tile_px * 4)), (128, 128, 128))
    brush = ImageDraw.Draw(relief)
    for x, y, layer in tiles:
        features = layer.get("building", {}).get("features", [])
        for feature in features:
            geometry = feature["geometry"]
            if geometry["type"] not in ("Polygon", "MultiPolygon"):
                continue
            props = feature["properties"]
            height = max(0, props.get("render_height", 0))
            dz = min(12, metre * height * 0.32)
            polygons = (
                geometry["coordinates"]
                if geometry["type"] == "MultiPolygon"
                else [geometry["coordinates"]]
            )
            for rings in polygons:
                for i, ring in enumerate(rings):
                    footprint = [
                        (
                            (x - west + a / 4096) * tile_px,
                            (y - north + b / 4096) * tile_px,
                        )
                        for a, b in ring
                    ]
                    roof = [(a - dz * 0.28, b - dz) for a, b in footprint]
                    if i:
                        brush.polygon(roof, fill=(111, 114, 122))
                        continue
                    seed = int(footprint[0][0] * 17 + footprint[0][1] * 29) % 61
                    tone = 122 + seed // 3
                    brush.polygon(footprint, fill=(101, 105, 113))
                    if dz > 0.45:
                        for (a, b), (c, d) in pairwise(footprint):
                            if c < a:
                                brush.polygon(
                                    [
                                        (a, b),
                                        (c, d),
                                        (c - dz * 0.28, d - dz),
                                        (a - dz * 0.28, b - dz),
                                    ],
                                    fill=(117 + seed // 3, 111 + seed // 5, 112),
                                )
                    brush.polygon(roof, fill=(tone, tone + 1, tone + 6))
                    for j, ((a, b), (c, d)) in enumerate(pairwise(roof)):
                        if a - c < 1.7 or seed % 5 == 0:
                            continue
                        brush.line(
                            [(a, b), (c, d)],
                            fill=(153 + seed // 2, 143 + seed // 4, 137 + seed // 6),
                            width=1,
                        )
                        if dz > 1 and seed % 3 != 0:
                            gap = 3 + seed % 4
                            for k in range(
                                (j + seed) % gap, int(math.hypot(c - a, d - b)), gap
                            ):
                                u = k / max(1, math.hypot(c - a, d - b))
                                brush.point(
                                    (
                                        a + (c - a) * u + 0.5,
                                        b + (d - b) * u + dz * 0.65,
                                    ),
                                    fill=(214, 180, 152),
                                )
    patch = relief.resize(
        (relief.width // scale, relief.height // scale), Image.Resampling.LANCZOS
    )
    # Feather the boundary with the surrounding lower-zoom map. Routes stay on their original plate.
    light = np.asarray(patch).astype(np.float32) - 128
    h, w = light.shape[:2]
    edge = np.minimum(
        np.minimum(np.arange(w), np.arange(w)[::-1])[None, :],
        np.minimum(np.arange(h), np.arange(h)[::-1])[:, None],
    )
    light *= np.clip(edge / 72, 0, 1)[:, :, None]
    x = round((west - 2 * x0) * tile_px / scale)
    y = round((north - 2 * y0) * tile_px / scale)
    frame = np.asarray(base).astype(np.float32)
    frame[y : y + h, x : x + w] += light
    return Image.fromarray(np.clip(frame, 0, 255).astype(np.uint8))
