"""Bake one OpenFreeMap extract. See public/travel-atlas/maps/SOURCES.md."""

import argparse
import gzip
import heapq
import json
import math
import random
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from itertools import pairwise
from pathlib import Path
from urllib.request import Request, urlopen

import mapbox_vector_tile
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from roof_lighting import shade_roofs
from shapely import box, get_parts
from shapely.geometry import LineString

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/travel-atlas/maps"
INDEX = ROOT / "src/components/travel-atlas/model/cartography.json"
TILES = "https://tiles.openfreemap.org/planet/20261122_124456_pt"
AGENT = "BenddTravelAtlas/1.0 (https://bendd.me)"
ZOOM, SPAN, SIZE = 13, 4, 2048
EXTENT, TILE = 4096, SIZE // SPAN
HUBS = {
    "barcelona": (2.1685, 41.38995),
    "london": (-0.1278, 51.5081),
    "singapore": (103.8520, 1.2922),
    "tokyo": (139.7671, 35.6812),
    "osaka": (135.5014, 34.6687),
    "opening": (-0.052, 39.986),
}
RANK = {
    "motorway": 5,
    "trunk": 5,
    "primary": 4,
    "secondary": 3,
    "tertiary": 2,
    "minor": 1,
    "service": 0,
    "busway": 1,
}
WEIGHT = [34, 62, 96, 135, 183, 224]
DASH_LAMP_INTERVALS = 4


def tile_coords(lon, lat, zoom=ZOOM):
    n = 2**zoom
    return (lon + 180) / 360 * n, (
        1 - math.asinh(math.tan(math.radians(lat))) / math.pi
    ) * n / 2


def geographic(x, y, zoom=ZOOM):
    n = 2**zoom
    return [
        round(x / n * 360 - 180, 7),
        round(math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n)))), 7),
    ]


def read_tile(args, cache, zoom=ZOOM):
    x, y = args
    dest = cache / f"{x}-{y}.pbf"
    if not dest.exists():
        url = f"{TILES}/{zoom}/{x}/{y}.pbf"
        with urlopen(
            Request(url, headers={"User-Agent": AGENT}), timeout=45
        ) as response:
            dest.write_bytes(response.read())
    data = dest.read_bytes()
    if data[:2] == b"\x1f\x8b":
        data = gzip.decompress(data)
    return x, y, mapbox_vector_tile.decode(data, default_options={"y_coord_down": True})


def parts(feature, kind):
    geometry = feature["geometry"]
    if geometry["type"] == kind:
        return [geometry["coordinates"]]
    if geometry["type"] == f"Multi{kind}":
        return geometry["coordinates"]
    return []


def landscape(tiles, x0, y0):
    terrain = Image.new("RGB", (SIZE, SIZE), (22, 29, 43))
    roads = []
    for x, y, layers in tiles:
        patch = Image.new("RGB", (TILE, TILE), (22, 29, 43))
        ink = ImageDraw.Draw(patch)
        offset = ((x - x0) * EXTENT, (y - y0) * EXTENT)
        for layer, color in [
            ("landuse", (28, 33, 46)),
            ("landcover", (19, 31, 36)),
            ("park", (16, 30, 32)),
            ("building", (44, 47, 59)),
            ("water", (8, 25, 46)),
        ]:
            for feature in layers.get(layer, {}).get("features", []):
                for polygon in parts(feature, "Polygon"):
                    for i, ring in enumerate(polygon):
                        points = [
                            (a * TILE / EXTENT, b * TILE / EXTENT) for a, b in ring
                        ]
                        paint = color if i == 0 else (24, 31, 42)
                        if layer == "building" and i == 0:
                            variation = (ring[0][0] * 29 + ring[0][1] * 13) % 16
                            paint = (31 + variation, 34 + variation, 44 + variation)
                            ink.polygon(
                                [(a + 1.3, b + 1.7) for a, b in points],
                                fill=(11, 16, 25),
                            )
                        ink.polygon(points, fill=paint)
        for feature in layers.get("waterway", {}).get("features", []):
            for line in parts(feature, "LineString"):
                ink.line(
                    [(a * TILE / EXTENT, b * TILE / EXTENT) for a, b in line],
                    fill=(9, 24, 43),
                    width=1,
                )
        terrain.paste(patch, ((x - x0) * TILE, (y - y0) * TILE))
        for f in layers.get("transportation", {}).get("features", []):
            props = f["properties"]
            rank = RANK.get(props.get("class"))
            if rank is None:
                continue
            for line in parts(f, "LineString"):
                # Keep one copy at seams. Preserve shared MVT vertices; a bridge crossing
                # another road in screen space is not automatically a graph junction.
                shape = LineString(line)
                if not box(0, 0, EXTENT, EXTENT).covers(shape):
                    shape = shape.intersection(box(0, 0, EXTENT, EXTENT))
                for segment in get_parts(shape):
                    if segment.geom_type != "LineString" or segment.is_empty:
                        continue
                    coords = [
                        (round(a) + offset[0], round(b) + offset[1])
                        for a, b in segment.coords
                    ]
                    roads.append((rank, coords))
    return terrain, roads


