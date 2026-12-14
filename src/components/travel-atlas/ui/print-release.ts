export const VELOCITY_WINDOW = 80;
const clamp = (p: number) => Math.max(0, Math.min(1, p));
export type Sample = { x: number; time: number };
export function releaseSpeed(samples: Sample[], end: number) {
  const first = samples[0],
    last = samples[samples.length - 1];
  if (end - last.time > VELOCITY_WINDOW || first.time === last.time) {
    return 0;
  }
  return (first.x - last.x) / (last.time - first.time);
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
  const restMs = 120 + Math.min(160, Math.abs(delta) * width * 0.72);
  // v(t) = v0 * (1 - t³). Its integral covers 3/4 of v0 * duration.
  const coastMs = toward > 0 ? (4 * Math.abs(delta)) / (3 * toward) : Infinity;
  const budget = restMs + Math.min(460, Math.max(0, toward) * width * 1000);
  const duration = Math.min(coastMs, budget);
  const tangent = velocity * duration;
  const residual = delta - tangent * 0.75;
  return {
    duration,
    at(ms: number) {
      if (duration === 0 || ms >= duration) {
        return end;
      }
      const t = clamp(ms / duration);
      // A stationary or nearly stationary hand needs a snap. Blend its remaining
      // distance with zero initial slope and acceleration to keep the handoff continuous.
      const snap = t ** 3 * (10 - 15 * t + 6 * t ** 2);
      return start + tangent * (t - t ** 4 / 4) + residual * snap;
    },
  };
}
