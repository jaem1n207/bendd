// Freestanding C++17. Project both lids onto a circular pupil. The atlas
// supplies the focus axis and the same opening phase as the aircraft lights.
#define EXPORT(name) extern "C" __attribute__((export_name(#name)))

namespace {
using Pixel = unsigned;
constexpr int width = 384, height = 256;
constexpr Pixel dark = 0xff070403u;
Pixel mask[height][width];

float clamp(float x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

float ease(float x) {
  x = clamp(x);
  return x * x * (3.f - 2.f * x);
}

// Integrate the disk once. Subtracting the two chord integrals also works
// when the eyelids overlap in projection during the first narrow slit.
constexpr int steps = 256;
float chord[steps + 1];
void preparePupil() {
  if (chord[steps] > 0) {
    return;
  }
  for (int i = 0; i < steps; ++i) {
    float y = (2.f * i + 1.f) / steps - 1.f;
    chord[i + 1] = chord[i] + __builtin_sqrtf(1.f - y * y);
  }
  float area = chord[steps];
  for (int i = 1; i <= steps; ++i) {
    chord[i] /= area;
  }
}

float pupil(float distance) {
  if (distance <= -1.f) {
    return 0.f;
  }
  if (distance >= 1.f) {
    return 1.f;
  }
  float i = (distance + 1.f) * (.5f * steps);
  int j = i >= steps ? steps - 1 : int(i);
  return chord[j] + (chord[j + 1] - chord[j]) * (i - j);
}

float hash(unsigned seed) {
  seed ^= seed >> 16;
  seed *= 0x7feb352du;
  seed ^= seed >> 15;
  seed *= 0x846ca68bu;
  return float(seed >> 8) / 16777216.f;
}

float strand(float u) {
  int i = int(u);
  float a = hash(i);
  return a + (hash(i + 1) - a) * ease(u - i);
}

struct Lid {
  float top, bottom, softness, root, slope;
};

// The upper lid leads. Its highest point sits slightly inside the lower
// lid's low point, and the corners release later than the centre.
Lid profile(float u, float axis, float aspect, float sweep, float lift) {
  float x = 2.f * u - 1.f;
  float flex = clamp((aspect - .45f) / 1.3f);
  float arc = x * x * (.54f + .46f * flex);
  float seam = axis + .016f * arc - .006f * x;
  float front = .84f * sweep + .40f * sweep * sweep * sweep * sweep;
  float slit = .102f * (1.f - .91f * arc) * ease((front - u) / .23f);
  float tension = lift * (1.f - lift);
  float rise = lift + (.50f - .56f * lift) * tension;
  float up = rise + tension * (.68f - .84f * arc - .13f * x);
  float down = rise - tension * (.51f + .38f * arc - .065f * x);
  float upper = seam - .65f * slit;
  float lower = seam + .35f * slit;
  // Move the soft edges beyond the viewport only near the end. Spreading
  // this travel over the whole lift makes the middle open too abruptly.
  float beyond = lift * lift * lift;
  float radius = .046f + .048f * lift + .008f * arc;
  // A portrait frame sees fewer lashes. Keep the bundles broad, with a
  // slight variation in the angle at which they leave the upper lid.
  float root = .5f + (u - .5f) * (.42f + .58f * flex);
  float slope = x * .22f - .035f + .14f * (strand(7.f + 8.f * root) - .5f);
  return {upper * (1.f - up) - .20f * beyond,
          lower + down * (1.f - lower) + .09f * beyond,
          radius, root, slope};
}

Pixel shade(const Lid &lid, float a, float b) {
  if (a <= -1.f || b <= -1.f) {
    return dark;
  }
  if (a >= 1.85f && b >= 1.f) {
    return 0;
  }
  float visible = clamp(pupil(a) + pupil(b) - 1.f);
  if (visible <= 0.f) {
    return dark;
  }
  // A very near lash casts a broad, out-of-focus shadow. Its root moves
  // with the lid, so seeking and turning never re-seed the pattern.
  if (a < 1.85f) {
    float at = lid.root + lid.slope * a * (.14f - .03f * a);
    float lashes = .68f * strand(13.f + at * 37.f) +
                   .32f * strand(41.f + at * 83.f);
    visible *= 1.f - .33f * lashes * ease((1.85f - a) / 1.54f);
  }
  // Diffuse light transmitted through the lid, only in the penumbra.
  float scatter = visible * (1.f - visible) * 4.f;
  unsigned alpha = unsigned(255.f * (1.f - visible) + .5f);
  unsigned red = 3 + unsigned(12.f * scatter);
  unsigned green = 4 + unsigned(6.f * scatter);
  unsigned blue = 7 + unsigned(7.f * scatter);
  return (alpha << 24) | (blue << 16) | (green << 8) | red;
}
} // namespace

EXPORT(lidWidth) int lidWidth() { return width; }
EXPORT(lidHeight) int lidHeight() { return height; }

EXPORT(lidPixels) Pixel *lidPixels() { return &mask[0][0]; }

EXPORT(eyelids)
void eyelids(float sweep, float lift, float axis, float aspect) {
  preparePupil();
  for (int i = 0; i < width; ++i) {
    float u = (i + .5f) / width;
    Lid lid = profile(u, axis, aspect, sweep, lift);
    float topScale = 1.f / lid.softness;
    float bottomScale = topScale * (1.f + .28f * lift);
    for (int j = 0; j < height; ++j) {
      float y = (j + .5f) / height;
      mask[j][i] = shade(lid, (y - lid.top) * topScale,
                         (lid.bottom - y) * bottomScale);
    }
  }
}