def road_distances(roads, target):
    graph = defaultdict(dict)
    for _, points in roads:
        for a, b in pairwise(points):
            if a != b:
                length = math.dist(a, b)
                graph[a][b] = length
                graph[b][a] = length
    hub = min(
        (p for p in graph if len(graph[p]) >= 3), key=lambda p: math.dist(p, target)
    )
    return hub, network_distances(graph, {hub: 0.0}), graph


def network_distances(graph, entries):
    dist = dict(entries)
    queue = [(cost, node) for node, cost in entries.items()]
    heapq.heapify(queue)
    while queue:
        cost, a = heapq.heappop(queue)
        if cost != dist[a]:
            continue
        for b, length in graph[a].items():
            next_cost = cost + length
            if next_cost < dist.get(b, math.inf):
                dist[b] = next_cost
                heapq.heappush(queue, (next_cost, b))
    return dist


def approach_paths(city, hub, distances, graph, x0, y0):
    # Select lights around the hub, then walk each shortest path backwards.
    # Shared prefixes occur once, so branches ignite together at their junction.
    links = set()
    for angle in range(0, 360, 20):
        radians = math.radians(angle)
        target = (hub[0] + 3000 * math.cos(radians), hub[1] + 3000 * math.sin(radians))
        node = min(distances, key=lambda p: math.dist(p, target))
        while node != hub:
            parent = min(
                graph[node], key=lambda n: distances.get(n, math.inf) + graph[node][n]
            )
            if (parent, node) in links:
                break
            links.add((parent, node))
            node = parent
    nodes = sorted({p for edge in links for p in edge})
    ids = {p: i for i, p in enumerate(nodes)}
    limit = max(distances[p] for p in nodes)
    points = [
        geographic(x0 + p[0] / EXTENT, y0 + p[1] / EXTENT)
        + [round(distances[p] / limit, 5)]
        for p in nodes
    ]
    data = {"points": points, "edges": sorted([ids[a], ids[b]] for a, b in links)}
    (OUT / f"{city}-wave.json").write_text(
        json.dumps(data, separators=(",", ":")) + "\n"
    )


