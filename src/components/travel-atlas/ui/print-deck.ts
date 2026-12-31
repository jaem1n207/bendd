import {
  type Edges,
  exitPath,
  FLICK_SPEED,
  project,
  releaseVelocity,
  returnSpring,
  type Point,
  type Sample,
  VELOCITY_WINDOW,
} from '@/components/travel-atlas/ui/print-release';

const EDGES_OUT = 0.15;
const EDGES_IN = 0.28;
const EDGES_READY = 0.7;
const UNCOVER = 0.4;
const REST = { transform: 'none', opacity: 1 };
type Pose = { transform: string; opacity: number };
type Input = 'turn' | 'instant' | 'scrub';
const DRAG_SLOP = 5;
const FLICK_DISTANCE = 14;
const clamp = (p: number) => Math.max(0, Math.min(1, p));

type Pair = {
  from: number;
  to: number;
  axis: Point;
  edges: Edges;
  progress: number;
  distance: number;
  threshold: number;
  committed: boolean;
  flight?: { path: ReturnType<typeof exitPath>; elapsed: number };
  pivotX: number;
  pivotY: number;
  clip?: (p: number) => string;
};

function offset(pair: Pair) {
  const travel = pair.distance * pair.progress;
  return { x: pair.axis.x * travel, y: pair.axis.y * travel };
}

// The gesture determines where the paper goes, never which photo is underneath.
function aim(pair: Pair, x: number, y: number) {
  const length = Math.hypot(x, y);
  if (!length) {
    return 0;
  }
  const { axis, edges } = pair;
  axis.x = x / length;
  axis.y = y / length;
  // The whole sheet is offscreen as soon as it clears either viewport edge.
  pair.distance = Math.min(
    (x < 0 ? edges.left : edges.right) / Math.abs(axis.x),
    (y < 0 ? edges.top : edges.bottom) / Math.abs(axis.y)
  );
  return length / pair.distance;
}

function slidePose(pair: Pair, progress: number): Pose {
  const { axis, distance, pivotX, pivotY } = pair;
  const travel = distance * progress;
  const torque = pivotX * axis.y - pivotY * axis.x;
  const angle = clamp(travel / 320) * Math.max(-3, Math.min(3, torque / 48));
  return {
    transform: `translate(${travel * axis.x + pivotX}px,${travel * axis.y + pivotY}px) rotate(${angle}deg) translate(${-pivotX}px,${-pivotY}px)`,
    opacity: 1,
  };
}

