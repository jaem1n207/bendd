// Offline cloud renderer. The CPU and CUDA paths share the same density,
// optical-depth integration and camera rays. X/Y wrap. Z opens into clear air.
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
#ifdef __CUDACC__
#include <cuda_runtime.h>
#define SHARED __host__ __device__
#else
#define SHARED
#endif

constexpr int side = 512, levels = 32, pixels = side * side;
constexpr int stride = 4, deck = side / stride;
constexpr int deckSize = deck * deck * levels;
struct Light {
  float density, moon, fill;
};

SHARED float mix(float a, float b, float f) { return a + (b - a) * f; }
SHARED float clamp(float f) { return fmaxf(0.f, fminf(1.f, f)); }
SHARED float smooth(float f) { return f * f * (3.f - 2.f * f); }

SHARED float randomAt(int x, int y, int z, int n) {
  unsigned h = unsigned((x % n + n) % n) * 0x9e3779b9u ^
               unsigned((y % n + n) % n) * 0x85ebca6bu ^ unsigned(z) * 0x27d4eb2du;
  h = (h ^ (h >> 16)) * 0x7feb352du;
  h = (h ^ (h >> 15)) * 0x846ca68bu;
  return float((h ^ (h >> 16)) >> 8) / 16777216.f;
}

SHARED float noise(float x, float y, int n, int seed) {
  x *= n;
  y *= n;
  int i = int(floorf(x)), j = int(floorf(y));
  float u = smooth(x - i), v = smooth(y - j);
  return mix(mix(randomAt(i, j, seed, n), randomAt(i + 1, j, seed, n), u),
             mix(randomAt(i, j + 1, seed, n), randomAt(i + 1, j + 1, seed, n), u), v);
}

// Rounded cells form cumulus tops. Wind pushes the tips away from the base.
SHARED float billow(float x, float y, int n) {
  x *= n;
  y *= n;
  float best = 1.f;
  int i = int(floorf(x)), j = int(floorf(y));
  for (int v = j - 1; v <= j + 1; v++) {
    for (int u = i - 1; u <= i + 1; u++) {
      float dx = x - u - .15f - .7f * randomAt(u, v, 7, n);
      float dy = y - v - .15f - .7f * randomAt(u, v, 41, n);
      best = fminf(best, dx * dx + dy * dy);
    }
  }
  return sqrtf(fmaxf(0.f, 1.f - 1.65f * best));
}

SHARED void buildColumn(float *air, int column) {
  float x = (column % side + .5f) / side, y = (column / side + .5f) / side;
  float u = x + .13f * noise(x, y, 4, 2) + .026f * noise(x, y, 13, 3);
  float v = y + .11f * noise(x, y, 3, 17) + .022f * noise(x, y, 12, 5);
  float cover = .54f * noise(u, v, 5, 173) + .29f * noise(u, v, 11, 21) +
                .17f * noise(u, v, 29, 99);
  float detail = noise(u, v, 93, 7) - .5f;
  float puff = .55f * billow(u + .007f * detail, v, 15) +
               .30f * billow(u, v, 37) + .15f * billow(x, y, 82);
  float base = .135f + .085f * noise(u, v, 9, 111);
  float body = 1.86f * (cover - .405f) + .54f * (puff - .74f);
  for (int k = 0; k < levels; k++) {
    float h = (k + .5f) / levels;
    float a = u + .034f * h, b = v - .018f * h;
    float turbulence = .10f * (noise(a, b, 44, 24) - .5f) +
                       .065f * (noise(a, b, 120, 80) - .5f) +
                       .04f * (noise(a, b, 236, 13) - .5f);
    float top = base + .13f + .54f * body + .33f * (puff - .6f);
    float edge = fminf(h - base, fminf(top - h, .93f - h));
    float d = clamp(2.35f * (body + turbulence + .08f * detail));
    air[k * pixels + column] = d * smooth(clamp((edge + turbulence) * 10.f));
  }
}

SHARED float sample(const float *air, int x, int y, int z) {
  return air[(z * side + (y & (side - 1))) * side + (x & (side - 1))];
}

// Direct moonlight at a grazing angle, diffused skylight and reflected
// street light. Integration stops when transmittance is negligible.
SHARED float trace(const float *air, int x, int y, int z, float dx, float dy,
                   int direction, float extinction) {
  float tau = .5f * sample(air, x, y, z);
  for (int step = 1;; step++) {
    int level = z + direction * step;
    if (level < 0 || level >= levels || tau > 22.f) {
      break;
    }
    float u = x + step * dx, v = y + step * dy;
    int i = int(floorf(u)), j = int(floorf(v));
    float left = mix(sample(air, i, j, level), sample(air, i + 1, j, level), u - i);
    float right = mix(sample(air, i, j + 1, level), sample(air, i + 1, j + 1, level), u - i);
    tau += mix(left, right, v - j);
  }
  return expf(-extinction * tau);
}