def night_map(terrain, roads, distances):
    rng = random.Random(1711)
    scale = TILE / EXTENT
    lights = Image.new("RGB", (SIZE, SIZE))
    controls = Image.new("RGB", (SIZE, SIZE))
    lamp, lanes = ImageDraw.Draw(lights), ImageDraw.Draw(controls)
    for rank, points in sorted(roads, key=lambda r: r[0]):
        phase = rng.uniform(0, 1)
        tint = rng.choice(
            [(255, 179, 109), (255, 211, 160), (188, 201, 236), (239, 153, 91)]
        )
        if rank >= 3:
            tint = (255, 192, 124)
        spacing = rng.uniform(4.5, 9.0)
        dash_phase = phase
        dash_spacing = DASH_LAMP_INTERVALS * spacing
        weight = WEIGHT[rank]
        for a, b in pairwise(points):
            length = math.dist(a, b) * scale
            if length < 0.1:
                continue
            steps = max(1, math.ceil(length))
            start_distance, end_distance = (
                distances.get(a, math.inf),
                distances.get(b, math.inf),
            )
            for step in range(steps):
                u, v = step / steps, (step + 1) / steps
                coord = tuple((a[i] + (b[i] - a[i]) * u) * scale for i in (0, 1))
                end = tuple((a[i] + (b[i] - a[i]) * v) * scale for i in (0, 1))
                # Greater than 250 is reserved for streets outside the connected wave.
                d = min(
                    start_distance + length * u / scale,
                    end_distance + length * (1 - u) / scale,
                )
                travel = min(249, round(d / 34)) if math.isfinite(d) else 255
                along = (phase + length * u / spacing) % 1
                duty = round(255 * abs(2 * along - 1))
                dash = (dash_phase + length * u / dash_spacing) % 1
                lanes.line(
                    [coord, end],
                    fill=(weight, travel, round(weight * abs(2 * dash - 1))),
                    width=2 if rank >= 4 else 1,
                )
                if duty < 68:
                    power = rng.uniform(0.35, 1.0) * (0.67 + rank * 0.065)
                    lamp.point(coord, fill=tuple(round(c * power) for c in tint))
            phase = (phase + length / spacing) % 1
            dash_phase = (dash_phase + length / dash_spacing) % 1
    # Multi-scale spill is baked once. The red, green and blue control channels
    # encode lane intensity, network travel time and intensity-weighted dash phase.
    grain = np.random.default_rng(22)
    base = np.asarray(terrain).astype(np.float32)
    texture = grain.normal(0, 2.4, (SIZE, SIZE, 1)).astype(np.float32)
    for radius, strength in [(0, 0.94), (1.4, 1.6), (5, 1.25), (17, 0.8)]:
        source = lights.filter(ImageFilter.GaussianBlur(radius)) if radius else lights
        base += np.asarray(source).astype(np.float32) * strength
    return Image.fromarray(np.clip(base + texture, 0, 255).astype("uint8")), controls


def sample_lights(world, xs, ys):
    """Sample fractional source pixel centres without decoding the full globe to floats."""
    x = np.clip(xs, 0, world.width - 1)
    y = np.clip(ys, 0, world.height - 1)
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    left, top = ix.min(), iy.min()
    right, bottom = min(ix.max() + 2, world.width), min(iy.max() + 2, world.height)
    crop = np.asarray(world.crop((left, top, right, bottom)).convert("RGB"))
    u = (x - ix).astype("float32")[None, :, None]
    v = (y - iy).astype("float32")[:, None, None]
    a, b = ix - left, iy[:, None] - top
    c, d = np.minimum(a + 1, crop.shape[1] - 1), np.minimum(b + 1, crop.shape[0] - 1)
    upper = crop[b, a] * (1 - u) + crop[b, c] * u
    lower = crop[d, a] * (1 - u) + crop[d, c] * u
    return (upper * (1 - v) + lower * v) / 255


def region_sheet(city, cache, *, coast=False):
    # The opening sheet spans the entire coastal flight. City sheets resolve
    # the neighbourhood beyond the detailed streets at the top of the landing shot.
    zoom = 8 if coast else 11
    center = (1.35, 40.85) if coast else HUBS[city]
    tx, ty = tile_coords(*center, zoom)
    x0, y0 = round(tx - SPAN / 2), round(ty - SPAN / 2)
    region_cache = cache / f"region-{zoom}"
    region_cache.mkdir(exist_ok=True)
    pairs = [(x, y) for y in range(y0, y0 + SPAN) for x in range(x0, x0 + SPAN)]
    with ThreadPoolExecutor(max_workers=3) as pool:
        terrain, roads = landscape(
            pool.map(lambda p: read_tile(p, region_cache, zoom), pairs), x0, y0
        )
    lights = Image.new("RGB", (SIZE, SIZE))
    brush = ImageDraw.Draw(lights)
    rng = random.Random(31)
    for rank, points in sorted(roads, key=lambda r: r[0]):
        strength = (0.22 + 0.13 * rank) * rng.uniform(0.45, 1.05)
        color = tuple(round(c * strength) for c in (212, 155, 108))
        brush.line(
            [(x * TILE / EXTENT, y * TILE / EXTENT) for x, y in points],
            fill=color,
            width=1,
        )
    base = np.asarray(terrain).astype(np.float32) * 0.9
    for r, alpha in [(0, 0.65), (1, 1.35), (5, 0.9)]:
        base += (
            np.asarray(lights.filter(ImageFilter.GaussianBlur(r))).astype(np.float32)
            * alpha
        )
    if coast:
        # Retain observed settlement density between the roads and across the shoreline.
        world = Image.open(OUT / "earth.webp").convert("RGB")
        left, _ = geographic(x0, y0, zoom)
        right, _ = geographic(x0 + SPAN, y0 + SPAN, zoom)
        nx = np.linspace(left, right, SIZE, endpoint=False)
        ny = np.linspace(y0, y0 + SPAN, SIZE, endpoint=False)
        lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * ny / (2**zoom)))))
        gx = (nx + 180) / 360 * world.width - 0.5
        gy = np.clip((90 - lat) / 180 * world.height - 0.5, 0, world.height - 2)
        light = sample_lights(world, gx, gy) * 255
        base += np.maximum(0, light - np.array([18.0, 23.0, 29.0])) * np.array(
            [0.76, 0.57, 0.38]
        )
    im = Image.fromarray(np.clip(base, 0, 255).astype("uint8"))
    layer = "coast" if coast else "region"
    im.save(OUT / f"{city}-{layer}.webp", quality=87)
    return {
        "nw": geographic(x0, y0, zoom),
        "se": geographic(x0 + SPAN, y0 + SPAN, zoom),
        "tile": [zoom, x0, y0, SPAN],
    }


