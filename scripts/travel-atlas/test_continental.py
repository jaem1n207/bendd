import unittest

import numpy as np
from PIL import Image

from continental import sample_lights


class LightSamplingTest(unittest.TestCase):
    def test_half_pixel_preserves_the_light_gradient(self):
        luminance = np.array([[0, 80], [160, 240]], dtype=np.uint8)
        image = Image.fromarray(np.broadcast_to(luminance[:, :, None], (2, 2, 3)))
        sampled = sample_lights(image, np.array([0, 0.5, 1]), np.array([0.5]))
        np.testing.assert_allclose(sampled[0, :, 0] * 255, [80, 120, 160], atol=0.01)


if __name__ == "__main__":
    unittest.main()
