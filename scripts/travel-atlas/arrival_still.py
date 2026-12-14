"""Static map for a lost WebGL context, using the same camera and OSM rasters."""

import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
MAPS = ROOT / "public/travel-atlas/maps"
INDEX = ROOT / "src/components/travel-atlas/model/cartography.json"


def sample(im, layer, lng, lat):
    z, x, y, span = layer["tile"]
    u = ((np.degrees(lng) + 180) / 360 * 2**z - x) / span
    v = ((1 - np.arcsinh(np.tan(lat)) / np.pi) * 2 ** (z - 1) - y) / span
    h, w = im.shape[:2]
    color = im[
        np.clip((v * h).astype(int), 0, h - 1), np.clip((u * w).astype(int), 0, w - 1)
    ]
    edge = np.clip(np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)) / 0.12, 0, 1)
    return color, (edge**2 * (3 - 2 * edge))[:, :, None]


def bake(city, sheet):
    # Project with the live 50° vertical FOV. Overscan covers wide screens and the
    # portrait anchor offset without scaling any geographic features.
    w, h, viewport = 2048, 960, 768
    lon, focus = np.radians(sheet["pin"])
    pitch, yaw = np.radians([42, 27])
    lens = 1 / np.tan(np.radians(25))
    y, x = np.mgrid[0:h, 0:w]
    right = (x + 0.5 - w * 0.5) * 2 / viewport / lens
    vertical = (h * 0.55 - y - 0.5) * 2 / viewport / lens
    along = np.cos(pitch) + vertical * np.sin(pitch)
    up = -np.sin(pitch) + vertical * np.cos(pitch)
    # Nearest ray/sphere intersection, in the local east/north/up basis.
    radius = 6371
    height = 6.6 * np.sin(pitch)
    offset = -6.6 * np.cos(pitch)
    b = offset * along + (radius + height) * up
    c = offset**2 + height * (2 * radius + height)
    distance = c / (-b + np.sqrt(b**2 - (1 + right**2 + vertical**2) * c))
    n0 = along * distance - 6.6 * np.cos(pitch)
    e0 = right * distance
    east = e0 * np.cos(yaw) + n0 * np.sin(yaw)
    north = n0 * np.cos(yaw) - e0 * np.sin(yaw)
    radial = radius + height + up * distance
    lng = lon + np.arctan2(east, radial * np.cos(focus) - north * np.sin(focus))
    lat = np.arcsin((radial * np.sin(focus) + north * np.cos(focus)) / radius)

    def read(name):
        return np.array(
            Image.open(MAPS / f"{city}{name}.webp").convert("RGB"), dtype=np.float32
        )

    region, _ = sample(read("-region"), sheet["region"], lng, lat)
    base, alpha = sample(read(""), sheet, lng, lat)
    lanes, _ = sample(read("-lanes"), sheet, lng, lat)
    intensity = lanes[:, :, :1] / 255
    level = np.clip((intensity - 0.14) / 0.48, 0, 1)
    warm = np.array([0.52, 0.49, 0.52])
    warm = warm + (np.array([1, 0.64, 0.32]) - warm) * level**2 * (3 - 2 * level)
    macro = (np.array([0.018, 0.033, 0.056]) + np.minimum(region / 255, 0.4) * 0.23) * 255
    color = (base * 1.14 + intensity * 0.86 * warm * 255) * alpha + macro * (1 - alpha)
    Image.fromarray(np.uint8(np.clip(color, 0, 255))).save(
        MAPS / f"{city}-still.webp", quality=81
    )


if __name__ == "__main__":
    for city, sheet in json.loads(INDEX.read_text()).items():
        bake(city, sheet)