def prepare(city, cache):
    tx, ty = tile_coords(*HUBS[city])
    x0, y0 = round(tx - SPAN / 2), round(ty - SPAN / 2)
    pairs = [(x, y) for y in range(y0, y0 + SPAN) for x in range(x0, x0 + SPAN)]
    with ThreadPoolExecutor(max_workers=3) as pool:
        terrain, roads = landscape(
            pool.map(lambda p: read_tile(p, cache), pairs), x0, y0
        )
    hub, dist, graph = road_distances(roads, ((tx - x0) * EXTENT, (ty - y0) * EXTENT))
    if city in ("barcelona", "opening"):
        approach_paths(city, hub, dist, graph, x0, y0)
    junctions = sum(len(n) >= 3 for n in graph.values())
    base, controls = night_map(terrain, roads, dist)
    lon, lat = geographic(x0 + hub[0] / EXTENT, y0 + hub[1] / EXTENT)
    roof_zoom = ZOOM + 1
    rx, ry = tile_coords(lon, lat, roof_zoom)
    roof_tiles = [
        (round(rx) - 2 + i, round(ry) - 2 + j) for j in range(4) for i in range(4)
    ]
    roofs = cache / "buildings"
    roofs.mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        base = shade_roofs(
            base,
            pool.map(lambda p: read_tile(p, roofs, roof_zoom), roof_tiles),
            [ZOOM, x0, y0, SPAN],
            lat,
        )
    if city == "opening":
        base.resize((1024, 1024), Image.Resampling.LANCZOS).save(
            OUT / "opening.webp", quality=88, method=5
        )
        sheet = {
            "pin": geographic(x0 + hub[0] / EXTENT, y0 + hub[1] / EXTENT),
            "nw": geographic(x0, y0),
            "se": geographic(x0 + SPAN, y0 + SPAN),
            "tile": [ZOOM, x0, y0, SPAN],
            "region": region_sheet(city, cache),
            "coast": region_sheet(city, cache, coast=True),
        }
        (INDEX.parent / "opening.json").write_text(json.dumps(sheet, indent=2) + "\n")
        return
    base.save(OUT / f"{city}.webp", quality=91, method=5)
    controls.save(OUT / f"{city}-lanes.webp", lossless=True, method=5)
    index = json.loads(INDEX.read_text()) if INDEX.exists() else {}
    index[city] = {
        "pin": geographic(x0 + hub[0] / EXTENT, y0 + hub[1] / EXTENT),
        "nw": geographic(x0, y0),
        "se": geographic(x0 + SPAN, y0 + SPAN),
        "tile": [ZOOM, x0, y0, SPAN],
        "streets": len(roads),
        "junctions": junctions,
        "region": region_sheet(city, cache),
    }
    INDEX.write_text(json.dumps(index, indent=2) + "\n")
    print(city, index[city], flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("cities", nargs="+", choices=HUBS)
    parser.add_argument("--cache", type=Path, required=True)
    args = parser.parse_args()
    args.cache.mkdir(exist_ok=True, parents=True)
    for city in args.cities:
        prepare(city, args.cache)
