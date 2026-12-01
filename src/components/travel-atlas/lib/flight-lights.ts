import type { Airliner } from '@/components/travel-atlas/lib/airliner';
import {
  clamp,
  eyeAtX,
  wingSpan,
  project,
  routePoint,
  ROUTE_TANGENT,
  RAD,
  type Frame,
} from '@/components/travel-atlas/lib/flight';

import {
  drawAir,
  drawVapor,
} from '@/components/travel-atlas/lib/flight-atmosphere';

type Brush = CanvasRenderingContext2D;
const ROUTE_SEGMENTS = 64;

function shine(brush: Brush, x: number, y: number, r: number, tones: string[]) {
  const gradient = brush.createRadialGradient(x, y, 0, x, y, r);
  tones.forEach((color, i) =>
    gradient.addColorStop(i / (tones.length - 1), color)
  );
  brush.fillStyle = gradient;
  brush.fillRect(x - r, y - r, r * 2, r * 2);
}

export interface AirlinerImages {
  jet: Airliner;
  cloud: HTMLImageElement;
  wisp: HTMLImageElement;
  deck: HTMLCanvasElement;
}

function drawEyelids(
  ctx: Brush,
  eye: number,
  w: number,
  h: number,
  eyeLine: number
) {
  ctx.fillStyle = 'hsl(223,33%,2%)';
  if (eye === 0) {
    ctx.fillRect(0, 0, w, h);
    return;
  }
  const upper = new Path2D(),
    lower = new Path2D();
  upper.moveTo(-2, -2);
  lower.moveTo(-2, h + 2);
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    const open = eyeAtX(eye, u);
    const x = u * (w + 4) - 2;
    const seam = eyeLine + h * 0.018 * (Math.sin(Math.PI * u) - 0.75);
    // The upper lid retracts first. A rounded opening trails the wing along the seam.
    const top = open * (1 + 0.2 * (1 - open));
    const bottom = open * (1 - 0.12 * (1 - open));
    upper.lineTo(x, seam * (1 - top) - top * 16 + 0.6);
    lower.lineTo(x, seam + (h - seam + 16) * bottom - 0.6);
  }
  upper.lineTo(w + 2, -2);
  lower.lineTo(w + 2, h + 2);
  ctx.save();
  ctx.shadowColor = 'hsla(225,45%,2%,.68)';
  ctx.shadowBlur = 9;
  ctx.fill(upper);
  ctx.fill(lower);
  ctx.restore();
}

export interface StreetWave {
  points: [number, number, number][];
  edges: [number, number][];
}

function streetWave(
  ctx: Brush,
  frame: Frame,
  network: StreetWave,
  w: number,
  h: number
) {
  const reach = frame.wave * 1.15;
  const visible = network.points.map(([lon, lat, time]) =>
    time < reach + 0.04 ? project({ lon, lat }, frame.camera, w, h) : null
  );
  const trail = new Path2D(),
    front = new Path2D();
  for (const [start, end] of network.edges) {
    const a = visible[start];
    if (!a || network.points[start][2] > reach) {
      continue;
    }
    const [lon, lat, stop] = network.points[end];
    const b = visible[end] ?? project({ lon, lat }, frame.camera, w, h);
    const begin = network.points[start][2];
    const ratio = clamp((reach - begin) / Math.max(0.00001, stop - begin));
    const x = a.x + (b.x - a.x) * ratio,
      y = a.y + (b.y - a.y) * ratio;
    trail.moveTo(a.x, a.y);
    trail.lineTo(x, y);
    if (stop >= reach - 0.092) {
      const tail = clamp(
        (reach - 0.092 - begin) / Math.max(0.00001, stop - begin)
      );
      front.moveTo(a.x + (b.x - a.x) * tail, a.y + (b.y - a.y) * tail);
      front.lineTo(x, y);
    }
  }
  ctx.save();
  ctx.globalAlpha = clamp((1.08 - frame.wave) * 4);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'hsla(32,100%,62%,.17)';
  ctx.stroke(trail);
  ctx.lineWidth = 3.1;
  ctx.strokeStyle = 'hsla(37,100%,74%,.66)';
  ctx.stroke(trail);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'hsl(43,100%,91%)';
  ctx.stroke(trail);
  ctx.lineWidth = 3;
  ctx.shadowBlur = 9;
  ctx.shadowColor = 'hsl(39,100%,78%)';
  ctx.strokeStyle = 'hsl(40,100%,96%)';
  ctx.stroke(front);
  ctx.restore();
}

