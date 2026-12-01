const TURN_MS = 310;
const TURN_EASE = 'cubic-bezier(.24,.72,.28,1)';
const REST = { transform: 'none', opacity: 1 };
type Pose = { transform: string; opacity: number };
type Input = 'turn' | 'instant';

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
  change: (index: number, keep: number[]) => void
) {
  const sheets = Array.from(rail.querySelectorAll<HTMLElement>('[data-sheet]'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const visible = new Set<number>();
  let effects: Animation[] = [],
    corrections: Animation[] = [];
  let index = start;
  let heldForReturn = false;
  let width = rail.scrollWidth / sheets.length;
  let drag: {
    id: number;
    x: number;
    origin: number;
    slot: number;
    lastX: number;
    lastTime: number;
    speed: number;
  } | null = null;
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
  function align() {
    width = rail.scrollWidth / sheets.length;
    park();
  }
  function turn(
    next: number,
    direction: number,
    input: Input,
    duration = TURN_MS
  ) {
    if (next === index && Math.abs(position() - index) * width < 1) {
      if (input === 'instant' && effects.length) {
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
    index = next;
    if (input === 'instant' || reduced.matches || from === next) {
      park();
      return;
    }
    change(next, Array.from(before.keys()));
    rail.scrollTo({ left: next * width, behavior: 'instant' });
    const forward = direction > 0;
    const pair = forward ? [from, next] : [next, from];
    for (const [layer, i] of pair.entries()) {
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
          duration,
          easing: TURN_EASE,
          fill: 'both',
        })
      );
    }
    for (const [i, pose] of before) {
      if (pair.includes(i)) {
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
    effects[0].onfinish = park;
  }
  function hold() {
    heldForReturn = true;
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
    if (heldForReturn) {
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
    // Preserve the displayed pose when a finger catches an unfinished film selection.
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
  function down(e: PointerEvent) {
    if (
      heldForReturn ||
      e.pointerType === 'touch' ||
      e.button !== 0 ||
      !e.isPrimary
    ) {
      return;
    }
    drag = {
      id: e.pointerId,
      x: e.clientX,
      origin: rail.scrollLeft,
      slot: index,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      speed: 0,
    };
    rail.dataset.dragging = '';
    rail.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) {
      return;
    }
    const dt = e.timeStamp - drag.lastTime;
    if (dt > 0) {
      drag.speed = (e.clientX - drag.lastX) / dt;
    }
    drag.lastX = e.clientX;
    drag.lastTime = e.timeStamp;
    rail.scrollLeft = Math.min(
      (drag.slot + 1) * width,
      Math.max((drag.slot - 1) * width, drag.origin + drag.x - e.clientX)
    );
    read();
  }
  function up(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) {
      return;
    }
    const held = drag;
    drag = null;
    const dx = held.x - e.clientX,
      direction = Math.sign(dx);
    const flick =
      Math.abs(dx) > 12 &&
      e.timeStamp - held.lastTime < 90 &&
      Math.abs(held.speed) > 0.45;
    const commit =
      e.type === 'pointerup' && (Math.abs(dx) > width * 0.25 || flick);
    const next = bounded(held.slot + (commit ? direction : 0));
    const order = commit ? direction : -direction;
    const remaining = Math.min(1, Math.abs(next - position()));
    const releaseMs = Math.round(110 + remaining * 155 - (flick ? 24 : 0));
    turn(next, order, 'turn', releaseMs);
    delete rail.dataset.dragging;
    if (rail.hasPointerCapture(e.pointerId)) {
      rail.releasePointerCapture(e.pointerId);
    }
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