// Integrate a downward camera ray for the wide, planet-scale view.
// Premultiplied light keeps the horizon clean when mip levels blend.
SHARED Light renderColumn(const float *air, int i) {
  int x = i % side, y = i / side;
  Light film{};
  float transmittance = 1.f;
  for (int z = levels - 1; z >= 0 && transmittance > .004f; z--) {
    float d = air[z * pixels + i];
    if (d <= 0.f) {
      continue;
    }
    float intercepted = transmittance * (1.f - expf(-d * .32f));
    float moon = trace(air, x, y, z, -4.4f, 2.2f, 1, .52f);
    float sky = trace(air, x, y, z, .85f, -1.8f, 1, .18f);
    film.moon += intercepted * moon;
    film.fill += intercepted * sky;
    transmittance -= intercepted;
  }
  film.density = 1.f - transmittance;
  return film;
}

SHARED Light renderVoxel(const float *air, int i) {
  int x = i % deck * stride, y = i / deck % deck * stride, z = i / (deck * deck);
  float density = 0;
  for (int u = 0; u < stride; u++) {
    for (int v = 0; v < stride; v++) {
      density += sample(air, x + u, y + v, z);
    }
  }
  density /= stride * stride;
  if (density == 0.f) {
    return {};
  }
  x += stride / 2;
  y += stride / 2;
  float moon = trace(air, x, y, z, -4.4f, 2.2f, 1, .52f);
  float sky = 0, city = 0;
  constexpr int rays = 8;
  for (int k = 0; k < rays; k++) {
    float theta = k * 6.283185307f / rays;
    float u = cosf(theta), v = sinf(theta);
    sky += trace(air, x, y, z, u * 3.8f, v * 3.8f, 1, .185f);
    city += trace(air, x, y, z, u * 2.8f, v * 2.8f, -1, .31f);
  }
  // Filtering premultiplied light excludes the empty side of each boundary.
  return {density, density * (.72f * moon + .28f * sky / rays), density * city / rays};
}

#ifdef __CUDACC__
__global__ void generate(float *air) {
  int i = blockIdx.x * blockDim.x + threadIdx.x;
  if (i < pixels) {
    buildColumn(air, i);
  }
}
__global__ void render(const float *air, Light *output) {
  int i = blockIdx.x * blockDim.x + threadIdx.x;
  if (i < pixels) {
    output[i] = renderColumn(air, i);
  }
  if (i < deckSize) {
    output[pixels + i] = renderVoxel(air, i);
  }
}
void check(cudaError_t status) {
  if (status != cudaSuccess) {
    std::fprintf(stderr, "%s\n", cudaGetErrorString(status));
    std::exit(1);
  }
}
#endif

int main() {
  static_assert(sizeof(Light) == 3 * sizeof(float));
  static_assert((side & (side - 1)) == 0 && side % stride == 0);
  constexpr int cells = pixels * levels, count = pixels + deckSize;
  std::vector<Light> output(count);
#ifdef __CUDACC__
  constexpr int threads = 256;
  float *air;
  Light *film;
  check(cudaMalloc(&air, cells * sizeof(float)));
  check(cudaMalloc(&film, count * sizeof(Light)));
  generate<<<(pixels + threads - 1) / threads, threads>>>(air);
  check(cudaGetLastError());
  constexpr int work = pixels > deckSize ? pixels : deckSize;
  render<<<(work + threads - 1) / threads, threads>>>(air, film);
  check(cudaGetLastError());
  check(cudaMemcpy(output.data(), film, count * sizeof(Light), cudaMemcpyDeviceToHost));
  check(cudaFree(film));
  check(cudaFree(air));
#else
  std::vector<float> air(cells);
  for (int i = 0; i < pixels; i++) {
    buildColumn(air.data(), i);
  }
  for (int i = 0; i < pixels; i++) {
    output[i] = renderColumn(air.data(), i);
  }
  for (int i = 0; i < deckSize; i++) {
    output[pixels + i] = renderVoxel(air.data(), i);
  }
#endif
  return std::fwrite(output.data(), sizeof(Light), count, stdout) == count ? 0 : 1;
}
