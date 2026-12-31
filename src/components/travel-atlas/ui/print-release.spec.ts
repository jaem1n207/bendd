import { describe, expect, test } from 'vitest';

import {
  exitPath,
  project,
  releasePath,
  releaseVelocity,
  returnSpring,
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

  test('짧은 플릭은 손을 뗀 속도로 출발해 180ms 안에 정착한다', () => {
    const speed = 0.95;
    const distance = 225;
    const path = releasePath(0.16, 1, speed / distance, distance);
    expect(path.duration).toBeLessThanOrEqual(180);
    expect((path.at(1) - path.at(0)) * distance).toBeCloseTo(speed);
    for (let ms = 1; ms <= path.duration; ms++) {
      expect(path.at(ms)).toBeGreaterThanOrEqual(path.at(ms - 1));
      expect(path.at(ms)).toBeLessThanOrEqual(1);
    }
  });

  test('같은 속도로 밀면 긴 세로 경로에서도 종이가 튀어나가지 않는다', () => {
    // Screen-edge distances for a 292 × 455 print on a 390 × 844 viewport.
    const durations = [384, 638, 729].map(distance => {
      const path = releasePath(100 / distance, 1, 1 / distance, distance);
      expect((path.at(1) - path.at(0)) * distance).toBeCloseTo(1);
      let peak = 0;
      for (let t = 1; t < path.duration; t++) {
        peak = Math.max(peak, (path.at(t) - path.at(t - 1)) * distance);
      }
      expect(peak).toBeLessThan(2.7);
      expect(path.at(path.duration)).toBe(1);
      return path.duration;
    });
    expect(durations[0]).toBeLessThan(durations[1]);
    expect(durations[1]).toBeLessThan(durations[2]);
    expect(durations[2]).toBeLessThan(450);
  });

  test('플릭 판정 속도 근처에서 손을 조금 더 빨리 놓아도 시간이 급변하지 않는다', () => {
    const duration = (speed: number) =>
      releasePath(100 / 729, 1, speed / 729, 729).duration;
    expect(Math.abs(duration(0.55) - duration(0.5))).toBeLessThan(90);
  });

  test('되당겨 놓으면 손의 속도를 이어받아 원점을 넘지 않고 멈춘다', () => {
    for (const speed of [-0.38, -2.8, 0.15]) {
      const spring = returnSpring(50 / width, speed / width);
      expect(((spring.at(0.01) - spring.at(0)) * width) / 0.01).toBeCloseTo(
        speed
      );
      for (let ms = 0; ms <= spring.duration; ms += 5) {
        expect(spring.at(ms)).toBeGreaterThanOrEqual(0);
      }
      expect(spring.at(spring.duration)).toBe(0);
    }
  });

  test('반대로 되당긴 마지막 속도와 정지한 손을 구별한다', () => {
    const trail = [
      { x: 160, y: 200, time: 0 },
      { x: 190, y: 160, time: 50 },
    ];
    const velocity = releaseVelocity(trail, 55);
    expect(project(velocity, { x: -1, y: 0 })).toBe(-0.6);
    expect(project(velocity, { x: 0, y: -1 })).toBeCloseTo(0.8);
    expect(project(velocity, { x: 0.6, y: -0.8 })).toBeCloseTo(1);
    expect(releaseVelocity(trail, 190)).toEqual({ x: 0, y: 0 });
  });

  test('오른쪽으로 밀다가 아래로 꺾으면 손을 뗀 자리에서 수직으로 이어진다', () => {
    const path = exitPath(
      { x: 100, y: 100 },
      { x: Math.SQRT1_2, y: Math.SQRT1_2 },
      { x: 0, y: 1 },
      { left: 384, right: 384, top: 638, bottom: 729 }
    );
    expect(path.at(0)).toEqual({ x: 100, y: 100 });
    expect(path.at(1).y).toBeCloseTo(101);
    expect(path.at(120).x).toBe(100);
    expect(path.at(path.duration)).toEqual({ x: 100, y: 729 });
  });
});
