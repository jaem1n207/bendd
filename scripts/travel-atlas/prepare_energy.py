"""Bake the opt-in Castelló current at city, district and coast scales."""

import argparse
import json
import math
from itertools import pairwise
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

from prepare_map import (
    EXTENT, INDEX, OUT, SIZE, landscape, network_distances,
    read_tile, road_distances, tile_coords,
)


def activation_distances(roads, source):
    hub, distances, graph = road_distances(roads, source)
    remaining = set(graph).difference(distances)
    entries = {}
    # Each disconnected component is seeded where the surface front first touches it.
    while remaining:
        first = remaining.pop()
        nearest = first
        stack = [first]
        while stack:
            node = stack.pop()
            if (math.dist(node, source), node) < (math.dist(nearest, source), nearest):
                nearest = node
            for neighbor in graph[node]:
                if neighbor in remaining:
                    remaining.remove(neighbor)
                    stack.append(neighbor)
        entries[nearest] = math.dist(source, nearest)
    # The coarse tile's closest real junction can be displaced from the city hub.
    gap = math.dist(source, hub)
    arrivals = {node: gap + cost for node, cost in distances.items()}
    arrivals.update(network_distances(graph, entries))
    return arrivals, graph


def circuit(sheet, pin, cache, distance_km, output_size):
    zoom, x0, y0, span = sheet["tile"]
    tiles = ((x, y) for y in range(y0, y0 + span) for x in range(x0, x0 + span))
    _, roads = landscape((read_tile(tile, cache, zoom) for tile in tiles), x0, y0)
    x, y = tile_coords(*pin, zoom)
    distances, graph = activation_distances(roads, ((x - x0) * EXTENT, (y - y0) * EXTENT))
    km_per_unit = math.tau * 6371 * math.cos(math.radians(pin[1])) / (2**zoom * EXTENT)
    scale = SIZE / (span * EXTENT)
    field = Image.new("RGB", (SIZE, SIZE))
    ink = ImageDraw.Draw(field)
    widths = {
        13: (1, 2, 2, 3, 4, 5),
        11: (1, 1, 2, 2, 3, 3),
        8: (1, 1, 1, 1, 2, 2),
    }[zoom]
    for rank, points in sorted(roads, key=lambda road: road[0]):
        strength = (62, 97, 133, 162, 205, 244)[rank]
        for a, b in pairwise(points):
            if a not in distances or b not in distances:
                continue
            length = math.dist(a, b)
            steps = max(1, math.ceil(length * scale / 4))
            start = (a[0] * scale, a[1] * scale)
            for i in range(1, steps + 1):
                t = i / steps
                mid = (i - 0.5) / steps
                distance = min(distances[a] + mid * length, distances[b] + (1 - mid) * length)
                encoded = round(strength * min(1, distance * km_per_unit / distance_km))
                end = tuple((v + (w - v) * t) * scale for v, w in zip(a, b))
                ink.line((start, end), fill=(strength, encoded, 0), width=widths[rank])
                start = end
    # Weight distance by road coverage so mipmaps preserve the time along each street.
    red, green, _ = field.split()
    spill = red.filter(ImageFilter.GaussianBlur(4))
    # Reserve the upper blue values for isolated, connected junctions. Sorting by
    # degree gives each neighbourhood a real interchange to carry the light onward.
    dots = ImageDraw.Draw(spill)
    spacing = {13: 38, 11: 30, 8: 19}[zoom]
    occupied = set()
    for node, neighbours in sorted(graph.items(), key=lambda pair: (-len(pair[1]), pair[0])):
        if len(neighbours) < 3:
            break
        px, py = (round(v * scale) for v in node)
        cell = px // spacing, py // spacing
        if cell in occupied:
            continue
        occupied.add(cell)
        radius = 3 if len(neighbours) == 3 else 4
        for r, power in ((radius + 2, 58), (radius, 127), (max(1, radius - 2), 245)):
            dots.ellipse((px-r, py-r, px+r, py+r), fill=power)
    return Image.merge("RGB", (red, green, spill)).resize(output_size, Image.Resampling.LANCZOS)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--city-cache", type=Path, required=True)
    parser.add_argument("--district-cache", type=Path, required=True)
    parser.add_argument("--coast-cache", type=Path, required=True)
    args = parser.parse_args()
    for cache in (args.city_cache, args.district_cache, args.coast_cache):
        cache.mkdir(exist_ok=True, parents=True)
    data = json.loads((INDEX.parent / "opening.json").read_text())
    junction = json.loads((INDEX.parent / "energy-source.json").read_text())
    pin = junction["lon"], junction["lat"]
    atlas = Image.new("RGB", (2048, 2048))
    atlas.paste(circuit(data, pin, args.city_cache, 18, (1024, 1024)), (0, 0))
    district = circuit(data["region"], pin, args.district_cache, 80, (1024, 1024))
    coast = circuit(data["coast"], pin, args.coast_cache, 560, (2048, 1024))
    atlas.paste(district, (1024, 0))
    atlas.paste(coast, (0, 1024))
    atlas.save(OUT / "opening-current.webp", lossless=True, method=6)
