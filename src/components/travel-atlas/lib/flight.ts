import opening from '@/components/travel-atlas/model/opening.json';
import { flightBaseline } from '@/lib/flight-framing';

export interface Position {
  lon: number;
  lat: number;
}

export interface Camera extends Position {
  range: number;
  pitch: number;
  bearing: number;
  framing: number;
  trim: number;
  lateral: number;
  panX: number;
}

export enum FlightMode {
  Wake = 'wake',
  Transfer = 'transfer',
  Arrived = 'arrived',
}

export interface Flight {
  mode: FlightMode;
  from: Camera;
  to: Camera;
  duration: number;
  peak: number;
  turn?: TurnArc;
  lead?: Camera;
  levelTime?: number;
  diversion?: Diversion;
  wakeAt?: number;
  afterglow?: { time: number; age: number };
  boarding?: { pan: readonly FlightKnot[]; trim: number };
  trail?: TrailLeg[];
}

interface Diversion {
  origin: Position;
  offset: Look;
  drift: Look;
  altitude: number;
  grade: number;
  speed: number;
  airtime: number;
  plane: number;
  trail: number;
  follow: number;
  tracking: number;
  flow: number;
  seed: number;
  cloud: number;
  cloudBearing: number;
  cloudTravel: number;
  cloudSpeed: number;
  approach: number;
  bank: number;
}

interface TurnArc {
  entry: Position;
  runIn: number;
  center: Position;
  exit: Position;
  azimuth: number;
  radius: number;
  sweep: number;
  curved: number;
  length: number;
  course: number;
}

export interface RouteGeometry {
  origin: Position;
  target: Position;
  arc: number;
  entryAltitude?: number;
  turn?: TurnArc;
  diversion?: Diversion;
}

interface TrailLeg extends RouteGeometry {
  opacity: number;
  end: number;
  age: number;
}

const AFTERGLOW_SECONDS = 0.55;
export const TRAIL_SECONDS = 0.85;
const MAX_FRAME_SECONDS = 1 / 20;
export function flightStep(seconds: number) {
  return Math.min(seconds, MAX_FRAME_SECONDS);
}

