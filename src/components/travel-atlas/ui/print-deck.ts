import {
  releasePath,
  releaseSpeed,
  type Sample,
  VELOCITY_WINDOW,
} from '@/components/travel-atlas/ui/print-release';

const TURN_MS = 310;
const TURN_EASE = 'cubic-bezier(.24,.72,.28,1)';
const REST = { transform: 'none', opacity: 1 };
type Pose = { transform: string; opacity: number };
type Input = 'turn' | 'instant' | 'scrub';
const DRAG_SLOP = 5;
const clamp = (p: number) => Math.max(0, Math.min(1, p));
type Pair = { from: number; to: number; direction: number; progress: number };

// The outgoing print follows the hand. The next one is already on the table underneath it.
function paperPoses(p: number): [Pose, Pose] {
  const lift = Math.sin(Math.PI * p),
    remaining = 1 - p;
  return [
    {
      transform: `translate(${-100 * p}%, ${-15 * lift}px) perspective(850px) rotateZ(${-8 * p}deg) rotateY(${12 * lift}deg) scale(${1 + 0.016 * lift})`,
      opacity: 1,
    },
    {
      transform: `translate(${3.8 * remaining}%, ${5 * remaining}px) rotateZ(${1.9 * remaining}deg) scale(${1 - 0.05 * remaining})`,
      opacity: Math.min(1, 5 * p),
    },
  ];
}

