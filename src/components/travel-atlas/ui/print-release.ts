export const VELOCITY_WINDOW = 80;
export const FLICK_SPEED = 0.55;
export const DRAG_SLOP = 5;
const clamp = (p: number) => Math.max(0, Math.min(1, p));
export type Point = { x: number; y: number };
export type Sample = Point & { time: number };
export type Edges = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

export function releaseVelocity(samples: Sample[], end: number): Point {
  const last = samples[samples.length - 1];
  let first = samples[0];
  // A quick pull back can fit entirely inside the velocity window. Measure
  // from the last reversal once the new direction exceeds pointer jitter.
  for (let i = samples.length - 2; i > 0; i--) {
    const pivot = samples[i];
    const prev = samples[i - 1];
    const dx = last.x - pivot.x;
    const dy = last.y - pivot.y;
    if (
      Math.hypot(dx, dy) > DRAG_SLOP &&
      (pivot.x - prev.x) * dx + (pivot.y - prev.y) * dy < 0
    ) {
      first = pivot;
      break;
    }
  }
  const ms = last.time - first.time;
  if (end - last.time > VELOCITY_WINDOW || ms <= 0) {
    return { x: 0, y: 0 };
  }
  return { x: (last.x - first.x) / ms, y: (last.y - first.y) / ms };
}

export function project(velocity: Point, axis: Point) {
  return velocity.x * axis.x + velocity.y * axis.y;
}

// Carry the measured tangent through lift-off, then reach the stop with zero velocity.
export function releasePath(
  start: number,
  end: number,
  velocity: number,
  width: number
) {
  const delta = end - start;
  const toward = velocity * Math.sign(delta);
  const remaining = Math.abs(delta) * width;
  // v(t) = v0 * (1 - t³). Its integral covers 3/4 of v0 * duration.
  const coastMs = toward > 0 ? (4 * Math.abs(delta)) / (3 * toward) : Infinity;
  // FLICK_SPEED decides intent only. A fixed flick deadline would catapult a
  // portrait print through twice the distance in the same time as a side swipe.
  const speed = Math.max(0, toward) * width;
  const flickMs = Math.min(560, 180 * Math.max(1, remaining / 210) ** 0.72);
  const restMs = 120 + Math.min(160, remaining * 0.72);
  const coastBudget = Math.max(flickMs, restMs + Math.min(460, speed * 1000));
  const flick = clamp((speed - 0.4) / 0.48);
  const budget = coastBudget + (flickMs - coastBudget) * flick;
  // Keep the release velocity for the first few frames. At full speed this
  // covers the distance of 4/3 as much eased time, so shorten the coast.
  // When the finger lets go early, blend in the remaining travel immediately
  // rather than squeezing most of the acceleration into the final frames.
  const lead = Math.min(60 * flick, coastMs / 4) * clamp(3 - coastMs / 125);
  const duration = Math.min(coastMs - lead / 3, budget);
  const handoff = start + velocity * lead;
  const tangent = velocity * (duration - lead);
  const residual = end - handoff - tangent * 0.75;
  return {
    duration,
    at(ms: number) {
      if (duration === 0 || ms >= duration) {
        return end;
      }
      if (ms <= lead) {
        return start + velocity * Math.max(0, ms);
      }
      const t = (ms - lead) / (duration - lead);
      // A stationary or nearly stationary hand needs a snap. Blend its remaining
      // distance with zero initial slope and acceleration to keep the handoff continuous.
      const snap = t ** 3 * (10 - 15 * t + 6 * t ** 2);
      return handoff + tangent * (t - t ** 4 / 4) + residual * snap;
    },
  };
}

// Finish along the tangent at lift-off. The displacement from pointerdown
// only supplies a direction when the hand has come to rest.
export function exitPath(
  origin: Point,
  axis: Point,
  velocity: Point,
  edges: Edges
) {
  const speed = Math.hypot(velocity.x, velocity.y);
  const heading =
    speed > 0 && project(velocity, axis) >= 0
      ? { x: velocity.x / speed, y: velocity.y / speed }
      : axis;
  const { x, y } = heading;
  const distance = Math.max(
    0,
    Math.min(
      x ? ((x < 0 ? -edges.left : edges.right) - origin.x) / x : Infinity,
      y ? ((y < 0 ? -edges.top : edges.bottom) - origin.y) / y : Infinity
    )
  );
  const path = releasePath(
    0,
    1,
    project(velocity, heading) / Math.max(distance, 1),
    distance
  );
  return {
    duration: distance < 1 ? 0 : path.duration,
    at(ms: number) {
      const travel = path.at(ms) * distance;
      return { x: origin.x + x * travel, y: origin.y + y * travel };
    },
  };
}

// Critically damped snap-back. Preserve the hand's tangent and stop at the
// origin if a strong reverse flick would overshoot into the other photograph.
export function returnSpring(start: number, velocity: number) {
  const duration = 230;
  const omega = 0.038;
  const slope = velocity + omega * start;
  return {
    duration,
    at(ms: number) {
      if (ms >= duration) {
        return 0;
      }
      return Math.max(0, (start + slope * ms) * Math.exp(-omega * ms));
    },
  };
}
