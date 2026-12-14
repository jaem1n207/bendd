// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { afterEach, expect, it, vi } from 'vitest';

import { cityCamera } from '@/components/travel-atlas/model/cities';
import {
  FlightMode,
  makeFlight,
  sampleFlight,
  retargetFlight,
} from '@/components/travel-atlas/lib/flight';
import { loadAircraft } from '@/components/travel-atlas/lib/airliner';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderer() {
  const bytes = await readFile('public/travel-atlas/aircraft.wasm');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(bytes))
  );
  return loadAircraft(new AbortController().signal);
}

it('기체 메시와 엔진 항적이 같은 원근 투영을 사용한다', async () => {
  const { vertices, indices, pose, frame } = await renderer();
  const points = vertices.length / 7;
  expect(indices.length % 3).toBe(0);
  expect(points).toBeGreaterThan(1000);
  expect(indices.every(i => i < points)).toBe(true);
  expect(vertices.every(Number.isFinite)).toBe(true);
  expect(vertices.byteLength + indices.byteLength).toBeLessThan(
    indices.length * 7 * 4
  );
  for (const yaw of [-Math.PI / 2, 0, Math.PI / 3]) {
    pose(yaw, 0.32, 0.08, 44, 1);
    expect(frame.every(Number.isFinite)).toBe(true);
    for (let i = 0; i < 12; i += 3) {
      expect(Math.hypot(...frame.slice(i, i + 3))).toBeCloseTo(1, 5);
    }
    for (const side of [-1, 1]) {
      const axis = (i: number) =>
        frame[i] * side * 6.15 - frame[i + 3] * 1.72 - frame[i + 6] * 2.72;
      const offset = side < 0 ? 13 : 15;
      const projection = 48 * (1 + axis(2) / 100);
      expect(frame[offset]).toBeCloseTo(axis(0) / projection, 6);
      expect(frame[offset + 1]).toBeCloseTo(-axis(1) / projection, 6);
    }
  }
});

it('눈꺼풀이 꼬리를 따라 열리고, 윗눈꺼풀이 먼저 물러나며 경계에 반그림자가 남는다', async () => {
  const { lids } = await renderer();
  const city = cityCamera('barcelona');
  const wake = makeFlight(FlightMode.Wake, city, city);
  const { width, height } = lids;
  const column = (t: number, x: number) => {
    const data = lids.draw(sampleFlight(wake, t).eye, 0.52, 16 / 9);
    const i = Math.floor(x * width);
    return Array.from(
      { length: height },
      (_, y) => 1 - data[4 * (y * width + i) + 3] / 255
    );
  };
  const transmission = (values: number[]) =>
    values.reduce((sum, n) => sum + n, 0) / height;

  expect(transmission(column(0, 0.5))).toBe(0);
  expect(transmission(column(0.32, 0.35))).toBeGreaterThan(0.01);
  expect(transmission(column(0.32, 0.35))).toBeLessThan(0.15);
  expect(transmission(column(0.32, 0.9))).toBe(0);
  const slit = transmission(column(0.56, 0.5));
  expect(slit).toBeGreaterThan(0.06);
  expect(slit).toBeLessThan(0.12);
  const open = column(0.85, 0.5);
  const axis = Math.round(height * 0.52);
  expect(transmission(open.slice(0, axis))).toBeGreaterThan(
    transmission(open.slice(axis)) + 0.08
  );
  expect(open.filter(n => n > 0.05 && n < 0.95).length).toBeGreaterThan(
    height * 0.1
  );
  for (const x of [0.01, 0.5, 0.99]) {
    expect(transmission(column(1.32, x))).toBe(1);
  }
});

it('모바일에서 되감거나 항로를 바꿔도 눈이 같은 만큼 열린다', async () => {
  const { lids } = await renderer();
  const city = cityCamera('barcelona');
  const wake = makeFlight(FlightMode.Wake, city, city);
  const turn = retargetFlight(wake, 0.43, cityCamera('london'));
  const draw = (eye: number) => lids.draw(eye, 0.485, 390 / 844);
  const ref = draw(sampleFlight(wake, 0.81).eye).slice();
  draw(1);
  expect(draw(sampleFlight(turn, 0.38).eye).every((x, i) => x === ref[i])).toBe(
    true
  );
});

it.each([16 / 9, 390 / 844])(
  '시야가 도중에 닫히거나 한꺼번에 열리지 않는다 (화면비 %f)',
  async aspect => {
    const { lids } = await renderer();
    const city = cityCamera('barcelona');
    const wake = makeFlight(FlightMode.Wake, city, city);
    const hz = 50;
    const maxGainPerFrame = 0.045;
    let previous = 0;
    for (let i = 0; i <= 1.32 * hz; i++) {
      const frame = sampleFlight(wake, i / hz);
      const rgba = lids.draw(frame.eye, aspect > 1 ? 0.55 : 0.485, aspect);
      let blocked = 0;
      for (let a = 3; a < rgba.length; a += 4) {
        blocked += rgba[a];
      }
      const visible = 1 - blocked / (255 * lids.width * lids.height);
      expect(visible).toBeGreaterThanOrEqual(previous);
      expect(visible - previous).toBeLessThan(maxGainPerFrame);
      previous = visible;
    }
    expect(previous).toBe(1);
  }
);
