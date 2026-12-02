// Metres. X is starboard, Y is up, Z points towards the nose.
type Vec = [number, number, number];
type Ring = [z: number, radius: number, y?: number];
type Section = [span: number, front: number, back: number, lift: number];
export enum Finish {
  Hull,
  Wing,
  Tail,
  Alloy,
  Intake,
  Exhaust,
  Port,
  Starboard,
  Light,
}
const SIDES = 32;
const PROFILE: Ring[] = [
  [-19.7, 0.12, 0.96],
  [-18.8, 0.4, 0.89],
  [-16.3, 0.85, 0.66],
  [-12.4, 1.57, 0.18],
  [-9, 1.94],
  [-6, 2.03],
  [10, 2.03],
  [13.4, 1.91, -0.02],
  [15.1, 1.72, -0.13],
  [16.6, 1.36, -0.35],
  [17.9, 0.96, -0.52],
  [18.9, 0.54, -0.62],
  [19.35, 0.12, -0.63],
];
const WING: Section[] = [
  [0.9, 4.7, -6.0, -0.5],
  [5.4, 2.45, -5.6, -0.28],
  [8.0, 1.05, -5.0, -0.04],
  [15.9, -3.65, -5.72, 0.83],
  [17.4, -4.65, -6.04, 1.11],
  [17.95, -5.35, -6.12, 2.12],
];
const STABILIZER: Section[] = [
  [0.65, -11.9, -17.3, 0.5],
  [3.8, -13.5, -17.8, 0.9],
  [6.9, -15.8, -17.6, 1.35],
];
const FIN: Section[] = [
  [0, -8.0, -18.4, 1.2],
  [0, -12.2, -18.6, 2.9],
  [0, -15.65, -18.8, 7.35],
  [0, -16.4, -18.65, 7.65],
];
// Rounded leading edge, curved upper skin, sharp trailing edge.
const FOIL = [
  [0, 0],
  [0.035, 0.6],
  [0.14, 0.98],
  [0.35, 0.9],
  [0.68, 0.53],
  [0.9, 0.21],
  [1, 0],
  [0.71, -0.26],
  [0.27, -0.44],
  [0.055, -0.31],
];

function unit(x: number, y: number, z: number): Vec {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

export function buildAirframe() {
  const data: number[] = [];
  function skin(rows: Vec[][], finish: Finish) {
    const sides = rows[0].length;
    const normals = rows.map((ring, i) =>
      ring.map((_, j) => {
        const a = rows[Math.max(0, i - 1)][j],
          b = rows[Math.min(rows.length - 1, i + 1)][j];
        const c = ring[(j + sides - 1) % sides],
          d = ring[(j + 1) % sides];
        const x = b[0] - a[0],
          y = b[1] - a[1],
          z = b[2] - a[2];
        const u = d[0] - c[0],
          v = d[1] - c[1],
          w = d[2] - c[2];
        return unit(v * z - w * y, w * x - u * z, u * y - v * x);
      })
    );
    const vertex = (i: number, j: number) =>
      data.push(...rows[i][j], ...normals[i][j], finish);
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides;
        vertex(i, j);
        vertex(i, k);
        vertex(i + 1, k);
        vertex(i, j);
        vertex(i + 1, k);
        vertex(i + 1, j);
      }
    }
  }
  function lathe(stations: Ring[], x: number, y: number, finish: Finish) {
    skin(
      stations.map(([z, r, dy = 0]) =>
        Array.from({ length: SIDES }, (_, j) => {
          const angle = (j * 2 * Math.PI) / SIDES;
          return [x + r * Math.cos(angle), y + dy + r * Math.sin(angle), z];
        })
      ),
      finish
    );
  }
  function wing(sections: Section[], side: number, finish: Finish) {
    const vertical = finish === Finish.Tail;
    skin(
      sections.map(([span, front, back, lift]) =>
        FOIL.map(([chord, height]) => {
          const depth = (front - back) * height * (vertical ? 0.047 : 0.068);
          return vertical
            ? [depth, lift, front + (back - front) * chord]
            : [span * side, lift + depth, front + (back - front) * chord];
        })
      ),
      finish
    );
  }

  lathe(PROFILE, 0, 0, Finish.Hull);
  wing(FIN, 1, Finish.Tail);
  for (const side of [-1, 1]) {
    wing(WING, side, Finish.Wing);
    wing(STABILIZER, side, Finish.Wing);
    const engine = side * 6.15;
    // Underwing engine and pylon. The intake curves back into a recessed fan.
    lathe(
      [
        [-2.15, 0.7],
        [-1.55, 1.04],
        [0.6, 1.26],
        [2.5, 1.32],
        [3.78, 1.29],
        [4.03, 1.22],
      ],
      engine,
      -1.72,
      Finish.Hull
    );
    lathe(
      [
        [4.03, 1.22],
        [4.1, 1.15],
        [3.94, 1.06],
        [3.72, 1.03],
      ],
      engine,
      -1.72,
      Finish.Alloy
    );
    lathe(
      [
        [3.72, 1.03],
        [3.01, 0.9],
        [2.84, 0.38],
        [3.24, 0.18],
        [3.38, 0.02],
      ],
      engine,
      -1.72,
      Finish.Intake
    );
    lathe(
      [
        [-1.8, 0.74],
        [-2.42, 0.61],
        [-2.72, 0.48],
        [-2.62, 0.26],
        [-2.98, 0.05],
      ],
      engine,
      -1.72,
      Finish.Exhaust
    );
    lathe(
      [
        [-2.7, 0.13],
        [-1.2, 0.44, 0.26],
        [1.5, 0.39, 0.28],
        [2.4, 0.12, 0.1],
      ],
      engine,
      -0.6,
      Finish.Wing
    );
    for (const x of [8.0, 11.4, 14.0]) {
      const z = -4.8 - (x - 8) * 0.13;
      lathe(
        [
          [z - 1.36, 0.03],
          [z - 0.4, 0.19],
          [z + 1.45, 0.19],
          [z + 2.4, 0.03],
        ],
        x * side,
        (x - 8) * 0.1 - 0.18,
        Finish.Wing
      );
    }
    lathe(
      [
        [-6.0, 0.04],
        [-5.86, 0.14],
        [-5.48, 0.15],
        [-5.29, 0.035],
      ],
      17.78 * side,
      1.88,
      side < 0 ? Finish.Port : Finish.Starboard
    );
  }
  lathe(
    [
      [-19.67, 0.1],
      [-19.78, 0.06],
    ],
    0,
    0.96,
    Finish.Light
  );
  return new Float32Array(data);
}