export function createPrintDeck(
  rail: HTMLElement,
  start: number,
  onChange: (index: number, keep: number[]) => void,
  onPan: () => void
) {
  const sheets = Array.from(rail.querySelectorAll<HTMLElement>('[data-sheet]'));
  const stacks = Array.from(rail.querySelectorAll<HTMLElement>('[data-stack]'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const visible = new Set<number>();
  const departing = new Map<number, number>();

  let index = start;
  let heldForReturn = false;
  let scrolling = false;
  let width = rail.scrollWidth / sheets.length;
  let pair: Pair | undefined;
  let releaseFrame = 0;
  let releaseLeft = 0;
  let drag:
    | {
        id: number;
        x: number;
        y: number;
        origin: Point;
        caught: boolean;
        samples: Sample[];
        panning: boolean;
      }
    | undefined;
  const bounded = (i: number) => Math.max(0, Math.min(sheets.length - 1, i));
  const position = () => rail.scrollLeft / width;

  function change(next: number, keep: number[]) {
    onChange(next, departing.size ? [...keep, ...departing.keys()] : keep);
  }

  function paint(i: number, pose: Pose, layer: number, stackOpacity = 1) {
    const sheet = sheets[i];
    sheet.style.visibility = 'visible';
    sheet.style.removeProperty('clip-path');
    sheet.style.transform = pose.transform;
    sheet.style.opacity = String(pose.opacity);
    sheet.style.zIndex = String(layer);
    stacks[i].style.visibility = 'visible';
    stacks[i].style.opacity = String(stackOpacity);
    visible.add(i);
  }
  function keepOnly(indices: number[]) {
    for (const i of visible) {
      if (!indices.includes(i) && !departing.has(i)) {
        sheets[i].style.cssText = '';
        stacks[i].style.removeProperty('visibility');
        stacks[i].style.removeProperty('opacity');
        visible.delete(i);
      }
    }
  }

  function cancelDeparture(i: number) {
    const frame = departing.get(i);
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
      departing.delete(i);
    }
  }
  function clearDepartures() {
    for (const i of departing.keys()) {
      cancelDeparture(i);
    }
  }
  function stop() {
    cancelAnimationFrame(releaseFrame);
    releaseFrame = 0;
    pair = undefined;
    scrolling = false;
    if (!departing.size) {
      rail.removeAttribute('data-turning');
    }
  }
  function park() {
    stop();
    keepOnly([index]);
    paint(index, REST, 1);
    rail.scrollTo({ left: index * width, behavior: 'instant' });
    change(index, []);
  }
  function initialClip(top: number, under: number) {
    const cover = stacks[top],
      base = stacks[under];
    if (
      cover.offsetWidth >= base.offsetWidth &&
      cover.offsetHeight >= base.offsetHeight
    ) {
      return;
    }
    const topInset = cover.offsetTop;
    const sideInset = cover.offsetLeft;
    return (progress: number) => {
      const remaining = 1 - clamp(progress / UNCOVER);
      return `inset(${topInset * remaining}px ${sideInset * remaining}px)`;
    };
  }
  function clearDrag() {
    const held = drag;
    drag = undefined;
    if (held && rail.hasPointerCapture(held.id)) {
      rail.releasePointerCapture(held.id);
    }
  }
  function align() {
    clearDrag();
    clearDepartures();
    width = rail.scrollWidth / sheets.length;
    park();
  }

  function begin(from: number, to: number, direction: number) {
    cancelDeparture(from);
    cancelDeparture(to);
    const bounds = rail.getBoundingClientRect();
    const center = bounds.left + bounds.width / 2;
    const paper = stacks[from];
    const midY = bounds.top + bounds.height / 2;
    const reachX = paper.offsetWidth / 2 + paper.offsetHeight * 0.06 + 16;
    const reachY = paper.offsetHeight / 2 + paper.offsetWidth * 0.06 + 16;
    pair = {
      from,
      to,
      edges: {
        left: center + reachX,
        right: window.innerWidth - center + reachX,
        top: midY + reachY,
        bottom: window.innerHeight - midY + reachY,
      },
      axis: { x: -direction, y: 0 },
      distance: (direction > 0 ? center : window.innerWidth - center) + reachX,
      // Intent depends on the paper under the hand, not the empty travel
      // from the margin to the edge of the screen.
      threshold: Math.min(92, paper.offsetWidth * 0.19),
      progress: 0,
      committed: false,
      pivotX: drag ? drag.x - center : 0,
      pivotY: drag ? drag.y - midY : -84,
      clip: initialClip(from, to),
    };
    rail.setAttribute('data-turning', '');
  }

  function scrub(progress: number, select = true) {
    if (!pair) {
      return;
    }
    const { from, to, clip } = pair;
    const p = clamp(progress);
    pair.progress = p;
    const next = p < 0.5 ? from : to;
    if (reduced.matches) {
      keepOnly([next]);
      paint(next, REST, 1);
    } else if (from === to) {
      paint(from, slidePose(pair, p), 1);
    } else {
      paint(from, slidePose(pair, p), 2, 1 - clamp(p / EDGES_OUT));
      paint(to, REST, 1, clamp((p - EDGES_IN) / (EDGES_READY - EDGES_IN)));
      if (clip && p < UNCOVER) {
        sheets[to].style.clipPath = clip(p);
      }
    }
    if (select && index !== next) {
      index = next;
      change(index, [from, to]);
    }
  }

  function settle(end: number, velocity: Point = { x: 0, y: 0 }) {
    if (!pair) {
      return;
    }
    const sheet = pair;
    sheet.committed = end === 1;
    const target = end ? sheet.to : sheet.from;
    // Once the hand lets go, navigation, resize and reduced motion all agree
    // on the destination, even while the print is still near its origin.
    if (index !== target) {
      index = target;
      change(index, [sheet.from, sheet.to]);
    }
    cancelAnimationFrame(releaseFrame);
    if (
      reduced.matches ||
      Math.abs(end - sheet.progress) * sheet.distance < 1
    ) {
      park();
      return;
    }
    const flight = end
      ? {
          path: exitPath(offset(sheet), sheet.axis, velocity, sheet.edges),
          elapsed: 0,
        }
      : undefined;
    sheet.flight = flight;
    const motion =
      flight?.path ??
      returnSpring(
        sheet.progress,
        project(velocity, sheet.axis) / sheet.distance
      );
    const start = performance.now();
    releaseLeft = rail.scrollLeft;
    const tick = (now: number) => {
      const elapsed = Math.max(0, now - start);
      if (elapsed >= motion.duration) {
        park();
        return;
      }
      if (flight) {
        flight.elapsed = elapsed;
      }
      const value = motion.at(elapsed);
      const progress =
        typeof value === 'number' ? value : aim(sheet, value.x, value.y);
      if (progress === end) {
        park();
        return;
      }
      scrub(progress, false);
      releaseFrame = requestAnimationFrame(tick);
    };
    releaseFrame = requestAnimationFrame(tick);
  }

  // A fast second stroke may finish before a slow first one. Each print keeps
  // its own clock until it clears the viewport or is explicitly selected again.
  function depart(last: Pair) {
    const flight = last.flight;
    if (!flight) {
      return;
    }
    let layer = 3 + departing.size;
    for (const i of departing.keys()) {
      sheets[i].style.zIndex = String(layer--);
    }
    const start = performance.now() - flight.elapsed;
    const tick = (now: number) => {
      const elapsed = Math.max(flight.elapsed, now - start);
      if (elapsed >= flight.path.duration) {
        departing.delete(last.from);
        keepOnly(pair ? [pair.from, pair.to] : [index]);
        if (!pair && !departing.size) {
          rail.removeAttribute('data-turning');
          change(index, []);
        }
        return;
      }
      const point = flight.path.at(elapsed);
      const progress = aim(last, point.x, point.y);
      sheets[last.from].style.transform = slidePose(last, progress).transform;
      departing.set(last.from, requestAnimationFrame(tick));
    };
    paint(last.from, slidePose(last, last.progress), 3, 0);
    departing.set(last.from, requestAnimationFrame(tick));
  }

  function turn(next: number, direction: number, input: Input) {
    if (input !== 'scrub') {
      clearDrag();
    }
    if (input === 'instant' || (reduced.matches && input !== 'scrub')) {
      clearDepartures();
      index = next;
      park();
      return;
    }
    if (next === index && input !== 'scrub') {
      if (pair && !releaseFrame) {
        settle(Number(next === pair.to));
      }
      return;
    }
    const last = pair;
    if (last && next === last.from && index === last.to && input === 'turn') {
      index = next;
      change(next, [last.from, last.to]);
      settle(0);
      return;
    }
    stop();
    const from = index;
    keepOnly([from, next]);
    begin(from, next, direction);
    const carry =
      last?.committed &&
      last.to === from &&
      last.from !== next &&
      !reduced.matches;
    if (carry) {
      depart(last);
    }
    scrub(0);
    if (input !== 'scrub') {
      index = next;
      rail.scrollTo({ left: index * width, behavior: 'instant' });
    }
    change(index, [from, next]);
    if (input !== 'scrub' && pair) {
      settle(1, { x: (-direction * pair.distance) / 160, y: 0 });
    }
  }
  function hold() {
    heldForReturn = true;
    clearDrag();
    cancelAnimationFrame(releaseFrame);
    const viewport = rail.getBoundingClientRect();
    let best = index,
      largest = 0;
    const front = Array.from(visible).sort(
      (a, b) => Number(sheets[b].style.zIndex) - Number(sheets[a].style.zIndex)
    );
    // The exposed part of a sheet is the part which can be picked up, even mid-turn.
    const occupied: DOMRect[] = [];
    clearDepartures();
    for (const i of front) {
      const img = sheets[i].querySelector('img');
      if (!img) {
        continue;
      }
      const bounds = img.getBoundingClientRect();
      const left = Math.max(viewport.left, bounds.left),
        top = Math.max(viewport.top, bounds.top);
      const right = Math.min(viewport.right, bounds.right),
        bottom = Math.min(viewport.bottom, bounds.bottom);
      const area = Math.max(0, right - left) * Math.max(0, bottom - top);
      if (!area) {
        continue;
      }
      const alpha = Number(getComputedStyle(sheets[i]).opacity);
      const covered = occupied.reduce(
        (sum, r) =>
          sum +
          Math.max(0, Math.min(right, r.right) - Math.max(left, r.left)) *
            Math.max(0, Math.min(bottom, r.bottom) - Math.max(top, r.top)),
        0
      );
      const exposed = alpha * Math.max(0, area - covered);
      if (exposed > largest) {
        largest = exposed;
        best = i;
      }
      if (alpha > 0.5) {
        occupied.push(bounds);
      }
    }
    return best;
  }

  function read() {
    if (heldForReturn || drag) {
      return;
    }
    if (rail.scrollWidth / sheets.length !== width) {
      align();
      return;
    }
    if (releaseFrame) {
      // A button has already moved the rail. Only new scroll input takes over.
      if (rail.scrollLeft === releaseLeft) {
        return;
      }
      stop();
      scrolling = true;
    }
    const pos = bounded(position());
    const nearest = Math.round(pos);
    if (Math.abs(pos - nearest) * width <= 1 || reduced.matches) {
      if (scrolling || nearest !== index) {
        stop();
        index = nearest;
        keepOnly([index]);
        paint(index, REST, 1);
        change(index, []);
      }
      return;
    }
    const low = Math.floor(pos);
    const high = low + 1;
    const from = (pair?.from ?? index) <= low ? low : high;
    const next = from === low ? high : low;
    if (pair?.from !== from || pair.to !== next) {
      stop();
      keepOnly([from, next]);
      begin(from, next, next - from);
      scrolling = true;
    }
    scrub(Math.abs(pos - from));
  }
  function finish() {
    if (heldForReturn || drag) {
      return;
    }
    read();
    if (scrolling) {
      park();
    }
  }

  function down(e: PointerEvent) {
    if (heldForReturn || drag || e.button !== 0 || !e.isPrimary) {
      return;
    }
    const caught =
      !!pair &&
      e.target instanceof Element &&
      e.target.closest('[data-sheet]') === sheets[pair.from] &&
      !!e.target.closest('img, [data-caption]');
    if (caught) {
      cancelAnimationFrame(releaseFrame);
      releaseFrame = 0;
    }
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      origin: caught && pair ? offset(pair) : { x: 0, y: 0 },
      caught,
      samples: [{ x: e.clientX, y: e.clientY, time: e.timeStamp }],
      panning: false,
    };
    rail.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) {
      return;
    }
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    const length = Math.hypot(dx, dy);
    const samples = drag.samples;
    if (!drag.panning) {
      if (length <= DRAG_SLOP) {
        return;
      }
      drag.panning = true;
      // A deliberate hold on the outgoing photo followed by a pull back
      // can still cancel it. Alternating quick flicks each start a new turn.
      if (
        pair?.committed &&
        drag.caught &&
        e.timeStamp - samples[0].time > 160 &&
        dx * pair.axis.x + dy * pair.axis.y < 0
      ) {
        pair.committed = false;
      } else if (pair && !pair.committed) {
        // Keep the returning print's pose, but discard the cancelled target.
        stop();
      }
      onPan();
    }
    samples.push({ x: e.clientX, y: e.clientY, time: e.timeStamp });
    while (
      samples.length > 2 &&
      e.timeStamp - samples[0].time > VELOCITY_WINDOW
    ) {
      samples.shift();
    }
    if (pair?.committed) {
      if (length < FLICK_DISTANCE) {
        return;
      }
      index = pair.to;
      drag.origin = { x: 0, y: 0 };
    }
    if (!pair || pair.committed) {
      turn((index + 1) % sheets.length, 1, 'scrub');
    }
    if (pair) {
      const progress = aim(pair, drag.origin.x + dx, drag.origin.y + dy);
      scrub(
        pair.from === pair.to
          ? (32 * Math.tanh((progress * pair.distance) / 160)) / pair.distance
          : progress
      );
    }
  }
  function up(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) {
      return;
    }
    // A final move can be coalesced into pointerup on very short swipes.
    if (
      e.type === 'pointerup' &&
      (e.clientX !== drag.samples[drag.samples.length - 1].x ||
        e.clientY !== drag.samples[drag.samples.length - 1].y)
    ) {
      move(e);
    }
    const held = drag;
    clearDrag();
    const path = pair;
    if (!path || releaseFrame) {
      return;
    }
    const stroke = { x: e.clientX - held.x, y: e.clientY - held.y };
    const moved = Math.hypot(stroke.x, stroke.y) >= FLICK_DISTANCE;
    const velocity =
      e.type === 'pointerup' && moved
        ? releaseVelocity(held.samples, e.timeStamp)
        : { x: 0, y: 0 };
    const speed = project(velocity, path.axis);
    const v = speed / path.distance;
    const projected = path.progress + v * 125;
    const end =
      Math.abs(speed) >= FLICK_SPEED
        ? Number(speed > 0)
        : Number(
            projected >= 0.5 ||
              (project(stroke, path.axis) >= path.threshold && v >= 0) ||
              (!moved && path.committed)
          );
    if (!held.panning || path.from === path.to || e.type !== 'pointerup') {
      settle(Number(path.committed));
      return;
    }
    settle(end, velocity);
  }
  rail.addEventListener('scroll', read, { passive: true });
  rail.addEventListener('scrollend', finish);
  rail.addEventListener('pointerdown', down);
  rail.addEventListener('pointermove', move);
  rail.addEventListener('pointerup', up);
  rail.addEventListener('pointercancel', up);
  rail.addEventListener('lostpointercapture', up);
  align();
  return {
    turn,
    align,
    hold,
    destroy() {
      clearDrag();
      clearDepartures();
      stop();
      rail.removeEventListener('scroll', read);
      rail.removeEventListener('scrollend', finish);
      rail.removeEventListener('pointerdown', down);
      rail.removeEventListener('pointermove', move);
      rail.removeEventListener('pointerup', up);
      rail.removeEventListener('pointercancel', up);
      rail.removeEventListener('lostpointercapture', up);
    },
  };
}
