import {
  segment,
  smooth,
  type Frame,
} from '@/components/travel-atlas/lib/flight';

type Brush = CanvasRenderingContext2D;

// Transition from the curved shell to a local volume while the camera is
// still above both. Use continuous flight values, including on diversion.
export function shellExposure(frame: Frame) {
  const above = smooth(segment(frame.camera.range, 30, 95));
  const through = smooth(segment(frame.cloudCrossing, 0, 0.62));
  return above * frame.follow * (1 - through);
}

// Condensation separates from each engine, widens, then disperses into the air.
export function drawVapor(
  ctx: Brush,
  outlet: { x: number; y: number },
  heading: number,
  span: number,
  frame: Frame,
  side: number
) {
  const strength = frame.follow * frame.plane * (1 - frame.cloudCrossing);
  if (strength < 0.04) {
    return;
  }
  ctx.save();
  ctx.translate(outlet.x, outlet.y);
  ctx.rotate(heading + Math.PI / 2);
  const length = span * (0.45 + 0.45 * frame.follow);
  const fade = ctx.createLinearGradient(0, 0, 0, length);
  fade.addColorStop(0, 'transparent');
  fade.addColorStop(0.14, 'hsla(211,30%,81%,.14)');
  fade.addColorStop(0.37, 'hsla(216,28%,75%,.22)');
  fade.addColorStop(1, 'transparent');
  ctx.fillStyle = fade;
  for (const width of [0.055, 0.025]) {
    ctx.globalAlpha = strength * (width > 0.03 ? 0.63 : 0.84);
    ctx.beginPath();
    for (const edge of [-1, 1]) {
      for (let i = 0; i <= 12; i++) {
        const t = edge < 0 ? i / 12 : 1 - i / 12;
        const drift =
          (side * 0.03 + Math.sin(t * 5 - frame.airFlow * 1.2 + side) * 0.019) *
          t *
          t;
        const x = span * (drift + edge * width * (0.025 + t ** 1.45));
        if (i === 0 && edge < 0) {
          ctx.moveTo(x, 0);
        } else {
          ctx.lineTo(x, t * length);
        }
      }
    }
    ctx.fill();
  }
  ctx.restore();
}
