/* eslint-disable playwright/no-standalone-expect */
import { describe, expect, it, vi } from 'vitest';

import openingSheet from '@/components/travel-atlas/model/opening.json';
import energySource from '@/components/travel-atlas/model/energy-source.json';
import { cityCamera } from '@/components/travel-atlas/model/cities';
import { shellExposure } from '@/components/travel-atlas/lib/flight-atmosphere';
import { traceRoute } from '@/components/travel-atlas/lib/flight-lights';
import {
  DESCENT_AT,
  eyeAtX,
  EARTH_KM,
  FlightMode,
  flightStep,
  frameBoarding,
  makeFlight,
  project,
  retargetFlight,
  routePoint,
  sampleFlight,
  separation,
  streetOpacity,
  WAKE_SECONDS,
  wingSpan,
} from '@/components/travel-atlas/lib/flight';

const barcelona = cityCamera('barcelona');
class CapturedPath {
  lines: number[][] = [];
  lastLine?: number[];
  private x = 0;
  private y = 0;
  length = 0;
  moveTo(x: number, y: number) {
    this.x = x;
    this.y = y;
  }
  lineTo(x: number, y: number) {
    this.length += Math.hypot(x - this.x, y - this.y);
    this.moveTo(x, y);
    this.lastLine = [x, y];
    this.lines.push(this.lastLine);
  }
}