export const EARTH_KM = 6371;
export const RAD = Math.PI / 180;
export const LENS = 1 / Math.tan(25 * RAD);
export const WAKE_SECONDS = 11.4;
export const IGNITION_AT = 1.43;
const PASS_END = 0.56;
const EYE_OPEN = 1.32;
const FOCUS_CLEAR = 1.84;
const COAST_ALTITUDE_KM = 0.64;
const WAKE_CHASE_AT = 4.32;
const PASS_ANGLE = 88;
export const DESCENT_AT = 5.58;
const TOUCHDOWN = 8.02;
const AIRLINER_SPAN = 278;
const CHASE_FRAMING = 0.12;
const CHASE_PITCH = 16;
const RETURN_BEARING_AT = 0.625;
const AIRBORNE = 0.845;
const CHASE_AT = 0.38;
const TOP_OF_DESCENT = 0.535;
export const ROUTE_TANGENT = 0.000001;
export const DEPARTURE = { lon: opening.pin[0], lat: opening.pin[1] };
const STRAIGHT_AHEAD = { x: 0, y: 0 };
export type Look = typeof STRAIGHT_AHEAD;
export const clamp = (n: number) => Math.max(0, Math.min(1, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const logMix = (a: number, b: number, t: number) =>
  Math.exp(mix(Math.log(a), Math.log(b), t));
export const segment = (t: number, a: number, b: number) =>
  clamp((t - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const easeOut = (t: number) => 1 - (1 - t) ** 3;
const DOTTED_RANGE_KM = 10.6;
const SOLID_RANGE_KM = 7;
const FINAL_LEG = 0.25;
const GLIDE_GRADE = Math.tan(3 * RAD);
const FLARE_KM = 0.38;
const TURN_SECONDS = 0.6;
const VELOCITY_SAMPLE = 1 / 120;
const PAN_SPAN = 0.17;

// Each knot is [time, position, velocity in that time unit]. Adjacent cubic Béziers
// share a tangent; their time handles are one third of the way across each span.
type FlightKnot = readonly [time: number, position: number, velocity: number];
const GROUND_TRACK: readonly FlightKnot[] = [
  [0, 0, 0],
  [0.04, 0.00081, 0.043],
  [0.084, 0.0056, 0.207],
  [0.27, 0.089, 0.66],
  [0.5, 0.548, 2.65],
  [0.67, 0.925, 0.83],
  [0.78, 0.99, 0.18],
  [0.9, 0.99935, 0.016],
  [1, 1, 0],
];
const COAST_APPROACH: readonly FlightKnot[] = [
  [0, 0, 3.06],
  [0.42, 0.88, 0.78],
  [0.68, 0.988, 0.1],
  [1, 1, 0],
];
// Seconds, fraction of the frame width, widths per second. Once the jet
// reaches the right shoulder, ease it into the rear view in one pass.
const PASS_PAN: readonly FlightKnot[] = [
  [0, -0.465, 1.56],
  [0.27, -0.035, 1.52],
  [PASS_END, 0.196, 0.39],
  [0.86, 0.245, 0],
  [WAKE_CHASE_AT, 0.034, -0.032],
  [DESCENT_AT, 0.0075, -0.012],
  [6.8, 0, 0],
];
const COAST_DEPARTURE: readonly FlightKnot[] = [
  [0, 0.004, 0.018],
  [PASS_END, 0.012, 0.009],
  [1.4, 0.016, 0.0038],
  [2.72, 0.028, 0.027],
  [DESCENT_AT, 0.69, (0.31 * COAST_APPROACH[0][2]) / (TOUCHDOWN - DESCENT_AT)],
];
// Optical distance is logarithmic. Ease across the first city blocks before
// the ground track accelerates, then coast into the rear view.
const CLIMB_ZOOM: readonly FlightKnot[] = [
  [0, 0, 0],
  [0.08, 0.092, 1.73],
  [0.32, 0.5, 1.55],
  [0.63, 0.847, 0.72],
  [1, 1, 0],
];
const ORBIT_CLIMB: readonly FlightKnot[] = [
  [0, 0, 0],
  [0.015, 0.02055, 2.74],
  [0.18, 0.47265, 2.74],
  [0.4, 0.82, 0.8],
  [0.67, 0.95, 0.3],
  [1, 1, 0],
];
const GLIDE_ZOOM: readonly FlightKnot[] = [
  [0, 0, 0],
  [0.22, 0.21, 1.45],
  [0.53, 0.66, 1.42],
  [0.75, 0.91, 0.72],
  [1, 1, 0],
];
const ZOOM_PEAK_SLOPE = 1.47;
const MAX_LOG_ZOOM_RATE = 5;

function bezierAt(t: number, a: number, b: number, c: number, d: number) {
  const s = 1 - t;
  return s * s * (s * a + 3 * t * b) + t * t * (3 * s * c + t * d);
}

function flightCurve(t: number, knots: readonly FlightKnot[]) {
  let start = knots[0];
  for (let i = 1; i < knots.length; i++) {
    const end = knots[i];
    if (t <= end[0]) {
      const handle = (end[0] - start[0]) / 3;
      return bezierAt(
        segment(t, start[0], end[0]),
        start[1],
        start[1] + start[2] * handle,
        end[1] - end[2] * handle,
        end[1]
      );
    }
    start = end;
  }
  return start[1];
}

export function streetOpacity(range: number) {
  return 1 - smooth(segment(range, 48, 108));
}

export function separation(a: Position, b: Position) {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * Math.asin(Math.sqrt(clamp(h)));
}

export function greatCircle(a: Position, b: Position, t: number): Position {
  const angle = separation(a, b);
  if (angle < 0.000001) {
    return { lon: mix(a.lon, b.lon, t), lat: mix(a.lat, b.lat, t) };
  }
  const weightA = Math.sin((1 - t) * angle) / Math.sin(angle);
  const weightB = Math.sin(t * angle) / Math.sin(angle);
  const x =
    weightA * Math.cos(a.lat * RAD) * Math.cos(a.lon * RAD) +
    weightB * Math.cos(b.lat * RAD) * Math.cos(b.lon * RAD);
  const y =
    weightA * Math.cos(a.lat * RAD) * Math.sin(a.lon * RAD) +
    weightB * Math.cos(b.lat * RAD) * Math.sin(b.lon * RAD);
  const z = weightA * Math.sin(a.lat * RAD) + weightB * Math.sin(b.lat * RAD);
  return {
    lon: Math.atan2(y, x) / RAD,
    lat: Math.atan2(z, Math.hypot(x, y)) / RAD,
  };
}

export function landing(lon: number, lat: number): Camera {
  return {
    lon,
    lat,
    range: 6.6,
    pitch: 42,
    bearing: 27,
    framing: 0,
    trim: 0,
    lateral: 0,
    panX: 0,
  };
}

function transferSeconds(km: number) {
  return 3.2 + 4.65 * Math.sqrt(Math.min(1, km / 11000));
}

export function makeFlight(mode: FlightMode, from: Camera, to: Camera): Flight {
  const arc = separation(from, to);
  const km = arc * EARTH_KM;
  const course = courseAt(from, to);
  const turn = turnTowards(from.bearing, course, 1) - from.bearing;
  const duration =
    mode === FlightMode.Wake
      ? WAKE_SECONDS
      : mode === FlightMode.Arrived
        ? 0
        : transferSeconds(km);
  return {
    mode,
    from,
    to,
    duration,
    peak: Math.max(
      from.range,
      to.range,
      km * mix(1.32, 0.78, smooth(segment(km, 1300, 5500)))
    ),
    turn:
      mode === FlightMode.Transfer
        ? makeTurnArc(from, to, course - 32 * Math.tanh(turn / 32), arc * 0.16)
        : undefined,
  };
}

function blendCamera(a: Camera, b: Camera, t: number): Camera {
  return {
    ...greatCircle(a, b, t),
    range: logMix(a.range, b.range, t),
    pitch: mix(a.pitch, b.pitch, t),
    bearing: turnTowards(a.bearing, b.bearing, t),
    framing: mix(a.framing, b.framing, t),
    trim: mix(a.trim, b.trim, t),
    lateral: mix(a.lateral, b.lateral, t),
    panX: mix(a.panX, b.panX, t),
  };
}

export function retargetFlight(
  flight: Flight,
  at: number,
  to: Camera,
  look = STRAIGHT_AHEAD
): Flight {
  const current = sampleFlight(flight, at, look);
  const from = current.camera;
  const next = makeFlight(FlightMode.Transfer, from, to);
  if (at >= flight.duration) {
    return next;
  }
  // Detached route geometry lets rapid diversions keep only still-visible legs.
  next.trail = flight.trail
    ?.map(leg => ({ ...leg, age: leg.age + at }))
    .filter(leg => leg.age < TRAIL_SECONDS);
  if (current.route > 0.005 && current.routeTravel > 0) {
    (next.trail ??= []).push({
      origin: current.origin,
      target: current.target,
      arc: current.arc,
      entryAltitude: current.entryAltitude,
      turn: current.turn,
      diversion: current.diversion,
      opacity: current.route,
      end: current.routeTravel,
      age: 0,
    });
  }
  if (current.aurora) {
    next.afterglow = { time: current.aurora.time, age: current.aurora.age };
  }
  if (current.clarity < 1) {
    next.wakeAt = (flight.wakeAt ?? 0) + at;
  }

  const dt = Math.min(at, VELOCITY_SAMPLE);
  const previous = dt > 0 ? sampleFlight(flight, at - dt, look) : current;
  if (current.plane > 0) {
    const point = routePoint(current, current.routeTravel);
    const arrived = current.routeTravel >= 1;
    const near = routePoint(
      current,
      arrived
        ? 1 - ROUTE_TANGENT
        : Math.min(1, current.routeTravel + ROUTE_TANGENT)
    );
    const [a, b] = arrived ? [near, point] : [point, near];
    const past = routePoint(previous, previous.routeTravel);
    const offset = groundOffset(point, from);
    const priorOffset = groundOffset(past, previous.camera);
    const course = courseAt(a, b);
    const outbound = turnTowards(course, courseAt(point, to), 1);
    const turnAngle = Math.abs(outbound - course) / 180;
    // A mid-air U-turn needs more room than a minor change of destination.
    const turnSeconds = 1.85 * turnAngle ** 2;
    next.duration += turnSeconds;
    const airtime = next.duration * AIRBORNE;
    next.diversion = {
      airtime,
      origin: point,
      offset,
      drift:
        dt > 0
          ? {
              x: (offset.x - priorOffset.x) / dt,
              y: (offset.y - priorOffset.y) / dt,
            }
          : flight.diversion?.drift ?? STRAIGHT_AHEAD,
      altitude: point.altitude,
      grade: (b.altitude - a.altitude) / Math.max(1e-12, separation(a, b)),
      speed:
        dt > 0 ? separation(past, point) / dt : flight.diversion?.speed ?? 0,
      plane: current.plane,
      trail: current.route,
      bank: current.bank,
      approach: current.approach,
      follow: current.follow,
      tracking: current.tracking,
      flow: current.airFlow,
      seed: current.airSeed,
      cloud: current.cloudCrossing,
      cloudBearing: current.cloudBearing,
      cloudTravel: current.descentCloudTravel,
      cloudSpeed:
        dt > 0
          ? Math.max(
              0,
              (current.descentCloudTravel - previous.descentCloudTravel) / dt
            )
          : flight.diversion?.cloudSpeed ?? 0,
    };
    const arc = separation(point, to);
    const turnTime = Math.min(airtime * 0.83, 1.17 + 2.85 * turnAngle);
    const distance =
      arc * divertedTravel(next.diversion, arc, turnTime / airtime);
    next.turn = makeTurnArc(
      point,
      to,
      course,
      distance / Math.max(0.24, turnAngle * Math.PI),
      next.diversion.speed
    );
    if (next.turn) {
      // A close destination can require a long turn at the incoming speed.
      next.duration = Math.max(
        next.duration,
        transferSeconds(next.turn.length * EARTH_KM) + turnSeconds
      );
      next.diversion.airtime = next.duration * AIRBORNE;
    }
  }
  // A cubic ease-out starts at 3× average speed. Match the incoming camera velocity.
  const lead =
    dt > 0
      ? blendCamera(previous.camera, from, 1 + TURN_SECONDS / (3 * dt))
      : flight.lead && { ...flight.lead };
  if (lead) {
    if (dt > 0) {
      // Level the lens sooner than its horizontal momentum when redirecting a steep approach.
      const coast =
        1 /
        Math.max(
          1,
          Math.abs(Math.log(lead.range / from.range)) / 0.07,
          Math.abs(lead.pitch - from.pitch) / 1.25,
          Math.abs(lead.framing - from.framing) / 0.008
        );
      next.levelTime = TURN_SECONDS * coast;
      lead.range = logMix(from.range, lead.range, coast);
      lead.pitch = mix(from.pitch, lead.pitch, coast);
      lead.framing = mix(from.framing, lead.framing, coast);
    } else {
      next.levelTime = flight.levelTime;
    }
    next.lead = lead;
    next.peak = Math.max(next.peak, lead.range);
  }
  return next;
}

function coastCamera(flight: Flight, t: number) {
  const { from, lead } = flight;
  if (!lead || t >= TURN_SECONDS) {
    return lead ?? from;
  }
  const camera = blendCamera(from, lead, easeOut(t / TURN_SECONDS));
  const level = easeOut(segment(t, 0, flight.levelTime ?? TURN_SECONDS));
  camera.range = logMix(from.range, lead.range, level);
  camera.pitch = mix(from.pitch, lead.pitch, level);
  camera.framing = mix(from.framing, lead.framing, level);
  return camera;
}

function travelFraction(u: number) {
  return flightCurve(u, GROUND_TRACK);
}

const SQUINT = 0.1;

export function eyeAtX(eye: number, x: number) {
  const slit = SQUINT * (0.12 + 0.88 * (1 - (2 * x - 1) ** 2));
  if (eye <= SQUINT) {
    return slit * smooth(segment(eye / SQUINT, x * 0.82, x * 0.82 + 0.18));
  }
  const open = segment(eye, SQUINT, 1);
  return mix(slit, 1, open ** (1 + 0.44 * (2 * x - 1) ** 2));
}

function turnTowards(from: number, to: number, amount: number) {
  const shortest = ((((to - from + 540) % 360) + 360) % 360) - 180;
  return from + shortest * amount;
}

function courseAt(point: Position, target: Position) {
  const delta = (target.lon - point.lon) * RAD;
  const lat = point.lat * RAD,
    end = target.lat * RAD;
  return (
    Math.atan2(
      Math.sin(delta) * Math.cos(end),
      Math.cos(lat) * Math.sin(end) -
        Math.sin(lat) * Math.cos(end) * Math.cos(delta)
    ) / RAD
  );
}

function stepAlong(
  start: Position,
  course: number,
  distance: number
): Position {
  const bearing = course * RAD,
    lat = start.lat * RAD;
  const sinLat =
    Math.sin(lat) * Math.cos(distance) +
    Math.cos(lat) * Math.sin(distance) * Math.cos(bearing);
  return {
    lat: Math.asin(Math.min(1, Math.max(-1, sinLat))) / RAD,
    lon:
      start.lon +
      Math.atan2(
        Math.sin(bearing) * Math.sin(distance) * Math.cos(lat),
        Math.cos(distance) - Math.sin(lat) * sinLat
      ) /
        RAD,
  };
}

// A small circle on the globe meets the outgoing great circle at a right
// angle to its radius. The jet can roll out on course without a reverse turn.
function makeTurnArc(
  origin: Position,
  target: Position,
  course: number,
  desiredRadius: number,
  speed = 0
): TurnArc | undefined {
  const arc = separation(origin, target);
  const angle = turnTowards(course, courseAt(origin, target), 1) - course;
  if (arc < 1e-7 || Math.abs(angle) < 1e-5) {
    return;
  }
  // When a fast jet is abeam of a nearby destination, fly through before turning.
  // An immediate intercept there would demand an arbitrarily small turning radius.
  const minimumRadius = speed * TURN_SECONDS;
  const runIn =
    Math.max(0, 2.8 * minimumRadius - arc) *
    smooth(segment(Math.abs(angle), 20, 75));
  const entry = runIn ? stepAlong(origin, course, runIn) : origin;
  const inbound = runIn ? courseAt(entry, origin) + 180 : course;
  const side = Math.sign(
    turnTowards(inbound, courseAt(entry, target), 1) - inbound
  );
  const radius = Math.min(
    Math.max(desiredRadius, minimumRadius),
    separation(entry, target) * 0.36,
    0.43
  );
  const center = stepAlong(entry, inbound + side * 90, radius);
  const azimuth = courseAt(center, entry);
  const tangent =
    Math.acos(
      Math.max(
        -1,
        Math.min(1, Math.tan(radius) / Math.tan(separation(center, target)))
      )
    ) / RAD;
  const exitBearing = courseAt(center, target) - side * tangent;
  const sweep = side * ((((side * (exitBearing - azimuth)) % 360) + 360) % 360);
  const exit = stepAlong(center, exitBearing, radius);
  const curved = Math.abs(sweep) * RAD * Math.sin(radius);
  if (curved < 1e-10) {
    return;
  }
  return {
    entry,
    runIn,
    center,
    exit,
    azimuth,
    radius,
    sweep,
    curved,
    length: runIn + curved + separation(exit, target),
    course,
  };
}

function groundOffset(point: Position, lens: Position): Look {
  const distance = separation(point, lens);
  const direction = courseAt(point, lens) * RAD;
  return {
    x: distance * Math.sin(direction),
    y: distance * Math.cos(direction),
  };
}

function divertedFocus(head: Position, diversion: Diversion, t: number) {
  // A critically damped offset carries the camera's velocity relative to the aircraft.
  // Following the moving head also keeps it in frame when turning close to the ground.
  const decay = 3 / TURN_SECONDS;
  const weight = Math.exp(-decay * t);
  const x =
    (diversion.offset.x * (1 + decay * t) + diversion.drift.x * t) * weight;
  const y =
    (diversion.offset.y * (1 + decay * t) + diversion.drift.y * t) * weight;
  return stepAlong(head, Math.atan2(x, y) / RAD, Math.hypot(x, y));
}

function divertedTravel(turn: Diversion, arc: number, u: number) {
  const cruise = travelFraction(u);
  if (turn.speed <= 0 || arc <= 0) {
    return cruise;
  }
  const rate = turn.speed / arc;
  const reach = Math.min(0.28, rate * TURN_SECONDS);
  return mix(
    cruise,
    1,
    -reach * Math.expm1((-rate * u * turn.airtime) / reach)
  );
}

function flightAltitude(
  distance: number,
  cruise: number,
  groundKm: number,
  seconds: number,
  entryAltitude: number,
  turn?: Diversion
) {
  const lift = smooth(segment(distance, 0, 0.18));
  const toGo = 1 - distance;
  const flareKm = Math.min(FLARE_KM, groundKm * FINAL_LEG);
  const flare = flareKm > 0 ? segment(toGo * groundKm, 0, flareKm) : 1;
  // Within the flare, distance follows 2u² − u³: level at contact, tangent to the glide on entry.
  const remaining = segment(toGo, 0, FINAL_LEG) * flare * (2 - flare);
  // A longer route can still be tens of kilometres from the runway at 99%.
  // Match the final glide to ground distance, and round its entry into level flight.
  const slope = Math.max(
    1,
    (groundKm * FINAL_LEG * GLIDE_GRADE) / (2 * Math.max(cruise, 0.001))
  );
  const glide = (remaining * slope) / (1 + (slope - 1) * remaining);
  const approach = glide * (2 - glide);
  if (!turn) {
    return mix(entryAltitude, cruise, lift) * approach;
  }
  // Carry vertical velocity into a diversion, then level off before the new climb.
  const rate = turn.grade * turn.speed;
  const ceiling = Math.max(cruise, turn.altitude);
  const room = rate < 0 ? turn.altitude : ceiling - turn.altitude;
  const coast = rate === 0 ? 0 : Math.min(0.18, (room * 0.1) / Math.abs(rate));
  const carry = coast > 0 ? -rate * coast * Math.expm1(-seconds / coast) : 0;
  return mix(turn.altitude + carry, ceiling, lift) * approach;
}

export function routePoint(route: RouteGeometry, t: number) {
  const { origin, target, arc, diversion, turn } = route;
  const height = Math.min(11, arc * EARTH_KM * 0.026);
  const distance = diversion
    ? divertedTravel(diversion, turn?.length ?? arc, t)
    : t;
  const altitude = flightAltitude(
    distance,
    height,
    (turn?.length ?? arc) * EARTH_KM,
    t * (diversion?.airtime ?? 0),
    route.entryAltitude ?? 0,
    diversion
  );
  if (!turn || distance === 0) {
    return { ...greatCircle(origin, target, distance), altitude };
  }
  const traveled = distance * turn.length - turn.runIn;
  if (traveled < 0) {
    return {
      ...greatCircle(origin, turn.entry, (distance * turn.length) / turn.runIn),
      altitude,
    };
  }
  const position =
    traveled < turn.curved
      ? stepAlong(
          turn.center,
          turn.azimuth + (turn.sweep * traveled) / turn.curved,
          turn.radius
        )
      : greatCircle(
          turn.exit,
          target,
          (traveled - turn.curved) / (turn.length - turn.runIn - turn.curved)
        );
  return { ...position, altitude };
}

// Bearing of a chord at its *arrival* point. On a straight great circle all
// lookbacks agree, even when the local compass heading changes with latitude.
function wakeBearing(
  path: RouteGeometry,
  head: Position,
  past: number,
  reference: number
) {
  const behind = routePoint(path, past);
  if (separation(head, behind) < 1e-9) {
    return reference;
  }
  return turnTowards(reference, courseAt(head, behind) + 180, 1);
}

// Wide turns start after rear-view cruise. Integrated smoothstep ramps leave
// most of the alignment at a steady speed, including during the optical zoom.
const MAX_MAP_YAW = 100;
function mapAlignment(p: number, duration: number, alignment: number) {
  if (1.5 * alignment <= MAX_MAP_YAW * duration * (0.88 - RETURN_BEARING_AT)) {
    return smooth(segment(p, RETURN_BEARING_AT, 0.88));
  }
  const ramp = 0.12;
  const alignSeconds = alignment / (MAX_MAP_YAW * (1 - ramp));
  const alignEnd = Math.max(
    0.88,
    Math.min(0.9, 0.52 + alignSeconds / duration)
  );
  const alignStart = Math.max(
    0.52,
    Math.min(RETURN_BEARING_AT, alignEnd - alignSeconds / duration)
  );
  const t = segment(p, alignStart, alignEnd);
  const edge = Math.min(t, 1 - t);
  const u = edge / ramp;
  const sweptFraction =
    (edge < ramp ? ramp * u ** 3 * (1 - u / 2) : edge - ramp / 2) / (1 - ramp);
  return t < 0.5 ? sweptFraction : 1 - sweptFraction;
}

function chaseTurn(
  flight: Flight,
  path: RouteGeometry,
  head: Position,
  departure: Camera,
  seconds: number
) {
  const { duration, from, to, diversion, turn } = flight;
  const p = seconds / duration;
  const progressAt = (time: number) => {
    const u = clamp(time / (duration * AIRBORNE));
    return diversion ? u : travelFraction(u);
  };
  const progress = progressAt(seconds);
  const entry = turn?.course ?? courseAt(path.origin, to);
  const start = turnTowards(from.bearing, entry, 1);
  const distance = diversion
    ? divertedTravel(diversion, turn?.length ?? path.arc, progress)
    : progress;
  const swept = turn
    ? turn.sweep * clamp((distance * turn.length - turn.runIn) / turn.curved)
    : 0;
  const reference = start + swept;
  const nose = wakeBearing(
    path,
    head,
    Math.max(0, progress - ROUTE_TANGENT),
    reference
  );
  const aft = wakeBearing(path, head, progressAt(seconds - 0.5), nose);
  const shoulder = wakeBearing(path, head, progressAt(seconds - 1.35), nose);
  const catchUp = TURN_SECONDS + (0.85 * Math.abs(start - from.bearing)) / 160;
  const yaw = diversion
    ? smooth(segment(seconds, 0, catchUp))
    : smooth(segment(p, 0.035, 0.46));
  const sightline = mix(
    departure.bearing,
    shoulder,
    diversion ? yaw : smooth(segment(p, 0.16, 0.72))
  );
  const offset = PAN_SPAN * Math.tanh((nose - sightline) / 28);
  const pan = diversion ? yaw : smooth(segment(p, 0.025, 0.24));

  const finalCourse = turnTowards(
    start + (turn?.sweep ?? 0),
    courseAt(to, turn?.exit ?? path.origin) + 180,
    1
  );
  const arrivalBearing = turnTowards(finalCourse, to.bearing, 1);
  const release = mapAlignment(
    p,
    duration,
    Math.abs(arrivalBearing - finalCourse)
  );
  return {
    bearing: mix(mix(departure.bearing, aft, yaw), arrivalBearing, release),
    lateral: mix(mix(departure.lateral, offset, pan), to.lateral, release),
    panX: mix(departure.panX, 0, yaw),
  };
}

export function sampleFlight(
  flight: Flight,
  seconds: number,
  look = STRAIGHT_AHEAD
) {
  const { mode, from, to, duration, peak } = flight;
  let camera = to;
  let bank = 0,
    approachLight = 0;
  const time = (flight.afterglow?.time ?? 0) + seconds;
  const age = flight.afterglow ? flight.afterglow.age + seconds : 0;
  const aurora =
    (mode === FlightMode.Wake || flight.afterglow) &&
    time >= IGNITION_AT &&
    time < DESCENT_AT &&
    age < AFTERGLOW_SECONDS
      ? { time, age, gain: 1 - smooth(age / AFTERGLOW_SECONDS) }
      : undefined;
  const wakeTime =
    mode === FlightMode.Wake
      ? seconds
      : (flight.wakeAt ?? FOCUS_CLEAR) + seconds;
  const eye =
    wakeTime < PASS_END
      ? SQUINT * segment(wakeTime, 0.055, PASS_END)
      : mix(SQUINT, 1, smooth(segment(wakeTime, PASS_END, EYE_OPEN)));
  const clarity = smooth(segment(wakeTime, EYE_OPEN, FOCUS_CLEAR));
  const entryAltitude = mode === FlightMode.Wake ? COAST_ALTITUDE_KM : 0;
  let roads = 1,
    wave = -1,
    pin = 1,
    board = 1,
    photos = 4;
  let route = 0;
  let routeTravel = 0;
  let plane = 0,
    steer = 0;
  let follow = 0,
    tracking = 0,
    cloudCrossing = 0,
    descentCloudTravel = 0;
  let origin: Position = from;
  if (mode === FlightMode.Wake) {
    const t = seconds;
    const approach = segment(t, DESCENT_AT, TOUCHDOWN);
    const descent = flightCurve(approach, GLIDE_ZOOM);
    const climbRange = logMix(8.5, 680, smooth(segment(t, FOCUS_CLEAR, 4.65)));
    const coastRange =
      climbRange <= 120
        ? climbRange
        : 120 - 118 * Math.expm1(-(climbRange - 120) / 118);
    const range = logMix(coastRange, to.range, descent);
    approachLight = smooth(segment(t, 6.89, 7.99));
    const remaining = 1 - flightCurve(approach, COAST_APPROACH);
    routeTravel =
      t < DESCENT_AT ? flightCurve(t, COAST_DEPARTURE) : 1 - 0.31 * remaining;
    const acquire = smooth(segment(t, 2.9, WAKE_CHASE_AT));
    const release = smooth(segment(t, 6.22, 7.54));
    const coastalPitch = mix(8, 30, smooth(segment(t, 0.35, 1.65)));
    // Keep the lens over the aircraft as the ground rotates into its final heading.
    const position = greatCircle(DEPARTURE, to, routeTravel);
    // Orbit around the flight path. The same lens keeps the ground and jet
    // together while the broadside angle closes to the local course.
    const turn = smooth(segment(t, 0.28, WAKE_CHASE_AT));
    const bearing = courseAt(position, to) - PASS_ANGLE * (1 - turn);
    const align = smooth(segment(t, 6.22, 7.85));
    follow = acquire * (1 - release);
    tracking = 1;
    steer = smooth(segment(t, 1.5, 2.9)) * (1 - smooth(segment(t, 6.99, 7.77)));
    camera = {
      ...position,
      range,
      pitch: mix(mix(coastalPitch, CHASE_PITCH, acquire), to.pitch, release),
      bearing: turnTowards(bearing, to.bearing, align),
      framing: CHASE_FRAMING * follow,
      trim: 0,
      lateral: 0,
      panX: flightCurve(t, flight.boarding?.pan ?? PASS_PAN),
    };
    descentCloudTravel = segment(t, 5.91, 7.22);
    cloudCrossing =
      smooth(segment(t, 5.91, 6.57)) * (1 - smooth(segment(t, 6.57, 7.22)));
    wave = t >= IGNITION_AT && t < 3.08 ? (t - IGNITION_AT) / 1.52 : -1;
    roads =
      t < DESCENT_AT
        ? 0
        : smooth(
            segment(
              Math.log(DOTTED_RANGE_KM / range),
              0,
              Math.log(DOTTED_RANGE_KM / SOLID_RANGE_KM)
            )
          );
    pin = easeOut(segment(t, 7.9, 8.4));
    board = segment(t, 8.4, 9.2);
    photos = segment(t, 9.28, 11.18) * 4;
    origin = DEPARTURE;
    route =
      smooth(segment(t, 2.89, 3.65)) * (1 - smooth(segment(t, 8.02, 8.39)));
    plane = 1 - smooth(segment(t, 7.6, 8.13));
  } else if (mode === FlightMode.Transfer && seconds < duration) {
    const departure = coastCamera(flight, seconds);
    const diversion = flight.diversion;
    origin = diversion?.origin ?? from;
    const p = seconds / duration;
    approachLight = smooth(segment(p, 0.74, 0.846));
    const airtime = AIRBORNE;
    const u = clamp(p / airtime);
    const normalTravel = travelFraction(u);
    const arc = separation(origin, to);
    const length = flight.turn?.length ?? arc;
    const groundTravel = diversion
      ? divertedTravel(diversion, length, u)
      : normalTravel;
    routeTravel = diversion ? u : normalTravel;
    if (flight.turn) {
      const { runIn, curved, length, sweep } = flight.turn;
      const intoTurn = (groundTravel * length - runIn) / curved;
      // The wings ease into the bend and level as its tangent joins the straight leg.
      bank =
        23 *
        Math.tanh(sweep / 40) *
        smooth(segment(intoTurn, -0.08, 0.38)) *
        (1 - smooth(segment(intoTurn, 0.55, 1.16)));
    }
    if (diversion) {
      bank = mix(
        diversion.bank,
        bank,
        smooth(segment(seconds, 0, TURN_SECONDS))
      );
    }
    const climb = smooth(segment(p, 0, CHASE_AT));
    // Choose the lens distance once. Turning behind a cruising jet must not restart a climb.
    const far = Math.max(0, peak - 1250);
    const survey = peak - far + far / (1 + far / 1700);
    const cruiseRange = mix(survey, from.range, diversion?.follow ?? 0);
    // Reserve enough time for the number of optical stops even on a short flight.
    const zoomTime =
      (Math.log(cruiseRange / to.range) * ZOOM_PEAK_SLOPE) / MAX_LOG_ZOOM_RATE;
    const descentAt = Math.max(
      CHASE_AT,
      Math.min(TOP_OF_DESCENT, airtime - zoomTime / duration)
    );
    const descent = flightCurve(segment(p, descentAt, airtime), GLIDE_ZOOM);
    const lift = climb * (1 - descent);
    const rise = segment(p, 0, CHASE_AT);
    const widening = mix(
      flightCurve(rise, CLIMB_ZOOM),
      flightCurve(rise, ORBIT_CLIMB),
      smooth(segment(arc * EARTH_KM, 4500, 10800))
    );
    const high =
      p < descentAt
        ? logMix(departure.range, cruiseRange, widening)
        : logMix(cruiseRange, to.range, descent);
    // Keep the aircraft ahead of the lens through cruise, then meet its ground point.
    const leadInFrame = Math.min(0.09, (high / Math.max(1, peak)) * 0.075);
    const focus = Math.max(
      0,
      mix(
        normalTravel,
        groundTravel,
        smooth(segment(seconds, 0, TURN_SECONDS))
      ) -
        leadInFrame * Math.sin(Math.PI * u)
    );
    const pursuit = smooth(segment(p, 0.12, CHASE_AT));
    const release = smooth(segment(p, 0.645, 0.84));
    follow = mix(diversion?.follow ?? 0, 1, pursuit) * (1 - release);
    tracking = mix(
      diversion?.tracking ?? 1,
      1,
      smooth(segment(seconds, 0, TURN_SECONDS))
    );
    descentCloudTravel = segment(p, 0.635, 0.805);
    cloudCrossing =
      smooth(segment(p, 0.635, 0.728)) * (1 - smooth(segment(p, 0.728, 0.805)));
    const path = { origin, target: to, arc, diversion, turn: flight.turn };
    const head = routePoint(path, routeTravel);
    let position: Position;
    if (diversion) {
      position = divertedFocus(head, diversion, seconds);
    } else {
      const sight = routePoint(path, focus);
      const coast =
        flight.lead && seconds < TURN_SECONDS
          ? greatCircle(departure, sight, smooth(seconds / TURN_SECONDS))
          : sight;
      position = greatCircle(coast, head, pursuit);
    }
    steer = lift;
    camera = {
      ...position,
      trim: departure.trim,
      range: high,
      pitch: mix(mix(departure.pitch, CHASE_PITCH, pursuit), to.pitch, release),
      framing: mix(
        mix(departure.framing, CHASE_FRAMING, pursuit),
        to.framing,
        release
      ),
      ...chaseTurn(flight, path, head, departure, seconds),
    };
    route =
      mix(
        diversion?.trail ?? flight.trail?.at(-1)?.opacity ?? 0,
        1,
        smooth(segment(p, 0.018, 0.095))
      ) *
      (1 - smooth(segment(p, airtime, 0.907)));
    plane =
      mix(diversion?.plane ?? 0, 1, smooth(segment(p, 0.025, 0.12))) *
      (1 - smooth(segment(p, 0.785, 0.858)));
    roads = 1 - lift;
    const kmToPin = length * EARTH_KM * (1 - groundTravel);
    const atMarker = 1 - smooth(segment(kmToPin, 0.045, FLARE_KM));
    pin = easeOut(segment(p, 0.82, 0.88)) * atMarker;
    board = segment(p, 0.855, 0.95);
    photos = segment(p, 0.915, 1) * 4;
  }
  if (steer > 0) {
    camera.bearing += look.x * 9 * steer;
    camera.pitch += look.y * 5 * steer;
    camera.lateral -= look.x * 0.045 * steer;
  }
  const diversion = flight.diversion;
  const arc = separation(origin, to);
  if (tracking > 0) {
    const head = routePoint(
      { origin, target: to, arc, entryAltitude, diversion, turn: flight.turn },
      routeTravel
    );
    // Level the shared lens vertically while the aircraft leads the turn across the frame.
    // Projection is proportional to viewport height, so this offset is aspect-independent.
    const projected = project(head, camera, 1, 1, head.altitude);
    camera.trim = (anchorHeight(1, 1, camera) - projected.y) * tracking;
  }
  if (flight.boarding && seconds < PASS_END) {
    camera.trim +=
      flight.boarding.trim * (1 - smooth(segment(seconds, 0, PASS_END)));
  }
  let cloudBearing =
    cloudCrossing > 0 ? courseAt(to, flight.turn?.exit ?? origin) + 180 : 0;
  if (diversion) {
    const handoff = smooth(segment(seconds, 0, TURN_SECONDS));
    approachLight = mix(diversion.approach, approachLight, handoff);
    cloudCrossing = mix(diversion.cloud, cloudCrossing, handoff);
    if (diversion.cloud > 0 && seconds < TURN_SECONDS) {
      cloudBearing = diversion.cloudBearing;
      descentCloudTravel = Math.min(
        1,
        diversion.cloudTravel + seconds * diversion.cloudSpeed
      );
    }
  }
  return {
    camera,
    eye,
    clarity,
    bank,
    approach: approachLight,
    follow,
    tracking,
    cloudCrossing,
    cloudBearing,
    descentCloudTravel,
    airFlow: (diversion?.flow ?? 0) + seconds * 0.34 + routeTravel * 3.15,
    airSeed: diversion?.seed ?? Math.abs(to.lon * 0.017 + to.lat * 0.043) % 1,
    gazeX: look.x * steer,
    entryAltitude,
    plane,
    planeSize: AIRLINER_SPAN,
    roads,
    wave,
    aurora,
    pin,
    board,
    photos,
    route,
    routeTravel,
    trail: flight.trail,
    seconds,
    origin,
    target: to,
    arc,
    diversion,
    turn: flight.turn,
  };
}

export type Frame = ReturnType<typeof sampleFlight>;

// Frame the projected fuselage under the last lit perforations, then join the
// original flyby with its position and tangent intact when the lids open.
export function frameBoarding(
  flight: Flight,
  focus: { x: number; y: number },
  width: number,
  height: number
): Flight {
  const first = sampleFlight(flight, 0);
  const head = routePoint(first, first.routeTravel);
  const tip = project(head, first.camera, width, height, head.altitude);
  const pan = first.camera.panX + (focus.x - tip.x) / width;
  return {
    ...flight,
    boarding: {
      pan: [[0, pan, 0.06], ...PASS_PAN.slice(2)],
      trim: (focus.y - tip.y) / height,
    },
  };
}

export function wingSpan(frame: Frame, width: number, height: number) {
  return Math.min(width * 0.43, height * 0.32, frame.planeSize);
}

export function axisX(width: number, height: number, cam: Camera) {
  return width * (0.5 + cam.panX) + Math.min(width, height) * cam.lateral;
}

export function anchorHeight(width: number, height: number, cam: Camera) {
  const landed = flightBaseline(width, height);
  // The destination dock sits below the jet on a short landscape screen.
  const lowScreen =
    (1 - smooth(segment(height, 420, 560))) *
    smooth(segment(width / height, 1.35, 1.9));
  return landed + cam.framing * (1 - 0.72 * lowScreen) + cam.trim;
}

// Local east/north/up basis, shared with the geographic mesh vertex shader.
export function project(
  point: Position,
  cam: Camera,
  width: number,
  height: number,
  elevation = 0
) {
  const delta = (point.lon - cam.lon) * RAD;
  const lat = point.lat * RAD,
    focus = cam.lat * RAD;
  const radius = EARTH_KM + elevation;
  const east = radius * Math.cos(lat) * Math.sin(delta);
  const north =
    radius *
    (Math.sin(lat - focus) +
      Math.sin(focus) * Math.cos(lat) * (1 - Math.cos(delta)));
  const up =
    elevation -
    2 *
      radius *
      (Math.sin((lat - focus) / 2) ** 2 +
        Math.cos(lat) * Math.cos(focus) * Math.sin(delta / 2) ** 2);
  const bearing = cam.bearing * RAD,
    pitch = cam.pitch * RAD;
  const right = east * Math.cos(bearing) - north * Math.sin(bearing);
  const along = east * Math.sin(bearing) + north * Math.cos(bearing);
  const depth = cam.range + along * Math.cos(pitch) - up * Math.sin(pitch);
  const v = along * Math.sin(pitch) + up * Math.cos(pitch);
  const scale = (LENS * height) / (2 * depth);
  const visible =
    depth > 0 &&
    (up + EARTH_KM) * cam.range * Math.sin(pitch) -
      along * cam.range * Math.cos(pitch) +
      up * EARTH_KM >=
      -1;
  return {
    x: axisX(width, height, cam) + right * scale,
    y: height * anchorHeight(width, height, cam) - v * scale,
    visible,
  };
}
