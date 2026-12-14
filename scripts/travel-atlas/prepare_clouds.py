"""Pack the native renderer's planet layer and near-field volume for Travel Atlas."""

import argparse
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

SHELL, SIDE, LEVELS, COLUMNS = 512, 128, 32, 8
OUTPUT = Path(__file__).resolve().parents[2] / "public/travel-atlas"


def render(renderer):
    data = subprocess.run([renderer], stdout=subprocess.PIPE, check=True).stdout
    light = np.frombuffer(data, dtype=np.float32).reshape(-1, 3)
    if not np.isfinite(light).all():
        raise ValueError("Non-finite cloud sample")
    # Six bits survive trilinear filtering without storing noise in empty cells.
    codes = np.rint(np.clip(light, 0, 1) * 63)
    rgb = np.rint(codes * (255 / 63)).astype(np.uint8)
    shell = rgb[: SHELL**2].reshape(SHELL, SHELL, 3)
    tiles = rgb[SHELL**2 :].reshape(LEVELS, SIDE, SIDE, 3)
    # One periodic neighbour at each edge for hardware bilinear filtering.
    tiles = np.pad(tiles, ((0, 0), (1, 1), (1, 1), (0, 0)), mode="wrap")
    pitch = SIDE + 2
    rows = LEVELS // COLUMNS
    deck = tiles.reshape(rows, COLUMNS, pitch, pitch, 3).transpose(0, 2, 1, 3, 4)
    return shell, deck.reshape(rows * pitch, COLUMNS * pitch, 3)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cuda", action="store_true")
    args = parser.parse_args()
    source = Path(__file__).parent / "renderer/clouds.cu"
    compiler = ["nvcc"] if args.cuda else ["c++", "-x", "c++"]
    with TemporaryDirectory() as tmp:
        renderer = Path(tmp) / "clouds"
        subprocess.run([*compiler, "-O3", "-std=c++17", source, "-o", renderer], check=True)
        shell, deck = render(renderer)
        for name, field in (("shell", shell), ("deck", deck)):
            Image.fromarray(field).save(
                OUTPUT / f"cloud-{name}.webp", lossless=True, method=6
            )
