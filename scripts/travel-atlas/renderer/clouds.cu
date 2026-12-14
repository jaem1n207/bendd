// Density in, linear RGB volume out. Wrap the two horizontal axes only.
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

constexpr int side = 128, levels = 32, voxels = side * side * levels;
struct Light {
  float density, moon, ground;
};

SHARED float sample(const float *air, int x, int y, int z) {
  return air[(z * side + (y & (side - 1))) * side + (x & (side - 1))];
}

// Integrate optical depth along a slanted ray through the periodic density
// grid.
SHARED float trace(const float *air, int x, int y, int z, float dx, float dy,
                   int direction, float extinction) {
  float tau = 0.5f * sample(air, x, y, z);
  for (int step = 1;; step++) {
    int level = z + direction * step;
    if (level < 0 || level >= levels || tau > 24.f) {
      break;
    }
    float u = x + step * dx, v = y + step * dy;
    int i = int(floorf(u)), j = int(floorf(v));
    float a = u - i, b = v - j;
    float left =
        (1 - a) * sample(air, i, j, level) + a * sample(air, i + 1, j, level);
    float right = (1 - a) * sample(air, i, j + 1, level) +
                  a * sample(air, i + 1, j + 1, level);
    tau += left * (1 - b) + right * b;
  }
  return expf(-extinction * tau);
}

SHARED Light illuminate(const float *air, int i) {
  int x = i % side, y = i / side % side, z = i / (side * side);
  float key = trace(air, x, y, z, -2, 1, 1, .32f);
  // A broad sky fills deep shadow. Light from streets is warmer and diffuse.
  float sky = 0, city = 0;
  constexpr int rays = 8;
  for (int k = 0; k < rays; k++) {
    float theta = k * 6.283185307f / rays;
    float u = cosf(theta), v = sinf(theta);
    sky += trace(air, x, y, z, u * 2.3f, v * 2.3f, 1, .235f);
    city += trace(air, x, y, z, u * 1.6f, v * 1.6f, -1, .34f);
  }
  return {air[i], .73f * key + .27f * sky / rays, city / rays};
}

#ifdef __CUDACC__
__global__ void render(const float *air, Light *output) {
  int i = blockIdx.x * blockDim.x + threadIdx.x;
  if (i < voxels) {
    output[i] = illuminate(air, i);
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
  std::vector<float> air(voxels);
  std::vector<Light> output(voxels);
  if (std::fread(air.data(), sizeof(float), voxels, stdin) != voxels) {
    return 1;
  }
#ifdef __CUDACC__
  float *density;
  Light *result;
  check(cudaMalloc(&density, voxels * sizeof(float)));
  check(cudaMalloc(&result, voxels * sizeof(Light)));
  check(cudaMemcpy(density, air.data(), voxels * sizeof(float),
                   cudaMemcpyHostToDevice));
  render<<<(voxels + 255) / 256, 256>>>(density, result);
  check(cudaGetLastError());
  check(cudaMemcpy(output.data(), result, voxels * sizeof(Light),
                   cudaMemcpyDeviceToHost));
  check(cudaFree(result));
  check(cudaFree(density));
#else
  for (int i = 0; i < voxels; i++) {
    output[i] = illuminate(air.data(), i);
  }
#endif
  return std::fwrite(output.data(), sizeof(Light), voxels, stdout) == voxels
             ? 0
             : 1;
}