function projectAircraft(frame: Frame, w: number, h: number) {
  const head = frame.routeTravel;
  const headPoint = routePoint(frame, head);
  const tip = project(headPoint, frame.camera, w, h, headPoint.altitude);
  const before = head >= 1;
  const next = routePoint(
    frame,
    before ? head - ROUTE_TANGENT : Math.min(1, head + ROUTE_TANGENT)
  );
  // Heading follows the ground track. Vertical speed alone cannot turn the nose.
  const nearby = project(next, frame.camera, w, h, headPoint.altitude);
  const direction = before ? -1 : 1;
  const heading = Math.atan2(
    (nearby.y - tip.y) * direction,
    (nearby.x - tip.x) * direction
  );
  return { tip, heading };
}

export function traceRoute(
  frame: Frame,
  w: number,
  h: number,
  aircraft = projectAircraft(frame, w, h)
) {
  const track = new Path2D();
  const traveled = new Path2D();
  const head = frame.routeTravel;
  const { tip } = aircraft;
  const insertBefore = Math.ceil(head * ROUTE_SEGMENTS);
  let connected = false;

  function projectAt(t: number) {
    const point = routePoint(frame, t);
    return project(point, frame.camera, w, h, point.altitude);
  }
  function append(point: ReturnType<typeof project>, t: number) {
    if (point.visible) {
      const op = connected ? 'lineTo' : 'moveTo';
      track[op](point.x, point.y);
      if (t <= head) {
        traveled[op](point.x, point.y);
      }
    }
    connected = point.visible;
  }
  for (let i = 0; i <= ROUTE_SEGMENTS; i++) {
    const t = i / ROUTE_SEGMENTS;
    if (i === insertBefore) {
      // At city scale a single globe segment can extend behind the camera.
      // Clip it to the visible side before drawing the line to the aircraft.
      if (!connected && tip.visible && i > 0) {
        let hidden = (i - 1) / ROUTE_SEGMENTS,
          visible = head;
        let edge = tip;
        for (let j = 0; j < 8; j++) {
          const mid = (hidden + visible) / 2;
          const point = projectAt(mid);
          if (point.visible) {
            visible = mid;
            edge = point;
          } else {
            hidden = mid;
          }
        }
        append(edge, visible);
      }
      append(tip, head);
    }
    if (t !== head) {
      append(projectAt(t), t);
    }
  }
  return { track, traveled, ...aircraft };
}

function flightView(frame: Frame, heading: number) {
  const elevation = frame.camera.pitch * RAD;
  const yaw = Math.atan2(
    Math.cos(heading) * Math.sin(elevation),
    -Math.sin(heading)
  );
  return { yaw, elevation, bank: frame.bank * RAD };
}