export function createPrintDeck(
  rail: HTMLElement,
  start: number,
  change: (index: number, keep: number[]) => void,
  onPan: () => void
) {
  const sheets = Array.from(rail.querySelectorAll<HTMLElement>('[data-sheet]'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const visible = new Set<number>();
  let effects: Animation[] = [],
    corrections: Animation[] = [];
  let index = start;
  let heldForReturn = false;
  let width = rail.scrollWidth / sheets.length;
  let pair: Pair | undefined;
  let releaseFrame = 0;
  let drag:
    | {
        id: number;
        x: number;
        y: number;
        slot: number;
        origin: number;
        samples: Sample[];
        panning: boolean;
      }
    | undefined;
  const bounded = (i: number) => Math.max(0, Math.min(sheets.length - 1, i));
  const position = () => rail.scrollLeft / width;

  function paint(i: number, pose: Pose, layer: number) {
    const sheet = sheets[i];
    sheet.style.visibility = 'visible';
    sheet.style.transform = pose.transform;
    sheet.style.opacity = String(pose.opacity);
    sheet.style.zIndex = String(layer);
    visible.add(i);
  }
  function keepOnly(indices: number[]) {
    for (const i of visible) {
      if (!indices.includes(i)) {
        sheets[i].style.cssText = '';
        visible.delete(i);
      }
    }
  }
  function snapshot() {
    return new Map(
      Array.from(visible, i => {
        const css = getComputedStyle(sheets[i]);
        return [i, { transform: css.transform, opacity: Number(css.opacity) }];
      })
    );
  }
  function stop() {
    for (const effect of [...effects, ...corrections]) {
      effect.onfinish = null;
      effect.cancel();
    }
    cancelAnimationFrame(releaseFrame);
    releaseFrame = 0;
    pair = undefined;
    effects = [];
    corrections = [];
  }
  function park() {
    stop();
    keepOnly([index]);
    paint(index, REST, 1);
    rail.scrollTo({ left: index * width, behavior: 'instant' });
    change(index, []);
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
    width = rail.scrollWidth / sheets.length;
    park();
  }
  function turn(next: number, direction: number, input: Input) {
    if (input !== 'scrub') {
      clearDrag();
    }
    if (next === index && Math.abs(position() - index) * width < 1) {
      if (
        effects.length &&
        (input === 'instant' || effects[0].playState === 'paused')
      ) {
        park();
      }
      return;
    }
    const before = snapshot();
    const interrupted =
      effects.length > 0 || Math.abs(position() - index) * width > 1;
    stop();
    const from =
      index !== next
        ? index
        : Array.from(before.keys()).find(i => i !== next) ?? index;
    if (input !== 'scrub') {
      index = next;
    }
    if (
      input === 'instant' ||
      (reduced.matches && input !== 'scrub') ||
      from === next
    ) {
      park();
      return;
    }
    change(index, [...before.keys(), from, next]);
    if (input !== 'scrub') {
      rail.scrollTo({ left: next * width, behavior: 'instant' });
    }
    pair = { from, to: next, direction, progress: 0 };
    const forward = direction > 0;
    const layers = forward ? [from, next] : [next, from];
    for (const [layer, i] of layers.entries()) {
      const frames = [0, 0.3, 0.68, 1].map(
        p => paperPoses(forward ? p : 1 - p)[layer]
      );
      const initial = before.get(i) ?? frames[0];
      const last = frames[3];
      paint(i, last, layer === 0 ? 2 : 1);
      const keyframes = interrupted
        ? [initial, last]
        : [
            initial,
            { ...frames[1], offset: 0.3 },
            { ...frames[2], offset: 0.68 },
            last,
          ];
      effects.push(
        sheets[i].animate(keyframes, {
          duration: TURN_MS,
          easing: input === 'scrub' ? 'linear' : TURN_EASE,
          fill: 'both',
        })
      );
    }
    for (const [i, pose] of before) {
      if (layers.includes(i)) {
        continue;
      }
      paint(i, { ...pose, opacity: 0 }, 3);
      effects.push(
        sheets[i].animate([pose, { ...pose, opacity: 0 }], {
          duration: 110,
          fill: 'both',
        })
      );
    }
    if (input === 'scrub') {
      scrub(0);
    } else {
      effects[0].onfinish = park;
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
    effects.forEach(effect => effect.pause());
    corrections.forEach(effect => effect.pause());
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
    if (heldForReturn || drag || releaseFrame) {
      return;
    }
    // A browser can re-snap at the new viewport width before ResizeObserver runs.
    if (rail.scrollWidth / sheets.length !== width) {
      align();
      return;
    }
    const pos = bounded(position());
    if (effects.length && Math.abs(pos - index) * width <= 1) {
      return;
    }
    const caught = effects.length ? snapshot() : undefined;
    if (caught) {
      stop();
    }
    const nearest = Math.round(pos);
    if (nearest !== index) {
      index = nearest;
      change(index, []);
    }
    const low = Math.floor(pos),
      high = Math.ceil(pos);
    if (Math.abs(pos - nearest) * width <= 1 || reduced.matches) {
      keepOnly([nearest]);
      paint(nearest, REST, 1);
      return;
    }
    const [top, under] = paperPoses(pos - low);
    keepOnly([low, high]);
    paint(low, top, 2);
    paint(high, under, 1);
    // Preserve the displayed pose when a wheel scroll interrupts a film selection.
    if (caught) {
      for (const i of visible) {
        const old = caught.get(i);
        if (!old) {
          continue;
        }
        const matrix = new DOMMatrix(getComputedStyle(sheets[i]).transform);
        const correction = matrix
          .inverse()
          .multiply(
            new DOMMatrix(old.transform === 'none' ? undefined : old.transform)
          );
        corrections.push(
          sheets[i].animate(
            [{ transform: correction.toString() }, { transform: 'none' }],
            { duration: 95, composite: 'add', easing: 'ease-out' }
          )
        );
      }
    }
  }
  function finish() {
    if (heldForReturn || effects.length || drag) {
      return;
    }
    read();
    if (Math.abs(rail.scrollLeft - index * width) > 1) {
      park();
    }
  }
  // Use the same two sheets and time axis for film picks, direct manipulation and release.
  function scrub(progress: number) {
    if (!pair) {
      return;
    }
    pair.progress = clamp(progress);
    const next = pair.progress < 0.5 ? pair.from : pair.to;
    const time = reduced.matches ? Number(next === pair.to) : pair.progress;
    for (const effect of effects.slice(0, 2)) {
      effect.currentTime = time * TURN_MS;
      effect.pause();
    }
    if (reduced.matches) {
      sheets[pair.from].style.visibility =
        next === pair.from ? 'visible' : 'hidden';
      sheets[pair.to].style.visibility =
        next === pair.to ? 'visible' : 'hidden';
    }
    if (index !== next) {
      index = next;
      change(index, [pair.from, pair.to]);
    }
  }
  function catchTurn() {
    if (!pair) {
      return 0;
    }
    cancelAnimationFrame(releaseFrame);
    releaseFrame = 0;
    const progress =
      effects[0].effect?.getComputedTiming().progress ?? pair.progress;
    for (const effect of [...effects, ...corrections]) {
      effect.onfinish = null;
      effect.pause();
    }
    effects
      .slice(0, 2)
      .forEach(effect => effect.effect?.updateTiming({ easing: 'linear' }));
    scrub(progress);
    return progress;
  }
  function down(e: PointerEvent) {
    if (heldForReturn || drag || e.button !== 0 || !e.isPrimary) {
      return;
    }
    const origin = catchTurn();
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      slot: index,
      origin,
      samples: [{ x: e.clientX, time: e.timeStamp }],
      panning: false,
    };
    rail.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) {
      return;
    }
    const dx = drag.x - e.clientX;
    const samples = drag.samples;
    samples.push({ x: e.clientX, time: e.timeStamp });
    while (
      samples.length > 2 &&
      e.timeStamp - samples[0].time > VELOCITY_WINDOW
    ) {
      samples.shift();
    }
    if (!drag.panning) {
      if (
        Math.abs(dx) <= DRAG_SLOP ||
        Math.abs(dx) < Math.abs(e.clientY - drag.y)
      ) {
        return;
      }
      drag.panning = true;
      onPan();
    }
    if (pair && drag.origin === 0 && dx * pair.direction < 0) {
      index = drag.slot;
      park();
    }
    if (!pair) {
      const sign = Math.sign(dx);
      const next = bounded(drag.slot + sign);
      if (next === drag.slot) {
        return;
      }
      turn(next, sign, 'scrub');
    }
    if (pair) {
      scrub(drag.origin + (dx * pair.direction) / width);
    }
  }
  function up(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) {
      return;
    }
    const held = drag;
    clearDrag();
    const path = pair;
    if (!path) {
      return;
    }
    const v =
      e.type === 'pointerup'
        ? (releaseSpeed(held.samples, e.timeStamp) * path.direction) / width
        : 0;
    const projected = path.progress + v * 160;
    const end =
      projected >= 0.5 || (held.origin === 0 && path.progress > 0.25 && v >= 0)
        ? 1
        : 0;
    const land = () => {
      index = end ? path.to : path.from;
      park();
    };
    if (reduced.matches || Math.abs(end - path.progress) * width < 1) {
      land();
      return;
    }
    const flight = releasePath(path.progress, end, v, width);
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = Math.max(0, now - start);
      if (elapsed >= flight.duration) {
        land();
        return;
      }
      scrub(flight.at(elapsed));
      releaseFrame = requestAnimationFrame(tick);
    };
    releaseFrame = requestAnimationFrame(tick);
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
