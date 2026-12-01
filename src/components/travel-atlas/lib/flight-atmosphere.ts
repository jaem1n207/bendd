import {
  anchorHeight,
  axisX,
  EARTH_KM,
  RAD,
  LENS,
  type Frame,
} from '@/components/travel-atlas/lib/flight';

type Brush = CanvasRenderingContext2D;

// Two depths share a vanishing point. The far bank drifts with the compass;
// the close shelf slips under a wing and drops out below the frame.
const BANKS = [
  {
    side: -0.83,
    offset: 0.1,
    pace: 0.14,
    width: 1.19,
    opacity: 0.34,
    view: 'cloud',
  },
  {
    side: 0.96,
    offset: 0.51,
    pace: 0.11,
    width: 1.13,
    opacity: 0.27,
    view: 'wisp',
  },
  {
    side: -0.69,
    offset: 0.67,
    pace: 0.24,
    width: 0.92,
    opacity: 0.6,
    view: 'wisp',
  },
] as const;

type CloudImages = Partial<Record<'cloud' | 'wisp', HTMLImageElement>>;

function horizonAt(frame: Frame, w: number, h: number) {
  const { range, pitch } = frame.camera;
  const along = range + EARTH_KM * Math.sin(pitch * RAD);
  const down = EARTH_KM * Math.cos(pitch * RAD);
  const radius = Math.asin(EARTH_KM / Math.hypot(along, down));
  const elevation = radius - Math.atan2(down, along);
  return anchorHeight(w, h, frame.camera) - (LENS / 2) * Math.tan(elevation);
}

function cloud(
  ctx: Brush,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  opacity: number,
  side: number,
  thickness = 1
) {
  const height = (width * image.naturalHeight) / image.naturalWidth;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(x, y);
  ctx.scale(side < 0 ? -1 : 1, thickness);
  ctx.drawImage(image, -width / 2, -height / 2, width, height);
  ctx.restore();
}

export function drawAir(
  ctx: Brush,
  frame: Frame,
  images: CloudImages,
  w: number,
  h: number
) {
  const { follow, airFlow, descentCloudTravel } = frame;
  const cruise = follow * (1 - Math.min(1, descentCloudTravel * 3)) ** 2;
  if (cruise < 0.005) {
    return;
  }
  // A destination-specific phase makes rewinds and paused frames deterministic.
  const seed = frame.airSeed;
  const cx = axisX(w, h, frame.camera) - w * frame.gazeX * 0.07;
  const cy = h * (horizonAt(frame, w, h) + 0.06);
  const scale = Math.max(h * 0.81, w);
  const azimuth = frame.camera.bearing * RAD;
  for (const bank of BANKS) {
    const image = images[bank.view];
    if (!image) {
      continue;
    }
    const phase = (airFlow * bank.pace + bank.offset + seed) % 1;
    const depth = 0.14 + phase * phase * 1.53;
    const drift = Math.sin(azimuth + bank.offset * 4) * 0.19;
    cloud(
      ctx,
      image,
      cx + (bank.side * depth + drift) * scale,
      cy + h * (0.07 + depth * 0.46),
      scale * bank.width * (0.25 + depth),
      cruise * Math.sin(phase * Math.PI) ** 1.25 * bank.opacity,
      bank.side,
      0.28 + 0.33 * phase
    );
  }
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
