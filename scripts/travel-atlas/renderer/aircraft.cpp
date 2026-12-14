// Freestanding C++17. Metres, starboard X, up Y, nose Z.
#define EXPORT(name) extern "C" __attribute__((export_name(#name)))
#define MATH(name)                                                             \
  __attribute__((import_module("math"), import_name(#name))) double name(double)
MATH(sin);
MATH(cos);
constexpr double pi = 3.141592653589793;
struct Vec {
  double x, y, z;
  Vec operator-(Vec b) const { return {x - b.x, y - b.y, z - b.z}; }
  Vec cross(Vec b) const {
    return {y * b.z - z * b.y, z * b.x - x * b.z, x * b.y - y * b.x};
  }
  Vec unit() const {
    double len = __builtin_sqrt(x * x + y * y + z * z);
    return len ? Vec{x / len, y / len, z / len} : Vec{};
  }
};
struct Ring {
  double z, r, dy = 0;
};
struct Section {
  double span, front, back, lift;
};
struct Foil {
  double chord, height;
};
enum class Finish {
  Hull,
  Wing,
  Tail,
  Alloy,
  Intake,
  Exhaust,
  Port,
  Starboard,
  Light
};
constexpr Ring PROFILE[] = {
    {-19.7, 0.12, 0.96},  {-18.8, 0.4, 0.89},  {-16.3, 0.85, 0.66},
    {-12.4, 1.57, 0.18},  {-9, 1.94},          {-6, 2.03},
    {10, 2.03},           {13.4, 1.91, -0.02}, {15.1, 1.72, -0.13},
    {16.6, 1.36, -0.35},  {17.9, 0.96, -0.52}, {18.9, 0.54, -0.62},
    {19.35, 0.12, -0.63},
};
constexpr Section WING[] = {
    {0.9, 4.7, -6.0, -0.5},     {5.4, 2.45, -5.6, -0.28},
    {8.0, 1.05, -5.0, -0.04},   {15.9, -3.65, -5.72, 0.83},
    {17.4, -4.65, -6.04, 1.11}, {17.95, -5.35, -6.12, 2.12},
};
constexpr Section STABILIZER[] = {
    {0.65, -11.9, -17.3, 0.5},
    {3.8, -13.5, -17.8, 0.9},
    {6.9, -15.8, -17.6, 1.35},
};
constexpr Section FIN[] = {
    {0, -8.0, -18.4, 1.2},
    {0, -12.2, -18.6, 2.9},
    {0, -15.65, -18.8, 7.35},
    {0, -16.4, -18.65, 7.65},
};
constexpr Foil FOIL[] = {
    {0, 0},      {0.035, 0.6}, {0.14, 0.98},  {0.35, 0.9},   {0.68, 0.53},
    {0.9, 0.21}, {1, 0},       {0.71, -0.26}, {0.27, -0.44}, {0.055, -0.31},
};

// Indexed seams share both position and normal. Only upload the static skin
// once.
constexpr int maxVertices = 4096;
struct Vertex {
  float x, y, z, nx, ny, nz, material;
};
Vertex vertices[maxVertices];
unsigned short indices[6 * maxVertices];
int vertexCount, indexCount;
template <int Rows, int N> void skin(Vec (&surface)[Rows][N], Finish finish) {
  if (vertexCount + Rows * N > maxVertices) {
    __builtin_trap();
  }
  for (int i = 0; i < Rows; i++) {
    for (int j = 0; j < N; j++) {
      auto p = surface[i][j];
      Vec tangent =
          surface[i + 1 < Rows ? i + 1 : i][j] - surface[i ? i - 1 : i][j];
      Vec rim = surface[i][(j + 1) % N] - surface[i][(j + N - 1) % N];
      auto n = rim.cross(tangent).unit();
      if (i + 1 < Rows) {
        int a = vertexCount, b = a + (j + 1) % N - j;
        indices[indexCount++] = a;
        indices[indexCount++] = b;
        indices[indexCount++] = b + N;
        indices[indexCount++] = a;
        indices[indexCount++] = b + N;
        indices[indexCount++] = a + N;
      }
      vertices[vertexCount++] = {float(p.x),   float(p.y), float(p.z),
                                 float(n.x),   float(n.y), float(n.z),
                                 float(finish)};
    }
  }
}
constexpr int sides[] = {-1, 1};
constexpr double fairings[] = {8, 11.4, 14};
constexpr int slices = 40;
double cx[slices], cy[slices];
template <int Rows>
void lathe(const Ring (&rings)[Rows], double x, double y, Finish finish) {
  Vec grid[Rows][slices];
  for (int i = 0; i < Rows; i++) {
    for (int j = 0; j < slices; j++) {
      auto s = rings[i];
      grid[i][j] = {x + s.r * cx[j], y + s.dy + s.r * cy[j], s.z};
    }
  }
  skin(grid, finish);
}
template <int Rows>
void wing(const Section (&sections)[Rows], int side, Finish finish) {
  constexpr int count = sizeof(FOIL) / sizeof(Foil);
  Vec grid[Rows][count];
  bool vertical = finish == Finish::Tail;
  for (int i = 0; i < Rows; i++) {
    for (int j = 0; j < count; j++) {
      auto s = sections[i];
      auto f = FOIL[j];
      double depth = (s.front - s.back) * f.height * (vertical ? .047 : .068);
      double z = s.front + (s.back - s.front) * f.chord;
      grid[i][j] = vertical ? Vec{depth, s.lift, z}
                            : Vec{s.span * side, s.lift + depth, z};
    }
  }
  skin(grid, finish);
}
EXPORT(build) Vertex *build() {
  vertexCount = indexCount = 0;
  for (int i = 0; i < slices; i++) {
    double a = 2 * pi * i / slices;
    cx[i] = cos(a);
    cy[i] = sin(a);
  }
  lathe(PROFILE, 0, 0, Finish::Hull);
  wing(FIN, 1, Finish::Tail);
  for (int side : sides) {
    wing(WING, side, Finish::Wing);
    wing(STABILIZER, side, Finish::Wing);
    const double engine = side * 6.15;
    // Underwing engine and pylon. The intake curves back into a recessed fan.
    {
      const Ring rings[] = {
          {-2.15, 0.7}, {-1.55, 1.04}, {0.6, 1.26},
          {2.5, 1.32},  {3.78, 1.29},  {4.03, 1.22},
      };
      lathe(rings, engine, -1.72, Finish::Hull);
    }
    {
      const Ring rings[] = {
          {4.03, 1.22},
          {4.1, 1.15},
          {3.94, 1.06},
          {3.72, 1.03},
      };
      lathe(rings, engine, -1.72, Finish::Alloy);
    }
    {
      const Ring rings[] = {
          {3.72, 1.03}, {3.01, 0.9}, {2.84, 0.38}, {3.24, 0.18}, {3.38, 0.02},
      };
      lathe(rings, engine, -1.72, Finish::Intake);
    }
    {
      const Ring rings[] = {
          {-1.8, 0.74},  {-2.42, 0.61}, {-2.72, 0.48},
          {-2.62, 0.26}, {-2.98, 0.05},
      };
      lathe(rings, engine, -1.72, Finish::Exhaust);
    }
    {
      const Ring rings[] = {
          {-2.7, 0.13},
          {-1.2, 0.44, 0.26},
          {1.5, 0.39, 0.28},
          {2.4, 0.12, 0.1},
      };
      lathe(rings, engine, -0.6, Finish::Wing);
    }
    for (double x : fairings) {
      const double z = -4.8 - (x - 8) * 0.13;
      {
        const Ring rings[] = {
            {z - 1.36, 0.03},
            {z - 0.4, 0.19},
            {z + 1.45, 0.19},
            {z + 2.4, 0.03},
        };
        lathe(rings, x * side, (x - 8) * 0.1 - 0.18, Finish::Wing);
      }
    }
    {
      const Ring rings[] = {
          {-6.0, 0.04},
          {-5.86, 0.14},
          {-5.48, 0.15},
          {-5.29, 0.035},
      };
      lathe(rings, 17.78 * side, 1.88,
            side < 0 ? Finish::Port : Finish::Starboard);
    }
  }
  {
    const Ring rings[] = {
        {-19.67, 0.1},
        {-19.78, 0.06},
    };
    lathe(rings, 0, 0.96, Finish::Light);
  }
  return vertices;
}
EXPORT(points) int points() { return vertexCount; }
EXPORT(elements) unsigned short *elements() { return indices; }
EXPORT(count) int count() { return indexCount; }

// Column-major view, moon direction, exposure, then the two exhaust anchors.
// One contiguous block is shared with the GPU command encoder.
float frame[17];
EXPORT(render)
float *render(double yaw, double pitch, double bank, double bearing,
              double eye) {
  const double c = cos(yaw), s = sin(yaw), e = sin(pitch), h = cos(pitch),
               b = sin(bank), a = cos(bank);
  frame[0] = a * c;
  frame[1] = -b * h - a * s * e;
  frame[2] = -a * s * h + b * e;
  frame[3] = b * c;
  frame[4] = a * h - b * s * e;
  frame[5] = -b * s * h - a * e;
  frame[6] = s;
  frame[7] = c * e;
  frame[8] = c * h;
  const double az = (63 - bearing) * pi / 180, up = sin(.32),
               along = cos(az) * cos(.32);
  frame[9] = sin(az) * cos(.32);
  frame[10] = up * h + along * e;
  frame[11] = along * h - up * e;
  frame[12] = .30 + .70 * eye * (2 - eye);
  int i = 13;
  for (int side : sides) {
    auto dot = [&](int row) {
      return frame[row] * 6.15 * side - frame[row + 3] * 1.72 -
             frame[row + 6] * 2.72;
    };
    double scale = 1 / (48 * (1 + dot(2) / 100));
    frame[i++] = dot(0) * scale;
    frame[i++] = -dot(1) * scale;
  }
  return frame;
}
