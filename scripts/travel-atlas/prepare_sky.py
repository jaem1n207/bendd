"""Grade two 2K Poly Haven HDRIs into the local upper-hemisphere texture."""

import argparse
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

WIDTH, HEIGHT = 2048, 1024
LUMINANCE = np.array([0.25, 0.58, 0.17])


def hemisphere(path):
    raw = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(path),
            "-frames:v",
            "1",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "gbrpf32le",
            "pipe:1",
        ]
    )
    planes = np.frombuffer(raw, np.float32).reshape(3, HEIGHT, WIDTH)
    return planes[[2, 0, 1], : HEIGHT // 2].transpose(1, 2, 0) @ LUMINANCE


def grade(dusk, night):
    elevation = np.linspace(1, 0, HEIGHT // 2)[:, None]
    longitude = np.arange(WIDTH)[None, :] / WIDTH
    energy = np.clip(np.log2(1 + dusk / np.percentile(dusk, 74)), 0, 3)
    clouds = (
        np.clip(dusk / (np.mean(dusk, axis=1, keepdims=True) + 1e-5), 0.25, 2) ** 0.65
    )
    horizon = np.exp(-elevation * 5)
    distance = np.abs(longitude - 0.6)
    sunset = np.exp(-((np.minimum(distance, 1 - distance) / 0.13) ** 2))
    blue = np.stack(
        [
            10 + 13 * horizon + energy * 13,
            16 + 23 * horizon + energy * 17,
            32 + 35 * horizon + energy * 22,
        ],
        axis=-1,
    )
    sky = blue * clouds[:, :, None] + (sunset * horizon * energy)[:, :, None] * [
        39,
        17,
        6,
    ]
    luminance = np.log1p(night / np.median(night)) * 60
    field = Image.fromarray(np.clip(luminance, 0, 255).astype("uint8"))
    baseline = np.asarray(field.filter(ImageFilter.GaussianBlur(2)))
    stars = np.maximum(0, luminance - baseline - 6) * np.clip(elevation * 2.8, 0, 1)
    sky += np.clip(stars, 0, 98)[:, :, None] * [0.66, 0.79, 0.99]
    return Image.fromarray(np.clip(sky, 0, 255).astype("uint8"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dusk", type=Path)
    parser.add_argument("night", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    grade(hemisphere(args.dusk), hemisphere(args.night)).save(
        args.output, quality=90, method=6
    )