describe('Travel Atlas 비행', () => {
  it('최종 접근 때 목적지를 지나쳐 되돌아오거나 기체가 다시 옆으로 흐르지 않는다', () => {
    for (const flight of [
      makeFlight(FlightMode.Wake, barcelona, barcelona),
      makeFlight(FlightMode.Transfer, barcelona, cityCamera('singapore')),
    ]) {
      const wake = flight.mode === FlightMode.Wake;
      const start = wake ? 6.22 : flight.duration * 0.645;
      const end = wake ? 8.02 : flight.duration * 0.845;
      let last = Infinity,
        travel = 0;
      for (let i = 0; i <= 180; i++) {
        const f = sampleFlight(flight, start + ((end - start) * i) / 180);
        const head = routePoint(f, f.routeTravel);
        const x = Math.abs(
          project(head, f.camera, 1280, 720, head.altitude).x - 640
        );
        expect(x).toBeLessThanOrEqual(last + 0.001);
        expect(f.routeTravel).toBeGreaterThanOrEqual(travel);
        expect(f.routeTravel).toBeLessThanOrEqual(1);
        last = x;
        travel = f.routeTravel;
      }
    }
  });

  it('재선택 때 진행 중인 파동의 시간과 밝기를 이어받고 한 번만 감쇠한다', () => {
    const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
    const next = retargetFlight(wake, 2.85, cityCamera('london'));
    expect(sampleFlight(next, 0).aurora).toEqual(
      sampleFlight(wake, 2.85).aurora
    );
    const fading = sampleFlight(next, 0.18).aurora;
    expect(fading?.time).toBeCloseTo(3.03);
    expect(fading?.gain).toBeGreaterThan(0);
    expect(fading?.gain).toBeLessThan(1);
    const last = retargetFlight(next, 0.18, cityCamera('singapore'));
    expect(sampleFlight(last, 0).aurora).toEqual(fading);
    expect(sampleFlight(last, 0.6).aurora).toBeUndefined();
    expect(
      sampleFlight(retargetFlight(wake, 1, cityCamera('london')), 0.8).aurora
    ).toBeUndefined();
  });
  it('탑승권이 닿은 화면 좌표에서 같은 여객기가 출발해 원래 선회에 합류한다', () => {
    const direct = makeFlight(FlightMode.Wake, barcelona, barcelona);
    for (const [width, height] of [
      [1280, 800],
      [390, 844],
      [844, 510],
    ]) {
      const focus = { x: width * 0.45, y: height * 0.46 };
      const boarded = frameBoarding(direct, focus, width, height);
      const first = sampleFlight(boarded, 0);
      const head = routePoint(first, first.routeTravel);
      const screen = project(head, first.camera, width, height, head.altitude);
      expect(screen.x).toBeCloseTo(focus.x, 5);
      expect(screen.y).toBeCloseTo(focus.y, 5);
      const directStart = sampleFlight(direct, 0);
      expect(first.camera.range).toBe(directStart.camera.range);
      expect(first.camera.pitch).toBe(directStart.camera.pitch);
      expect(first.planeSize).toBe(directStart.planeSize);
      expect(first.camera.panX).toBeGreaterThan(directStart.camera.panX);
      expect(sampleFlight(boarded, 0.56)).toEqual(sampleFlight(direct, 0.56));
    }
  });
  it('오사카 최종 접근에서 지도의 회전 속도가 초당 105도를 넘지 않는다', () => {
    const flight = makeFlight(
      FlightMode.Transfer,
      cityCamera('tokyo'),
      cityCamera('osaka')
    );
    const bearing = (t: number) => sampleFlight(flight, t).camera.bearing;
    let fastest = 0;
    for (let t = flight.duration * 0.5; t < flight.duration; t += 1 / 120) {
      const delta = ((bearing(t + 1 / 120) - bearing(t) + 540) % 360) - 180;
      fastest = Math.max(fastest, Math.abs(delta) * 120);
    }
    expect(fastest).toBeLessThan(105);
  });

  it('첫 후방 구도에서 고도를 흔들지 않고 횡방향 추적이 하강까지 이어진다', () => {
    const flight = makeFlight(FlightMode.Wake, barcelona, barcelona);
    for (const [w, h] of [
      [1280, 800],
      [390, 844],
    ]) {
      const points = [4.32, 5, 5.58, 6.22].map(t => {
        const f = sampleFlight(flight, t),
          head = routePoint(f, f.routeTravel);
        return project(head, f.camera, w, h, head.altitude);
      });
      expect(points[0].x - points[3].x).toBeGreaterThan(w * 0.015);
      expect(points.slice(1).every((p, i) => p.x < points[i].x)).toBe(true);
      expect(Math.abs(points[0].y - points[3].y)).toBeLessThan(1);
    }
  });

  it('재선택 첫 프레임에서 이전 실선의 정점이 이어지고 연속 선회에도 되살아나지 않는다', () => {
    vi.stubGlobal('Path2D', CapturedPath);
    try {
      const trip = makeFlight(
        FlightMode.Transfer,
        barcelona,
        cityCamera('singapore')
      );
      const at = trip.duration * 0.75;
      const lines = (f: ReturnType<typeof sampleFlight>) => {
        const path = traceRoute(f, 1280, 800).traveled;
        if (!(path instanceof CapturedPath)) {
          throw new Error('missing route');
        }
        return path;
      };
      const redirects = retargetFlight(trip, at, cityCamera('london'));
      const again = retargetFlight(redirects, 0.14, cityCamera('tokyo'));
      for (const [before, after] of [
        [sampleFlight(trip, at), sampleFlight(redirects, 0)],
        [sampleFlight(redirects, 0.14), sampleFlight(again, 0)],
      ]) {
        const a = lines(before),
          b = lines(after);
        expect(a.length).toBeGreaterThan(80);
        expect(b.length).toBeCloseTo(a.length, 1);
        const visible = a.lines.filter(
          ([x, y]) => x >= 0 && x <= 1280 && y >= 0 && y <= 800
        );
        for (const [x, y] of visible) {
          expect(b.lines.some(([u, v]) => Math.hypot(u - x, v - y) < 0.2)).toBe(
            true
          );
        }
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('이전 항적은 화면에 보이는 길이만큼 끝에서 걷히고 새 항적은 보존된다', () => {
    vi.stubGlobal('Path2D', CapturedPath);
    try {
      const trip = makeFlight(
        FlightMode.Transfer,
        barcelona,
        cityCamera('singapore')
      );
      const next = retargetFlight(trip, 5.87, cityCamera('london'));
      for (const [age, ratio] of [
        [0, 1],
        [0.425, 0.5],
        [0.85, 0],
        [1, 0],
      ]) {
        const frame = sampleFlight(next, 0);
        const path = traceRoute({ ...frame, seconds: age }, 1280, 800).traveled;
        const full = traceRoute(frame, 1280, 800).traveled;
        if (!(path instanceof CapturedPath && full instanceof CapturedPath)) {
          throw new Error('missing route');
        }
        expect(path.length).toBeCloseTo(full.length * ratio, 3);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('긴 프레임 한 번에 접근 장면을 건너뛰지 않고 정상 주사율에서는 실시간으로 간다', () => {
    for (const seconds of [1 / 120, 1 / 60, 1 / 30]) {
      expect(flightStep(seconds)).toBeCloseTo(seconds, 8);
    }
    expect(flightStep(2.45)).toBeLessThanOrEqual(0.05);
  });
  it('구름층 안에서 연속으로 항로를 바꿔도 통과하던 구름은 전진하며 걷힌다', () => {
    const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
    const crossing = sampleFlight(wake, 6.52);
    const london = retargetFlight(wake, 6.52, cityCamera('london'));
    const diverted = sampleFlight(london, 0.12);
    expect(sampleFlight(london, 0).descentCloudTravel).toBeCloseTo(
      crossing.descentCloudTravel,
      8
    );
    expect(diverted.descentCloudTravel).toBeGreaterThan(
      crossing.descentCloudTravel
    );
    const osaka = retargetFlight(london, 0.12, cityCamera('osaka'));
    expect(sampleFlight(osaka, 0.12).descentCloudTravel).toBeGreaterThan(
      diverted.descentCloudTravel
    );
    expect(sampleFlight(osaka, 0.65).cloudCrossing).toBe(0);
  });
  it('서쪽과 동쪽으로 하강할 때 구름을 비행 방향으로 가르고, 선회 첫 프레임에도 그 방향을 잇는다', () => {
    for (const [from, to, east] of [
      ['tokyo', 'osaka', -1],
      ['osaka', 'tokyo', 1],
    ] as const) {
      const flight = makeFlight(
        FlightMode.Transfer,
        cityCamera(from),
        cityCamera(to)
      );
      const t = flight.duration * 0.72;
      const crossing = sampleFlight(flight, t);
      expect(
        east * Math.sin((crossing.cloudBearing * Math.PI) / 180)
      ).toBeGreaterThan(0.8);
      const diversion = retargetFlight(flight, t, barcelona);
      expect(sampleFlight(diversion, 0.2).cloudBearing).toBe(
        crossing.cloudBearing
      );
    }
  });
  it('파동의 발원점이 점등부터 후방 시점까지 세로·가로 화면에 머문다', () => {
    const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
    for (const [width, height] of [
      [320, 693],
      [390, 844],
      [960, 600],
    ]) {
      const sourceAt = (t: number) =>
        project(energySource, sampleFlight(wake, t).camera, width, height);
      for (const time of [1.43, 1.7, 1.84, 2.0, 2.18]) {
        const point = sourceAt(time);
        expect(point.visible).toBe(true);
        expect(point.x).toBeGreaterThan(width * 0.1);
        expect(point.x).toBeLessThan(width * 0.9);
        expect(point.y).toBeGreaterThan(height * 0.2);
        expect(point.y).toBeLessThan(height * 0.8);
      }

      const frameRate = 60;
      let previousX = sourceAt(2.18).x;
      for (let i = 1; i <= (4.32 - 2.18) * frameRate; i++) {
        const point = sourceAt(2.18 + i / frameRate);
        expect(point.visible).toBe(true);
        expect(point.x / width).toBeGreaterThan(0.1);
        expect(point.x / width).toBeLessThan(0.9);
        const speed = (Math.abs(point.x - previousX) / width) * frameRate;
        expect(speed).toBeLessThan(0.3);
        previousX = point.x;
      }
    }
  });
  it('눈을 뜰 때 보이는 출발 시가지와 순항 중의 지중해 연안을 서로 다른 축척으로 준비한다', () => {
    expect(openingSheet.region.tile[0]).toBeGreaterThanOrEqual(11);
    expect(openingSheet.coast.tile[0]).toBeLessThan(
      openingSheet.region.tile[0]
    );
    for (const point of [openingSheet.pin, [barcelona.lon, barcelona.lat]]) {
      expect(point[0]).toBeGreaterThan(openingSheet.coast.nw[0]);
      expect(point[0]).toBeLessThan(openingSheet.coast.se[0]);
      expect(point[1]).toBeGreaterThan(openingSheet.coast.se[1]);
      expect(point[1]).toBeLessThan(openingSheet.coast.nw[1]);
    }
  });

  it('선회 안쪽으로 기울던 날개가 목적지를 바꾼 첫 프레임에서도 같은 자세를 잇는다', () => {
    const flight = makeFlight(
      FlightMode.Transfer,
      barcelona,
      cityCamera('singapore')
    );
    const samples = Array.from({ length: 100 }, (_, i) =>
      sampleFlight(flight, (i * flight.duration) / 110)
    );
    const banked = samples.findIndex(frame => Math.abs(frame.bank) > 6);
    expect(banked).toBeGreaterThan(0);
    const at = (banked * flight.duration) / 110;
    const next = retargetFlight(flight, at, cityCamera('tokyo'));
    expect(sampleFlight(next, 0).bank).toBeCloseTo(samples[banked].bank, 6);
    expect(
      Math.abs(sampleFlight(next, 0.01).bank - samples[banked].bank)
    ).toBeLessThan(0.5);
    expect(sampleFlight(flight, flight.duration * 0.55).bank).toBeCloseTo(0, 4);
    expect(sampleFlight(flight, flight.duration).bank).toBe(0);
  });

  it('기체가 스치는 동안 실눈이 왼쪽부터 열리고 시야가 열린 뒤 지면에 초점이 맞는다', () => {
    const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
    const flyby = sampleFlight(wake, 0.32);
    expect(eyeAtX(flyby.eye, 0.35)).toBeGreaterThan(0);
    expect(eyeAtX(flyby.eye, 0.35)).toBeLessThan(0.15);
    expect(eyeAtX(flyby.eye, 0.9)).toBe(0);
    const passed = sampleFlight(wake, 0.62);
    expect(passed.eye).toBeLessThan(0.25);
    const open = sampleFlight(wake, 1.35);
    expect(open.eye).toBe(1);
    expect(open.clarity).toBeLessThan(0.4);
    expect(sampleFlight(wake, 1.98).clarity).toBe(1);
    expect(wake.duration).toBeLessThan(12);
    const distances = [1.2, 2.8, 4, 5.58, 7.2, 8.02].map(t =>
      separation(sampleFlight(wake, t).camera, barcelona)
    );
    expect(distances[0]).toBeGreaterThan(0.03);
    expect(distances.slice(1).every((d, i) => d < distances[i])).toBe(true);
  });
  it('눈을 뜬 뒤 카메라가 방향을 되짚지 않고 한 번의 선회로 기체 뒤에 정렬된다', () => {
    const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
    const rate = 120;
    let previous = sampleFlight(wake, 1.32).camera.bearing;
    const speeds: number[] = [];
    for (let i = 1; i <= (4.52 - 1.32) * rate; i++) {
      const { camera } = sampleFlight(wake, 1.32 + i / rate);
      speeds.push((camera.bearing - previous) * rate);
      previous = camera.bearing;
    }
    expect(Math.min(...speeds)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...speeds)).toBeLessThan(45);

    const frame = sampleFlight(wake, 4.52);
    const head = routePoint(frame, frame.routeTravel);
    const ahead = routePoint(frame, frame.routeTravel + 0.0001);
    const tailView = project(head, frame.camera, 960, 600, head.altitude);
    const track = project(ahead, frame.camera, 960, 600, head.altitude);
    expect(track.x).toBeCloseTo(tailView.x, 4);
    expect(track.y).toBeLessThan(tailView.y);
  });
  it('실눈에서 후방 추적까지 지리 좌표 위의 한 여객기가 프레임 안을 연속해서 지난다', () => {
    const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
      [844, 390],
    ]) {
      let previous = 0;
      for (let i = 0; i <= 270; i++) {
        const t = i / 60;
        const frame = sampleFlight(wake, t);
        const head = routePoint(frame, frame.routeTravel);
        const p = project(head, frame.camera, w, h, head.altitude);
        expect(frame.plane).toBe(1);
        expect(p.visible).toBe(true);
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(w);
        expect(p.y / h).toBeGreaterThan(0.3);
        expect(p.y / h).toBeLessThan(0.75);
        if (i > 0) {
          expect(Math.abs(p.x / w - previous)).toBeLessThan(0.055);
        }
        if (t >= 1.32) {
          expect(p.x / w).toBeLessThanOrEqual(previous + 0.00001);
        }
        if (i === 0) {
          expect(p.x / w).toBeLessThan(0.16);
        }
        if (i === 33) {
          expect(p.x / w).toBeGreaterThan(0.63);
        }
        previous = p.x / w;
      }
      // The rear view retains a small shoulder offset until the descent.
      expect(previous).toBeGreaterThanOrEqual(0.5);
      expect(previous).toBeLessThan(0.54);
    }
  });
  it('눈을 뜨는 도중 목적지를 바꿔도 현재 화면 속 기체가 그대로 선회한다', () => {
    const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
    for (const t of [0.24, 0.56, 0.96, 1.72, 2.2]) {
      const diversion = retargetFlight(wake, t, cityCamera('london'));
      const before = sampleFlight(wake, t);
      const after = sampleFlight(diversion, 0);
      const head = routePoint(before, before.routeTravel);
      const turn = routePoint(after, after.routeTravel);
      expect(after.plane).toBe(1);
      expect(after.eye).toBeCloseTo(before.eye, 8);
      expect(after.clarity).toBeCloseTo(before.clarity, 8);
      const onward = retargetFlight(diversion, 0.12, cityCamera('osaka'));
      expect(sampleFlight(onward, 0.1).eye).toBeCloseTo(
        sampleFlight(wake, t + 0.22).eye,
        8
      );
      expect(separation(head, turn)).toBeLessThan(1e-9);
      expect(turn.altitude).toBeCloseTo(head.altitude, 6);
      const old = project(head, before.camera, 390, 844, head.altitude);
      const next = project(turn, after.camera, 390, 844, turn.altitude);
      expect(next.x).toBeCloseTo(old.x, 4);
      expect(next.y).toBeCloseTo(old.y, 4);
    }
  });
  it('가속한 항로의 실제 접선이 화면 위를 향하고 기체 뒤로 시점이 들어온다', () => {
    vi.stubGlobal('Path2D', CapturedPath);
    try {
      for (const [from, to] of [
        [barcelona, cityCamera('singapore')],
        [cityCamera('tokyo'), cityCamera('osaka')],
        [barcelona, cityCamera('london')],
      ]) {
        const trip = makeFlight(FlightMode.Transfer, from, to);
        expect(sampleFlight(trip, trip.duration * 0.08).follow).toBe(0);
        const cruise = sampleFlight(trip, trip.duration * 0.52);
        const { heading, tip } = traceRoute(cruise, 1440, 900);
        expect(Math.abs(heading + Math.PI / 2)).toBeLessThan(0.18);
        const lateCruise = traceRoute(
          sampleFlight(trip, trip.duration * 0.62),
          1440,
          900
        );
        if (from === barcelona) {
          expect(Math.abs(lateCruise.heading + Math.PI / 2)).toBeLessThan(0.18);
        } else {
          // Honshu's westbound arrival begins aligning just after peak cruise.
          expect(Math.abs(lateCruise.heading - heading)).toBeLessThan(
            Math.PI / 2
          );
        }
        expect(tip.y / 900).toBeGreaterThan(0.56);
        expect(cruise.planeSize).toBeGreaterThan(180);
        expect(cruise.follow).toBe(1);
        expect(
          sampleFlight(trip, trip.duration * 0.73).cloudCrossing
        ).toBeGreaterThan(0.4);
        expect(sampleFlight(trip, trip.duration).cloudCrossing).toBe(0);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('첫 비행과 연결편에서 시점을 돌리는 동안 같은 크기로 기체를 추적한다', () => {
    const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
    const trip = makeFlight(
      FlightMode.Transfer,
      cityCamera('london'),
      barcelona
    );
    for (const sizes of [
      [2.65, 3.05, 3.74, 4.65, 6.54, 7.84].map(
        t => sampleFlight(wake, t).planeSize
      ),
      [0.1, 0.22, 0.36, 0.52, 0.73, 0.83].map(
        p => sampleFlight(trip, p * trip.duration).planeSize
      ),
    ]) {
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThan(0.01);
    }
  });

  it('후방 순항 중에는 지면이 흘러도 고도와 화면 속 기체 높이가 일정하다', () => {
    const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
    const trips = [
      makeFlight(FlightMode.Transfer, cityCamera('tokyo'), cityCamera('osaka')),
      makeFlight(FlightMode.Transfer, barcelona, cityCamera('london')),
      makeFlight(FlightMode.Transfer, barcelona, cityCamera('singapore')),
    ];
    for (const trip of [wake, ...trips]) {
      const samples = Array.from({ length: 31 }, (_, i) => {
        const t =
          trip === wake
            ? 4.35 + i * 0.033
            : trip.duration * (0.38 + i * 0.0035);
        const frame = sampleFlight(trip, t);
        const head = routePoint(frame, frame.routeTravel);
        return {
          y: project(head, frame.camera, 1440, 900, head.altitude).y,
          altitude: head.altitude,
          range: frame.camera.range,
        };
      });
      for (const field of ['y', 'altitude'] as const) {
        const values = samples.map(p => p[field]);
        expect(Math.max(...values) - Math.min(...values)).toBeLessThan(0.05);
      }
      if (trip !== wake) {
        const ranges = samples.map(p => p.range);
        expect(Math.max(...ranges) - Math.min(...ranges)).toBeLessThan(0.01);
      }
    }
  });

  it('공중에서 목적지를 바꿔도 순항 고도와 시점을 이어가고 하강 중에는 지면에 닿지 않는다', () => {
    const original = makeFlight(
      FlightMode.Transfer,
      barcelona,
      cityCamera('singapore')
    );
    for (const p of [0.53, 0.74]) {
      const at = original.duration * p;
      const current = sampleFlight(original, at);
      const head = routePoint(current, current.routeTravel);
      const next = retargetFlight(
        original,
        at,
        cityCamera(p === 0.53 ? 'tokyo' : 'london')
      );
      for (let i = 0; i <= 40; i++) {
        const frame = sampleFlight(next, (next.duration * i) / 100);
        const point = routePoint(frame, frame.routeTravel);
        expect(point.altitude).toBeGreaterThan(head.altitude * 0.85);
        if (p === 0.53) {
          expect(frame.camera.range).toBeCloseTo(current.camera.range, 2);
          expect(frame.camera.pitch).toBeCloseTo(current.camera.pitch, 2);
        }
      }
    }
  });

  it('출발 선회 방향으로 기체가 먼저 화면을 가로지르고 카메라가 후방으로 따라붙는다', () => {
    for (const [id, side] of [
      ['london', -1],
      ['singapore', 1],
    ] as const) {
      const trip = makeFlight(FlightMode.Transfer, barcelona, cityCamera(id));
      const xs = Array.from({ length: 53 }, (_, i) => {
        const frame = sampleFlight(trip, ((10 + i) / 100) * trip.duration);
        const point = routePoint(frame, frame.routeTravel);
        return (
          side *
          (project(point, frame.camera, 1440, 900, point.altitude).x - 720)
        );
      });
      // The jet leads the turn, then travels back towards the optical centre even at level altitude.
      expect(Math.max(...xs)).toBeGreaterThan(65);
      expect(xs[37] - xs[52]).toBeGreaterThan(12);
      expect(Math.abs(xs[52])).toBeLessThan(Math.max(...xs) / 2);
    }
  });

  it('순항 중 좌선회하면 기체가 먼저 왼쪽으로 빠지고 곡선 항적을 따라 후방 시점이 회복된다', () => {
    const trip = makeFlight(
      FlightMode.Transfer,
      barcelona,
      cityCamera('singapore')
    );
    const turn = retargetFlight(
      trip,
      trip.duration * 0.53,
      cityCamera('tokyo')
    );
    const path = Array.from({ length: 65 }, (_, i) => {
      const frame = sampleFlight(turn, (i * turn.duration) / 100);
      const head = routePoint(frame, frame.routeTravel);
      return project(head, frame.camera, 1440, 900, head.altitude);
    });
    const left = Math.min(...path.map(p => p.x));
    expect(path[0].x - left).toBeGreaterThan(55);
    expect(path[62].x - left).toBeGreaterThan(32);
    expect(Math.abs(path[62].x - 720)).toBeLessThan(35);
    expect(
      Math.max(...path.map(p => p.y)) - Math.min(...path.map(p => p.y))
    ).toBeLessThan(0.1);
  });

  it('런던에서 바르셀로나로 돌아갈 때 방위각 경계를 건너도 선회를 이어간다', () => {
    const trip = makeFlight(
      FlightMode.Transfer,
      cityCamera('london'),
      barcelona
    );
    let previous = sampleFlight(trip, 0).camera.bearing;
    let largest = 0;
    for (let i = 1; i <= trip.duration * 120; i++) {
      const angle = sampleFlight(trip, i / 120).camera.bearing;
      largest = Math.max(
        largest,
        Math.abs(((angle - previous + 540) % 360) - 180)
      );
      previous = angle;
    }
    expect(largest).toBeLessThan(3);
  });

  it('도쿄로 좌선회한 뒤 후방 시점에 들어갈 때 반대쪽으로 재차 꺾이지 않는다', () => {
    vi.stubGlobal('Path2D', CapturedPath);
    try {
      const trip = makeFlight(
        FlightMode.Transfer,
        barcelona,
        cityCamera('singapore')
      );
      const turn = retargetFlight(
        trip,
        trip.duration * 0.53,
        cityCamera('tokyo')
      );
      for (let i = 0; i <= 60; i++) {
        const frame = sampleFlight(turn, (turn.duration * i) / 100);
        const { heading } = traceRoute(frame, 1440, 900);
        expect(Math.sin(heading + Math.PI / 2)).toBeLessThan(0.14);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('세로 화면에서 도시를 떠날 때부터 선회가 끝날 때까지 양 날개가 보인다', () => {
    for (const [a, b] of [
      [barcelona, cityCamera('singapore')],
      [cityCamera('tokyo'), cityCamera('osaka')],
      [cityCamera('tokyo'), cityCamera('singapore')],
      [cityCamera('london'), barcelona],
    ]) {
      const trip = makeFlight(FlightMode.Transfer, a, b);
      for (let i = 5; i <= 63; i++) {
        const frame = sampleFlight(trip, (trip.duration * i) / 100);
        const point = routePoint(frame, frame.routeTravel);
        const { x } = project(point, frame.camera, 390, 844, point.altitude);
        expect(Math.min(x, 390 - x)).toBeGreaterThan((390 * 0.34) / 2);
      }
    }
  });

  it('일본 단거리 비행에서 되돌아올 때 하강 기울기가 기수를 뒤집지 않는다', () => {
    vi.stubGlobal('Path2D', CapturedPath);
    try {
      const tokyo = cityCamera('tokyo');
      const outbound = makeFlight(
        FlightMode.Transfer,
        tokyo,
        cityCamera('osaka')
      );
      const back = retargetFlight(outbound, outbound.duration * 0.37, tokyo);
      let prior = traceRoute(sampleFlight(back, 3.2), 1440, 900).heading;
      let largest = 0;
      for (let i = 1; i <= 85; i++) {
        const heading = traceRoute(
          sampleFlight(back, 3.2 + i / 120),
          1440,
          900
        ).heading;
        const change = heading - prior;
        largest = Math.max(
          largest,
          Math.abs(Math.atan2(Math.sin(change), Math.cos(change)))
        );
        prior = heading;
      }
      expect(largest).toBeLessThan((6 * Math.PI) / 180);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('빠르게 지나던 인근 도시를 선택해도 기체가 한 프레임에 급히 돌아서지 않는다', () => {
    vi.stubGlobal('Path2D', CapturedPath);
    try {
      const trip = makeFlight(
        FlightMode.Transfer,
        cityCamera('tokyo'),
        cityCamera('singapore')
      );
      const turn = retargetFlight(
        trip,
        trip.duration * 0.22,
        cityCamera('osaka')
      );
      let prior = traceRoute(sampleFlight(turn, 0), 1440, 900).heading;
      for (let i = 1; i <= 240; i++) {
        const angle = traceRoute(
          sampleFlight(turn, i / 120),
          1440,
          900
        ).heading;
        const step = Math.atan2(
          Math.sin(angle - prior),
          Math.cos(angle - prior)
        );
        expect(Math.abs(step)).toBeLessThan((3 * Math.PI) / 180);
        prior = angle;
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('공중에서 항로를 바꾸는 순간 기체의 위치와 방향, 밝기, 크기가 이어진다', () => {
    vi.stubGlobal('Path2D', CapturedPath);
    try {
      const trip = makeFlight(
        FlightMode.Transfer,
        barcelona,
        cityCamera('singapore')
      );
      const at = 4;
      const before = sampleFlight(trip, at);
      const next = retargetFlight(trip, at, cityCamera('tokyo'));
      const after = sampleFlight(next, 0);
      const prevInk = traceRoute(before, 1440, 900),
        ink = traceRoute(after, 1440, 900);
      expect(after.plane).toBeCloseTo(before.plane);
      expect(after.planeSize).toBeCloseTo(before.planeSize);
      expect(ink.tip.x).toBeCloseTo(prevInk.tip.x, 4);
      expect(ink.tip.y).toBeCloseTo(prevInk.tip.y, 4);
      expect(Math.cos(ink.heading - prevInk.heading)).toBeCloseTo(1, 4);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('첫 비행이 하강으로 기울 때도 기체와 주시점의 전진 속도가 이어진다', () => {
    const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
    const [before, crest, after] = [5.53, 5.58, 5.63].map(t =>
      sampleFlight(wake, t)
    );
    const speedRatio =
      (after.routeTravel - crest.routeTravel) /
      (crest.routeTravel - before.routeTravel);
    const cameraRatio =
      separation(crest.camera, after.camera) /
      separation(before.camera, crest.camera);
    for (const ratio of [speedRatio, cameraRatio]) {
      expect(ratio).toBeGreaterThan(0.6);
      expect(ratio).toBeLessThan(1.6);
    }
  });
  it('도시 간 출발 때 첫 1초의 줌과 지표 이동 속도를 제한한다', () => {
    for (const [from, to] of [
      [cityCamera('tokyo'), cityCamera('osaka')],
      [barcelona, cityCamera('london')],
      [barcelona, cityCamera('singapore')],
    ]) {
      const flight = makeFlight(FlightMode.Transfer, from, to);
      let previous = sampleFlight(flight, 0);
      let peakZoom = 0,
        peakPan = 0;
      const fps = 60;
      for (let i = 1; i <= fps; i++) {
        const next = sampleFlight(flight, i / fps);
        peakZoom = Math.max(
          peakZoom,
          fps * Math.log(next.camera.range / previous.camera.range)
        );
        peakPan = Math.max(
          peakPan,
          (fps * EARTH_KM * separation(previous.camera, next.camera)) /
            previous.camera.range
        );
        previous = next;
      }
      expect(peakZoom).toBeLessThan(5.6);
      expect(peakPan).toBeLessThan(3);
    }
  });

  it('순항 구름은 경로를 바꾸는 순간 이어지고 낮은 고도에서는 사라진다', () => {
    const trip = makeFlight(
      FlightMode.Transfer,
      barcelona,
      cityCamera('singapore')
    );
    for (const fraction of [0, 0.24, 0.48, 0.69, 0.74]) {
      const t = trip.duration * fraction;
      const opacity = shellExposure(sampleFlight(trip, t));
      const next = retargetFlight(trip, t, cityCamera('london'));
      expect(shellExposure(sampleFlight(next, 0))).toBeCloseTo(opacity, 4);
    }
    expect(shellExposure(sampleFlight(trip, trip.duration * 0.48))).toBe(1);
    expect(shellExposure(sampleFlight(trip, trip.duration * 0.82))).toBe(0);
  });

  it('세 항로 모두 상승과 순항 경계에서도 항적이 계속 가속한다', () => {
    for (const [a, b] of [
      [barcelona, cityCamera('london')],
      [barcelona, cityCamera('singapore')],
      [cityCamera('tokyo'), cityCamera('osaka')],
    ]) {
      const trip = makeFlight(FlightMode.Transfer, a, b);
      const advances = [0.08, 0.15, 0.22, 0.3, 0.35, 0.38, 0.42].map(
        p =>
          sampleFlight(trip, (p + 0.01) * trip.duration).routeTravel -
          sampleFlight(trip, p * trip.duration).routeTravel
      );
      expect(advances.slice(1).every((v, i) => v > advances[i])).toBe(true);
    }
  });
  it('도시 간 비행은 순항에서 최고 속도에 닿고 최종 접근 전에 전진과 고도 하강을 줄인다', () => {
    for (const [from, to] of [
      [cityCamera('tokyo'), cityCamera('osaka')],
      [barcelona, cityCamera('london')],
      [barcelona, cityCamera('singapore')],
    ]) {
      const flight = makeFlight(FlightMode.Transfer, from, to);
      const airborne = flight.duration * 0.845;
      const headAt = (u: number) => {
        const f = sampleFlight(flight, u * airborne);
        return routePoint(f, f.routeTravel);
      };
      const speeds = Array.from({ length: 100 }, (_, i) => {
        const a = headAt(i / 100),
          b = headAt((i + 1) / 100);
        return { ground: separation(a, b), sink: a.altitude - b.altitude };
      });
      for (const field of ['ground', 'sink'] as const) {
        const rates = speeds.map(v => v[field]);
        expect(rates.indexOf(Math.max(...rates)) / 100).toBeLessThan(
          field === 'ground' ? 0.68 : 0.78
        );
        expect(rates[90]).toBeLessThan(Math.max(...rates) / 8);
      }
      expect(headAt(1).altitude).toBeCloseTo(0, 8);
    }
  });

  it('첫 비행과 연결편에서 지도의 확대 속도가 접근 전반에 정점을 지나고 착지 전에 잦아든다', () => {
    for (const flight of [
      makeFlight(FlightMode.Wake, barcelona, barcelona),
      makeFlight(FlightMode.Transfer, cityCamera('tokyo'), cityCamera('osaka')),
      makeFlight(FlightMode.Transfer, barcelona, cityCamera('london')),
      makeFlight(FlightMode.Transfer, barcelona, cityCamera('singapore')),
    ]) {
      const wake = flight.mode === FlightMode.Wake;
      const from = wake ? DESCENT_AT : flight.duration * 0.5;
      const to = wake ? 8.02 : flight.duration * 0.845;
      const ranges = Array.from(
        { length: 101 },
        (_, i) =>
          sampleFlight(flight, from + ((to - from) * i) / 100).camera.range
      );
      const rates = ranges
        .slice(1)
        .map((range, i) => Math.log(ranges[i] / range) / ((to - from) / 100));
      const peak = Math.max(...rates);
      expect(peak).toBeLessThan(5.25);
      expect(rates.indexOf(peak)).toBeLessThan(62);
      expect(Math.max(...rates.slice(80))).toBeLessThan(peak * 0.52);
      expect(ranges.at(-1)).toBeCloseTo(flight.to.range, 6);
    }
  });

  it('마지막 수십 미터에서 기체의 활공각이 수평으로 풀리며 핀의 지표면에 닿는다', () => {
    const target = cityCamera('singapore');
    const arc = separation(barcelona, target);
    const altitude = (km: number) =>
      routePoint({ origin: barcelona, target, arc }, 1 - km / (arc * EARTH_KM))
        .altitude;
    const finalGrade = (altitude(0.6) - altitude(0.4)) / 0.2;
    expect(altitude(0.02)).toBeGreaterThan(0);
    expect(altitude(0.02) / 0.02).toBeLessThan(finalGrade / 4);
    expect(altitude(0)).toBe(0);
  });

  it('착지 시 항로가 목적지까지 밝게 이어진 상태에서 핀을 넘겨준다', () => {
    const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
    const touchdown = sampleFlight(wake, 8.02);
    expect(touchdown.routeTravel).toBeCloseTo(1);
    expect(touchdown.route).toBeGreaterThan(0.1);
    expect(touchdown.pin).toBeGreaterThan(0);
  });
  it('대륙 간 접근에서는 남은 거리만큼 시야를 확보하고 기체 바로 옆에서 핀이 열린다', () => {
    vi.stubGlobal('Path2D', CapturedPath);
    try {
      const target = cityCamera('singapore');
      const trip = makeFlight(FlightMode.Transfer, barcelona, target);
      const km = separation(barcelona, target) * EARTH_KM;
      const approach = sampleFlight(trip, trip.duration * 0.79);
      expect(approach.camera.range).toBeGreaterThan(
        km * (1 - approach.routeTravel) * 0.65
      );
      for (let p = 0.82; p <= 0.87; p += 0.002) {
        const frame = sampleFlight(trip, trip.duration * p);
        if (frame.pin < 0.03) {
          continue;
        }
        const { tip } = traceRoute(frame, 1440, 900);
        const pin = project(target, frame.camera, 1440, 900);
        expect(Math.hypot(pin.x - tip.x, pin.y - tip.y)).toBeLessThan(50);
      }
      expect(sampleFlight(trip, trip.duration * 0.845).pin).toBeGreaterThan(
        0.5
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('하강 중 도로 표현을 바꿔도 목적지의 지표 좌표를 화면 안에 유지한다', () => {
    const flight = makeFlight(FlightMode.Wake, barcelona, barcelona);
    for (const time of [6.25, 6.85, 7.26, 7.77, 8]) {
      const f = sampleFlight(flight, time);
      const p = project(barcelona, f.camera, 1440, 900);
      expect(p.visible).toBe(true);
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(1440);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(900);
    }
    const end = sampleFlight(flight, WAKE_SECONDS);
    expect(end).toMatchObject({ pin: 1, board: 1, photos: 4, roads: 1 });
  });
  it('단거리, 유럽 내, 대륙 간 순으로 고도와 시간을 늘린다', () => {
    const flights = [
      makeFlight(FlightMode.Transfer, cityCamera('tokyo'), cityCamera('osaka')),
      makeFlight(FlightMode.Transfer, barcelona, cityCamera('london')),
      makeFlight(FlightMode.Transfer, barcelona, cityCamera('singapore')),
    ];
    expect(flights[0].peak).toBeLessThan(flights[1].peak);
    expect(flights[1].peak).toBeLessThan(flights[2].peak);
    expect(flights[0].duration).toBeLessThan(flights[1].duration);
    expect(flights[1].duration).toBeLessThan(flights[2].duration);
    for (const flight of flights) {
      const f = sampleFlight(flight, flight.duration);
      expect(f.camera).toEqual(flight.to);
      expect(f.eye).toBe(1);
    }
  });

  it('대륙 간 출발에서 도시를 벗어날 때 광역 지형이 시야에 들어온다', () => {
    const trip = makeFlight(
      FlightMode.Transfer,
      barcelona,
      cityCamera('singapore')
    );
    const frame = sampleFlight(trip, 0.55);
    const km = separation(barcelona, frame.camera) * EARTH_KM;
    expect(km).toBeGreaterThan(55);
    expect(frame.camera.range).toBeGreaterThan(km);
  });
  it('하강 시 상세 지도가 보인 뒤 점과 짧은 선을 거쳐 착지 전에 실선이 된다', () => {
    const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
    const dots = sampleFlight(wake, 6.82);
    expect(streetOpacity(dots.camera.range)).toBeGreaterThan(0.5);
    expect(dots.roads).toBe(0);
    expect(sampleFlight(wake, 7.24).roads).toBe(0);
    const dashes = sampleFlight(wake, 7.5).roads;
    expect(dashes).toBeGreaterThan(0.2);
    expect(dashes).toBeLessThan(0.8);
    expect(sampleFlight(wake, 7.84).roads).toBe(1);
  });
  it('세로 화면에서 카메라가 여객기를 따라붙을 때 날개 끝이 잘리지 않는다', () => {
    vi.stubGlobal('Path2D', CapturedPath);
    try {
      const wake = makeFlight(FlightMode.Wake, barcelona, barcelona);
      for (const t of [3, 3.4, 3.6, 3.8, 4, 4.2, 4.5, 5]) {
        const frame = sampleFlight(wake, t);
        const { tip } = traceRoute(frame, 390, 844);
        const wing = wingSpan(frame, 390, 844) / 2;
        expect(tip.x - wing).toBeGreaterThan(15);
        expect(tip.x + wing).toBeLessThan(390 - 15);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('대륙 간 하강에서 실선의 마지막 정점과 빛점이 일치한다', () => {
    vi.stubGlobal('Path2D', CapturedPath);
    try {
      const trip = makeFlight(
        FlightMode.Transfer,
        barcelona,
        cityCamera('singapore')
      );
      for (const t of [3.51, 6.12, 6.29, 6.59]) {
        const { tip, traveled } = traceRoute(sampleFlight(trip, t), 1440, 900);
        expect(tip.visible).toBe(true);
        expect(traveled).toHaveProperty('lastLine', [tip.x, tip.y]);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('재선택 첫 프레임이 직전 프레임의 위치와 고도에서 시작한다', () => {
    const first = makeFlight(
      FlightMode.Transfer,
      barcelona,
      cityCamera('singapore')
    );
    const current = sampleFlight(first, first.duration * 0.36).camera;
    const next = makeFlight(FlightMode.Transfer, current, cityCamera('london'));
    const start = sampleFlight(next, 0).camera;
    for (const k of ['lon', 'lat', 'pitch', 'range', 'bearing'] as const) {
      expect(start[k]).toBeCloseTo(current[k], 7);
    }
  });

  it('순항 중 재선택하면 첫 50ms에도 이전 진행 방향과 속도가 이어진다', () => {
    const original = makeFlight(
      FlightMode.Transfer,
      barcelona,
      cityCamera('singapore')
    );
    const before = sampleFlight(original, 3.95).camera;
    const pivot = sampleFlight(original, 4).camera;
    const next = retargetFlight(original, 4, cityCamera('tokyo'));
    const after = sampleFlight(next, 0.05).camera;
    expect(after.lon).toBeGreaterThan(pivot.lon);
    expect(after.lat).toBeLessThan(pivot.lat);
    const ratio = separation(pivot, after) / separation(before, pivot);
    expect(ratio).toBeGreaterThan(0.8);
    expect(ratio).toBeLessThan(1.2);
    expect(sampleFlight(next, next.duration).camera).toEqual(
      cityCamera('tokyo')
    );
  });
});
