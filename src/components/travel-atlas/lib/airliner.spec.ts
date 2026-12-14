// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { afterEach, expect, it, vi } from 'vitest';

import { loadAircraft } from '@/components/travel-atlas/lib/airliner';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('기체 메시와 엔진 항적이 같은 원근 투영을 사용한다', async () => {
  const bytes = await readFile('public/travel-atlas/aircraft.wasm');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(bytes))
  );
  const { vertices, indices, pose, frame } = await loadAircraft(
    new AbortController().signal
  );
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
