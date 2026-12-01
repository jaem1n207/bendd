import { describe, expect, test } from 'vitest';

import {
  releasePath,
  releaseSpeed,
} from '@/components/travel-atlas/ui/print-release';

describe('인화지에서 손을 뗀 뒤의 이동', () => {
  const width = 370;

  for (const [speed, end] of [
    [0.46, 1],
    [1.22, 1],
    [-0.46, 0],
  ]) {
    test(`${speed} px/ms의 초기 속도와 방향을 유지한다`, () => {
      const v = speed / width;
      const start = 0.4;
      const path = releasePath(start, end, v, width);
      expect(((path.at(60) - path.at(0)) * width) / 60).toBeCloseTo(speed);
      expect(path.at(path.duration)).toBeCloseTo(end);
      expect(Math.abs(end - path.at(path.duration - 1)) * width).toBeLessThan(
        0.02
      );
    });
  }

  test('천천히 놓으면 종이가 정착할 때까지 손보다 빨라지지 않는다', () => {
    const speed = 0.46;
    const path = releasePath(150 / width, 1, speed / width, width);
    for (let ms = 10; ms < path.duration; ms += 10) {
      const step = (path.at(ms) - path.at(ms - 10)) * width;
      expect(step / 10).toBeLessThanOrEqual(speed + 0.001);
    }
  });

  test('반대로 되당긴 마지막 속도와 정지한 손을 구별한다', () => {
    const trail = [
      { x: 160, time: 0 },
      { x: 190, time: 50 },
    ];
    expect(releaseSpeed(trail, 55)).toBe(-0.6);
    expect(releaseSpeed(trail, 190)).toBe(0);
  });
});