export function drawLights(
  canvas: HTMLCanvasElement,
  frame: Frame,
  w: number,
  h: number,
  ratio: number,
  labels: { from: string; to: string },
  images: Partial<AirlinerImages>,
  network?: StreetWave
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  const pw = Math.round(w * ratio),
    ph = Math.round(h * ratio);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const airborne = frame.route > 0.005 || frame.plane > 0;
  const aircraft = airborne ? projectAircraft(frame, w, h) : undefined;
  if (frame.route > 0.005 && aircraft) {
    const { track, traveled, tip } = traceRoute(frame, w, h, aircraft);
    ctx.save();
    ctx.globalAlpha = frame.route;
    ctx.lineWidth = 0.85;
    ctx.setLineDash([1.2, 6]);
    ctx.strokeStyle = 'hsla(40,51%,77%,' + (0.49 - frame.follow * 0.36) + ')';
    ctx.stroke(track);
    ctx.setLineDash([]);
    ctx.globalAlpha = frame.route * (1 - 0.64 * frame.follow);
    ctx.lineWidth = 1.5;
    ctx.shadowBlur = 5;
    ctx.shadowColor = 'hsl(33,100%,62%)';
    ctx.strokeStyle = 'hsl(39,100%,81%)';
    ctx.stroke(traveled);
    ctx.shadowBlur = 0;
    if (tip.visible) {
      ctx.globalAlpha = Math.max(frame.route, frame.plane * 0.75);
      shine(ctx, tip.x, tip.y, 8, [
        'hsl(44,100%,95%)',
        'hsla(37,100%,68%,.6)',
        'transparent',
      ]);
    }
    ctx.globalAlpha = frame.route * (1 - frame.follow) ** 2;
    ctx.font = '600 12px ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    for (const [point, code] of [
      [frame.origin, labels.from],
      [frame.target, labels.to],
    ] as const) {
      const p = project(point, frame.camera, w, h);
      if (!code || !p.visible) {
        continue;
      }
      ctx.fillStyle = 'hsl(38,98%,81%)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'hsla(217,38%,8%,.88)';
      ctx.lineWidth = 3;
      ctx.strokeText(code, p.x + 8, p.y - 6);
      ctx.fillText(code, p.x + 8, p.y - 6);
    }
    ctx.restore();
  }
  if (airborne) {
    drawAir(ctx, frame, images, w, h);
  }
  if (frame.wave >= 0) {
    if (network) {
      streetWave(ctx, frame, network, w, h);
    }
    const p = project(frame.origin, frame.camera, w, h);
    const size = 12 + 24 * (1 - frame.wave);
    shine(ctx, p.x, p.y, size, [
      'hsla(44,100%,94%,.95)',
      'hsla(35,100%,74%,.32)',
      'transparent',
    ]);
  }
  if (frame.eye < 1) {
    drawEyelids(ctx, frame.eye, w, h, aircraft?.tip.y ?? h * 0.52);
  }
  if (aircraft) {
    const { tip, heading } = aircraft;
    const deck = frame.cloudCrossing > 0.001 ? images.deck : undefined;
    const half = (deck?.width ?? 0) / 2;
    if (deck) {
      ctx.drawImage(deck, 0, 0, half, deck.height, 0, 0, w, h);
    }
    const jet = images.jet;
    if (tip.visible && frame.plane > 0 && jet) {
      const span = wingSpan(frame, w, h);
      const size = span * 1.29;
      const pose = flightView(frame, heading);
      const image = jet.render(
        span,
        ratio,
        pose.yaw,
        pose.elevation,
        pose.bank,
        frame.camera.bearing,
        frame.eye
      );
      ctx.save();
      ctx.globalAlpha = frame.plane * (1 - 0.96 * frame.approach);
      ctx.translate(tip.x, tip.y);
      for (const side of [-1, 1]) {
        drawVapor(ctx, jet.outlet(side, size), heading, span, frame, side);
      }
      ctx.drawImage(image, -size / 2, -size / 2, size, size);
      ctx.restore();
      if (frame.approach > 0 && frame.plane > 0) {
        ctx.save();
        ctx.globalAlpha = frame.approach * frame.route;
        shine(ctx, tip.x, tip.y, 6 + frame.approach * 9, [
          'hsla(44,100%,90%,.95)',
          'hsla(32,93%,67%,.34)',
          'transparent',
        ]);
        ctx.restore();
      }
    }
    if (deck) {
      ctx.drawImage(deck, half, 0, half, deck.height, 0, 0, w, h);
    }
  }
}
