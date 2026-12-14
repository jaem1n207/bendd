import unittest
from pathlib import Path

import numpy as np
from PIL import Image


ASSETS = Path(__file__).resolve().parents[2] / "public/travel-atlas"


class CloudTest(unittest.TestCase):
    def test_cruise_integrates_light_only_where_there_is_cloud(self):
        with Image.open(ASSETS / "cloud-shell.webp") as image:
            self.assertEqual(image.size, (512, 512))
            opacity, moon, sky = np.asarray(image).astype(int).transpose(2, 0, 1)
        self.assertTrue(np.all(moon <= opacity))
        self.assertTrue(np.all(sky <= opacity))
        self.assertLess(np.percentile(opacity, 15), 15)
        self.assertGreater(np.percentile(opacity, 85), 160)
        # A wrapping edge should have the same contrast as adjacent texels.
        for field in (opacity, opacity.T):
            self.assertLess(np.abs(field[-1] - field[0]).mean(),
                            3 * np.abs(np.diff(field, axis=0)).mean())

    def test_volume_filter_does_not_sample_neighbouring_layers(self):
        with Image.open(ASSETS / "cloud-deck.webp") as image:
            tiles = np.asarray(image).reshape(4, 130, 8, 130, 3)
        self.assertTrue(np.all(tiles[..., 1:] <= tiles[..., :1]))
        for axis in (1, 3):
            np.testing.assert_array_equal(tiles.take([0, -1], axis), tiles.take([-2, 1], axis))
        self.assertEqual(tiles[0, :, 0, :, 0].max(), 0)
        self.assertEqual(tiles[-1, :, -1, :, 0].max(), 0)


if __name__ == "__main__":
    unittest.main()
