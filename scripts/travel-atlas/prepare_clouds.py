"""Bake a periodic nocturnal stratocumulus deck and its light transmission."""

from pathlib import Path

import numpy as np
from PIL import Image

SIDE, LEVELS, COLUMNS = 128, 32, 8
ROOT = Path(__file__).resolve().parents[2]


def noise(rng, x, y, z, cells):
    nx, ny, nz = cells
    grid = rng.random((nz, ny, nx), dtype=np.float32)
    coordinates = [v * n for v, n in zip((x, y, z), cells)]
    indices = [np.floor(v).astype(int) for v in coordinates]
    weights = [v - i for v, i in zip(coordinates, indices)]
    wx, wy, wz = [v * v * (3 - 2 * v) for v in weights]
    ix, iy, iz = indices
    value = 0
    for k, dz in enumerate((1 - wz, wz)):
        for j, dy in enumerate((1 - wy, wy)):
            for i, dx in enumerate((1 - wx, wx)):
                value += (
                    dx * dy * dz * grid[(iz + k) % nz, (iy + j) % ny, (ix + i) % nx]
                )
    return value


def deck():
    rng = np.random.default_rng(173)
    z, y, x = np.indices((LEVELS, SIDE, SIDE), dtype=np.float32)
    x, y, z = (x + 0.5) / SIDE, (y + 0.5) / SIDE, (z + 0.5) / LEVELS
    wx = x + 0.13 * noise(rng, x, y, z, (4, 3, 2))
    wy = y + 0.10 * noise(rng, x, y, z, (3, 4, 2))
    cover = noise(rng, wx, wy, z * 0, (4, 5, 1))
    billow = noise(rng, wx, wy, z, (9, 12, 3))
    wisps = noise(rng, wx, wy, z, (23, 17, 6))
    grain = noise(rng, wx + 0.014 * wisps, wy, z, (48, 38, 12))
    shape = 0.48 * cover + 0.29 * billow + 0.16 * wisps + 0.07 * grain
    top = 0.18 + 0.81 * (cover * 0.64 + billow * 0.36)
    base = 0.11 + 0.16 * (1 - wisps)
    mantle = np.minimum((top - z) * 5.4, (z - base) * 8.0)
    density = np.clip((shape - 0.31) * 3.5 + np.minimum(0, mantle) - 0.16, 0, 1)
    density *= np.clip(z * 12, 0, 1) * np.clip((1 - z) * 12, 0, 1)

    # March towards the moon and the lit ground once, offline. X/Y wrap, Z opens to air.
    moon = np.zeros_like(density)
    for dz in range(1, LEVELS):
        shifted = np.roll(density[dz:], (-dz, 2 * dz), axis=(1, 2))
        moon[:-dz] += shifted
    underside = np.cumsum(density, axis=0)
    channels = np.stack(
        (density, np.exp(-0.29 * moon), np.exp(-0.35 * underside)), axis=-1
    )
    tiles = np.clip(np.rint(channels * 255), 0, 255).astype(np.uint8)
    # A one-texel gutter gives hardware bilinear filtering a periodic neighbour on all sides.
    tiles = np.pad(tiles, ((0, 0), (1, 1), (1, 1), (0, 0)), mode="wrap")
    return np.concatenate(
        [
            np.concatenate(row, axis=1)
            for row in tiles.reshape(LEVELS // COLUMNS, COLUMNS, SIDE + 2, SIDE + 2, 3)
        ],
        axis=0,
    )


if __name__ == "__main__":
    Image.fromarray(deck()).save(
        ROOT / "public/travel-atlas/cloud-deck.webp", lossless=True, method=6
    )
