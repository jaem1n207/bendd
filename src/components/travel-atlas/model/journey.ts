import { takeBoarding } from '@/components/boarding';
import {
  drawLights,
  type AirlinerImages,
  type StreetWave,
} from '@/components/travel-atlas/lib/flight-lights';
import {
  createCabinAudio,
  CabinCue,
} from '@/components/travel-atlas/lib/cabin-audio';
import {
  clamp,
  easeOut,
  DESCENT_AT,
  IGNITION_AT,
  FlightMode,
  flightStep,
  frameBoarding,
  makeFlight,
  project,
  retargetFlight,
  routePoint,
  sampleFlight,
  type Frame,
} from '@/components/travel-atlas/lib/flight';
import type { createTerrain } from '@/components/travel-atlas/lib/terrain';
import {
  REDUCED_MOTION,
  readAtlasEntry,
} from '@/components/travel-atlas/model/entry';
import openingSheet from '@/components/travel-atlas/model/opening.json';
import {
  cities,
  cityCamera,
  FIRST_CITY,
  maps,
  regions,
  type CityId,
} from '@/components/travel-atlas/model/cities';

export enum SoundPreference {
  Muted,
  Enabled,
}

export enum CityAction {
  Fly,
  OpenAlbum,
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const FLAP_TURNS = 4;
const MAX_DPR = 1.6;
enum OpeningLights {
  Streets,
  Wave,
}
const PHOTO_STAGGER = 0.84;

function openingLights(params: URLSearchParams) {
  return params.get('wave') === '0'
    ? OpeningLights.Streets
    : OpeningLights.Wave;
}

function flapLetter(name: string, slot: number, turn: number) {
  return turn >= FLAP_TURNS
    ? name[slot]
    : LETTERS[(name.charCodeAt(slot) + turn * 5 + slot) % LETTERS.length];
}

export function createJourney(
  root: HTMLElement,
  onState: (id: CityId, mode: FlightMode) => void,
  onBoardReady: (ready: boolean) => void
) {
  const canvas = root.querySelector<HTMLCanvasElement>('[data-terrain]')!;
  const sky = root.querySelector<HTMLCanvasElement>('[data-lights]')!;
  const surface = root.querySelector<HTMLElement>('[data-look-surface]')!;
  const anchor = root.querySelector<HTMLElement>('[data-anchor]')!;
  const pin = root.querySelector<HTMLElement>('[data-marker]')!;
  let boardReady = false;
  const pinBody = pin.querySelector<HTMLElement>('[data-pin-body]')!;
  const board = root.querySelector<HTMLElement>('[data-board]')!;
  const glyphs = Array.from(
    board.querySelectorAll<HTMLElement>('[data-glyph]')
  );
  const flaps = Array.from(board.querySelectorAll<HTMLElement>('[data-flap]'));
  const cards = Array.from(
    root.querySelectorAll<HTMLButtonElement>('[data-print]')
  );
  const timeline = root.querySelector<HTMLInputElement>('[data-timeline]')!;
  const ticksPerSecond = 1 / Number(timeline.step);
  const clock = root.querySelector<HTMLOutputElement>('[data-clock]')!;
  const playback = root.querySelector<HTMLButtonElement>('[data-playback]')!;
  const currentToggle = root.querySelector<HTMLButtonElement>(
    '[data-current-toggle]'
  )!;
  const debugDot = root.querySelector<HTMLElement>('[data-crosshair]')!;
  const reduced = matchMedia(REDUCED_MOTION);
  const audio = createCabinAudio();
  const life = new AbortController();
  let request = new AbortController();
  let terrain: ReturnType<typeof createTerrain> | undefined;
  let readyCity: CityId | undefined;
  let network: StreetWave | undefined;
  let cloudRequest: AbortController | undefined;
  let pendingDeck: HTMLCanvasElement | undefined;
  let openingRequest: AbortController | undefined;
  let openingReady = false;
  const images: Partial<AirlinerImages> = {};
  const look = { x: 0, y: 0 },
    pointer = { x: 0, y: 0 };
  let drag: { id: number; x: number; y: number } | undefined;
  let previousTerrain: Frame | undefined;
  let previousCurrent: number | undefined;
  let previousUI: Frame | undefined;
  let id: CityId = FIRST_CITY;
  let originCode = '';
  const entry = readAtlasEntry(root);
  const params = new URLSearchParams(location.search);
  let lights = openingLights(params);
  let currentRequest: AbortController | undefined;
  let currentReady = false;
  let waveJoin = 0;
  const joinSeconds = 0.32;
  const studio = entry.studio;
  let flight = makeFlight(
    entry.arrived ? FlightMode.Arrived : FlightMode.Wake,
    cityCamera(id),
    cityCamera(id)
  );
  let elapsed = 0,
    previous: number | undefined,
    raf = 0;
  let paused = studio,
    booted = false,
    failed = false,
    probe = 0;
  let starting = false;
  let sound = false;
  let width = root.clientWidth,
    height = root.clientHeight;
  let mode = flight.mode;
  let boarding: ReturnType<typeof takeBoarding>;
  root.dataset.studio = String(studio);
  currentToggle.setAttribute(
    'aria-pressed',
    String(lights === OpeningLights.Wave)
  );
  onState(id, mode);

  function cancelClouds() {
    cloudRequest?.abort();
    cloudRequest = undefined;
  }
  async function prepareClouds() {
    if (
      !terrain ||
      images.deck ||
      pendingDeck ||
      cloudRequest ||
      mode === FlightMode.Arrived ||
      reduced.matches ||
      failed
    ) {
      return;
    }
    const controller = new AbortController();
    cloudRequest = controller;
    try {
      const layer = await terrain.clouds(controller.signal);
      controller.signal.throwIfAborted();
      pendingDeck = layer;
      paint();
    } catch {
      // Finish this flight in clear air if the volume is unavailable.
    }
  }
  function cancelCurrent() {
    currentRequest?.abort();
    currentRequest = undefined;
  }
  async function prepareCurrent() {
    if (
      lights !== OpeningLights.Wave ||
      !terrain ||
      currentReady ||
      currentRequest ||
      mode !== FlightMode.Wake ||
      reduced.matches
    ) {
      return;
    }
    const controller = new AbortController();
    currentRequest = controller;
    try {
      await terrain.prepareCurrent(controller.signal);
      controller.signal.throwIfAborted();
      currentReady = true;
      waveJoin = !paused && elapsed >= IGNITION_AT ? elapsed : 0;
    } catch {
      if (controller.signal.aborted) {
        return;
      }
      currentToggle.title =
        '파동 지도를 불러오지 못했습니다. 다시 누르면 재시도합니다.';
      applyCurrent(OpeningLights.Streets);
    } finally {
      if (currentRequest === controller) {
        currentRequest = undefined;
        previousTerrain = undefined;
        paint();
        schedule();
      }
    }
  }
  function applyCurrent(choice: OpeningLights) {
    lights = choice;
    currentToggle.setAttribute(
      'aria-pressed',
      String(choice === OpeningLights.Wave)
    );
    if (choice === OpeningLights.Wave) {
      currentToggle.removeAttribute('title');
      void prepareCurrent();
    } else {
      cancelCurrent();
    }
    previousTerrain = undefined;
    paint();
    schedule();
  }
  function readCurrent() {
    applyCurrent(openingLights(new URLSearchParams(location.search)));
  }
  function setCurrent(choice: OpeningLights) {
    const url = new URL(location.href);
    if (choice === OpeningLights.Wave) {
      url.searchParams.delete('wave');
    } else {
      url.searchParams.set('wave', '0');
    }
    window.history.replaceState(window.history.state, '', url);
    applyCurrent(choice);
  }
  function updateState(next: FlightMode) {
    mode = next;
    root.dataset.mode = next;
    onState(id, next);
    if (next === FlightMode.Arrived) {
      cancelClouds();
    } else {
      void prepareClouds();
    }
    if (next === FlightMode.Wake) {
      void prepareCurrent();
    } else {
      boarding?.cancel();
      cancelCurrent();
    }
  }

  function paintArrival(f: Frame) {
    const location = project(f.target, f.camera, width, height);
    anchor.style.transform =
      'translate(' +
      location.x.toFixed(2) +
      'px,' +
      location.y.toFixed(2) +
      'px)';
    if (f.pin !== previousUI?.pin) {
      pin.style.opacity = String(f.pin);
      pinBody.style.transform =
        'translateY(' +
        (1 - f.pin) * 10 +
        'px) scale(' +
        (0.82 + f.pin * 0.18) +
        ')';
    }
    const name = cities[id].name.toUpperCase();
    if (f.board !== previousUI?.board) {
      board.style.opacity = String(easeOut(clamp(f.board * 4)));
      board.style.transform =
        'translate(-50%,' + (1 - easeOut(clamp(f.board * 3))) * 8 + 'px)';
      let settled = true;
      glyphs.forEach((glyph, i) => {
        if (i >= name.length) {
          glyph.textContent = '';
          flaps[i].hidden = true;
          return;
        }
        const phase = clamp((f.board * 1.55 - i * 0.055) / 0.82);
        settled &&= phase === 1;
        const step = phase * FLAP_TURNS;
        const turn = Math.floor(step);
        const letter = flapLetter(name, i, phase === 0 ? 0 : turn + 1);
        if (glyph.textContent !== letter) {
          glyph.textContent = letter;
        }
        const flap = flaps[i];
        flap.hidden = phase === 0 || phase === 1;
        if (!flap.hidden) {
          const face = flap.firstElementChild!;
          const previousLetter = flapLetter(name, i, turn);
          if (face.textContent !== previousLetter) {
            face.textContent = previousLetter;
          }
          flap.style.transform = 'rotateX(' + -90 * (step - turn) + 'deg)';
        }
      });
      if (boardReady !== settled) {
        boardReady = settled;
        onBoardReady(settled);
      }
    }
    if (f.photos !== previousUI?.photos) {
      cards.forEach((card, i) => {
        const progress = easeOut(clamp((f.photos - i * PHOTO_STAGGER) / 1.45));
        card.style.opacity = String(progress);
        card.style.setProperty('--lift', String(1 - progress));
        card.inert = progress === 0;
      });
    }
    previousUI = f;
    if (studio) {
      root.dataset.pin = location.x.toFixed(2) + ',' + location.y.toFixed(2);
      root.dataset.range = f.camera.range.toFixed(3);
      root.dataset.focus =
        f.camera.lon.toFixed(6) + ',' + f.camera.lat.toFixed(6);
      root.dataset.elapsed = elapsed.toFixed(3);
      root.dataset.travel = f.routeTravel.toFixed(6);
      root.dataset.altitude =
        f.plane > 0 ? routePoint(f, f.routeTravel).altitude.toFixed(4) : '';
      root.dataset.bearing = f.camera.bearing.toFixed(3);
      root.dataset.pitch = f.camera.pitch.toFixed(3);
      root.dataset.follow = f.follow.toFixed(3);
      root.dataset.clarity = f.clarity.toFixed(3);
      root.dataset.roads = f.roads.toFixed(3);
      root.dataset.cloud = f.cloudCrossing.toFixed(3);
      debugDot.style.transform = anchor.style.transform;
      // A fractional last tick would leave End just short of the arrival.
      const lastTick = Math.ceil(flight.duration * ticksPerSecond);
      timeline.max = String(lastTick / ticksPerSecond);
      timeline.value =
        elapsed >= flight.duration ? timeline.max : String(elapsed);
      clock.value =
        elapsed.toFixed(2) + ' / ' + flight.duration.toFixed(2) + ' s';
      playback.textContent =
        paused || mode === FlightMode.Arrived ? '재생' : '정지';
    }
  }
  function paint() {
    // A newly matched preference can be visible during a frame before its change event.
    if (reduced.matches) {
      if (!request.signal.aborted) {
        request.abort();
      }
      if (mode !== FlightMode.Arrived) {
        finishFlight();
        audio.clear();
      }
      if (openingRequest && !openingReady) {
        releaseOpening();
      }
    }
    const f = sampleFlight(flight, elapsed, look);
    // A late download joins at a clear frame, so it never cuts into a running descent.
    if (pendingDeck && (paused || f.cloudCrossing <= 0.001)) {
      images.deck = pendingDeck;
      pendingDeck = undefined;
      previousTerrain = undefined;
    }
    const currentTime =
      lights === OpeningLights.Wave &&
      currentReady &&
      mode !== FlightMode.Arrived
        ? f.aurora?.time
        : undefined;
    if (currentTime !== undefined && f.aurora) {
      f.aurora.gain *= easeOut(clamp((currentTime - waveJoin) / joinSeconds));
      if (f.aurora.gain === 1 || f.aurora.age > 0) {
        f.wave = -1;
      }
    }
    if (
      openingReady &&
      flight.mode !== FlightMode.Wake &&
      (mode === FlightMode.Arrived || f.camera.range >= 170)
    ) {
      releaseOpening();
    }
    root.dataset.map =
      failed || (request.signal.aborted && readyCity !== id)
        ? 'still'
        : readyCity === id
          ? 'ready'
          : 'loading';
    const still = failed || (mode === FlightMode.Arrived && readyCity !== id);
    root.dataset.still = String(still);
    if (f.clarity !== previousUI?.clarity) {
      canvas.style.filter =
        f.clarity === 1
          ? 'none'
          : 'blur(' +
            ((1 - f.clarity) * 5).toFixed(2) +
            'px) brightness(' +
            (0.68 + 0.32 * f.clarity).toFixed(3) +
            ')';
    }
    const old = previousTerrain;
    if (
      !still &&
      f.eye > 0 &&
      terrain &&
      (!old ||
        currentTime !== previousCurrent ||
        f.cloudCrossing !== old.cloudCrossing ||
        f.descentCloudTravel !== old.descentCloudTravel ||
        f.roads !== old.roads ||
        f.wave !== old.wave ||
        f.camera.range !== old.camera.range ||
        f.camera.lat !== old.camera.lat ||
        f.camera.lon !== old.camera.lon ||
        f.camera.bearing !== old.camera.bearing ||
        f.camera.pitch !== old.camera.pitch ||
        f.camera.framing !== old.camera.framing ||
        f.camera.lateral !== old.camera.lateral ||
        f.camera.panX !== old.camera.panX ||
        f.camera.trim !== old.camera.trim)
    ) {
      terrain.draw(
        f,
        width,
        height,
        Math.min(devicePixelRatio, MAX_DPR),
        probe
      );
      previousTerrain = f;
      if (currentTime !== undefined) {
        terrain.drawCurrent(
          f,
          width,
          height,
          currentTime,
          paused ? pointer : look
        );
      }
      previousCurrent = currentTime;
    }
    const hasLights =
      f.eye < 1 || f.plane > 0 || f.route > 0.005 || f.wave >= 0;
    if (hasLights || sky.dataset.active === 'true') {
      drawLights(
        sky,
        f,
        width,
        height,
        Math.min(devicePixelRatio, MAX_DPR),
        { from: originCode, to: cities[id].code },
        mode === FlightMode.Wake && !openingReady && !flight.boarding
          ? {}
          : images,
        network
      );
      sky.dataset.active = String(hasLights);
      if (boarding && images.jet && mode === FlightMode.Wake) {
        boarding.reveal();
      }
    }
    const previousFrame = previousUI;
    paintArrival(f);
    if (sound && !paused && !document.hidden && mode !== FlightMode.Arrived) {
      audio.scene(
        f.pin > 0 ? CabinCue.Landing : f.eye < 1 ? CabinCue.Cabin : CabinCue.Fly
      );
      if (previousFrame) {
        if (previousFrame.pin === 0 && f.pin > 0) {
          audio.arrival();
        }
        const cells = cities[id].name.length;
        if (
          !boardReady &&
          Math.floor(f.board * cells) > Math.floor(previousFrame.board * cells)
        ) {
          audio.click();
        }
      }
    } else {
      audio.scene(CabinCue.Quiet);
    }
  }

  function playbackLimit() {
    if (mode !== FlightMode.Wake) {
      return mode === FlightMode.Transfer && !images.jet ? 0 : flight.duration;
    }
    if (!images.jet || !openingReady) {
      return 0;
    }
    return readyCity === id ? flight.duration : DESCENT_AT;
  }
  function schedule() {
    if (
      !boarding &&
      !raf &&
      !document.hidden &&
      !paused &&
      (booted ||
        mode === FlightMode.Wake ||
        openingReady ||
        readyCity !== undefined) &&
      elapsed < playbackLimit() &&
      mode !== FlightMode.Arrived
    ) {
      raf = requestAnimationFrame(tick);
    }
  }
  function tick(now: number) {
    raf = 0;
    const limit = playbackLimit();
    if (previous !== undefined) {
      const dt = flightStep((now - previous) / 1000);
      elapsed = Math.min(limit, elapsed + dt);
      const response = 1 - Math.exp(-9 * dt);
      look.x += (pointer.x - look.x) * response;
      look.y += (pointer.y - look.y) * response;
    }
    previous = elapsed >= limit ? undefined : now;
    if (elapsed >= flight.duration) {
      updateState(FlightMode.Arrived);
    }
    paint();
    schedule();
  }
  function resetClock() {
    cancelAnimationFrame(raf);
    raf = 0;
    previous = undefined;
    audio.cancelCues();
  }
  function finishFlight() {
    resetClock();
    elapsed = flight.duration;
    updateState(FlightMode.Arrived);
  }
  function settle() {
    finishFlight();
    paint();
  }
  function landNow() {
    const announce =
      mode !== FlightMode.Arrived && (previousUI?.pin ?? 0) === 0;
    settle();
    if (announce && sound && !document.hidden) {
      audio.arrival();
    }
  }
  async function loadCity() {
    request.abort();
    request = new AbortController();
    const signal = request.signal;
    if (!terrain || failed) {
      return;
    }
    try {
      const area = cities[id].area;
      await terrain.city(
        id,
        maps[id],
        { key: area, sheet: regions[area] },
        signal
      );
      signal.throwIfAborted();
      readyCity = id;
      previousTerrain = undefined;
      paint();
      schedule();
    } catch {
      if (!signal.aborted && !life.signal.aborted) {
        readyCity = undefined;
        request.abort();
        settle();
      }
    }
  }
  function select(next: CityId, action = CityAction.Fly) {
    if (next === id) {
      if (mode !== FlightMode.Arrived) {
        landNow();
      }
      return;
    }
    const destination = cityCamera(next);
    const nextFlight =
      action === CityAction.OpenAlbum || reduced.matches || failed
        ? makeFlight(FlightMode.Arrived, destination, destination)
        : retargetFlight(flight, elapsed, destination, look);
    resetClock();
    resetLook();
    if (!openingReady) {
      releaseOpening();
    }
    previousUI = undefined;
    originCode = mode === FlightMode.Arrived ? cities[id].code : '';
    id = next;
    elapsed = 0;
    paused = false;
    flight = nextFlight;
    updateState(flight.mode);
    if (!reduced.matches) {
      if (!terrain && !failed) {
        void start();
      } else {
        void loadCity();
      }
    }
    paint();
    if (mode === FlightMode.Arrived && sound && !document.hidden) {
      audio.arrival();
    }
    schedule();
  }
  function visibility() {
    resetClock();
    audio.clear();
    if (!document.hidden) {
      paint();
      schedule();
    }
  }
  function contextLost(event: Event) {
    event.preventDefault();
    failed = true;
    request.abort();
    settle();
  }
  function resize() {
    width = root.clientWidth;
    height = root.clientHeight;
    previousTerrain = undefined;
    paint();
  }
  function resetLook() {
    drag = undefined;
    pointer.x = pointer.y = look.x = look.y = 0;
  }
  function aimAt(x: number, y: number) {
    if (pointer.x === x && pointer.y === y) {
      return;
    }
    pointer.x = x;
    pointer.y = y;
    if (paused && previousCurrent !== undefined && !raf) {
      raf = requestAnimationFrame(() => {
        raf = 0;
        previousTerrain = undefined;
        paint();
      });
    }
  }
  function lookAround(event: PointerEvent) {
    if (
      (paused && previousCurrent === undefined) ||
      mode === FlightMode.Arrived ||
      reduced.matches
    ) {
      return;
    }
    if (event.pointerType !== 'mouse') {
      if (drag?.id === event.pointerId) {
        aimAt(
          2 * clamp(0.5 + (event.clientX - drag.x) / (width * 0.6)) - 1,
          2 * clamp(0.5 + (event.clientY - drag.y) / (height * 0.6)) - 1
        );
      }
      return;
    }
    if (
      event.target instanceof Element &&
      event.target.closest('button, nav, aside, a, input, [data-board]')
    ) {
      centerLook();
      return;
    }
    const bounds = root.getBoundingClientRect();
    aimAt(
      2 * clamp((event.clientX - bounds.left) / width) - 1,
      2 * clamp((event.clientY - bounds.top) / height) - 1
    );
  }
  function startDrag(event: PointerEvent) {
    if (
      event.pointerType === 'mouse' ||
      !event.isPrimary ||
      (paused && previousCurrent === undefined) ||
      mode === FlightMode.Arrived ||
      reduced.matches
    ) {
      return;
    }
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    surface.setPointerCapture(event.pointerId);
  }
  function endDrag(event: PointerEvent) {
    if (drag?.id === event.pointerId) {
      drag = undefined;
      centerLook();
    }
  }
  function centerLook() {
    aimAt(0, 0);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(root);
  reduced.addEventListener('change', paint);
  window.addEventListener('popstate', readCurrent);
  document.addEventListener('visibilitychange', visibility);
  canvas.addEventListener('webglcontextlost', contextLost);
  const unlock = () => {
    if (sound) {
      audio.unlock();
    }
  };
  root.addEventListener('pointerdown', unlock);
  root.addEventListener('keydown', unlock);
  surface.addEventListener('pointerdown', startDrag);
  surface.addEventListener('lostpointercapture', endDrag);
  root.addEventListener('pointermove', lookAround, { passive: true });
  root.addEventListener('pointerleave', centerLook);
  root.dataset.mode = mode;
  paint();

  function releaseOpening() {
    openingRequest?.abort();
    openingRequest = undefined;
    openingReady = false;
    network = undefined;
    terrain?.releaseOpening();
  }
  async function loadNetwork(signal: AbortSignal) {
    try {
      const response = await fetch('/travel-atlas/maps/opening-wave.json', {
        signal,
      });
      if (response.ok) {
        const graph: StreetWave = await response.json();
        signal.throwIfAborted();
        network = graph;
        paint();
      }
    } catch {
      /* The underlying illuminated roads remain visible. */
    }
  }
  async function loadOpening() {
    if (!terrain || openingRequest) {
      return;
    }
    openingRequest = new AbortController();
    const { signal } = openingRequest;
    void loadNetwork(signal);
    try {
      await terrain.opening(openingSheet, signal);
      signal.throwIfAborted();
      openingReady = true;
      previousTerrain = undefined;
      paint();
      schedule();
    } catch {
      if (!signal.aborted) {
        settle();
      }
    }
  }
  async function loadImage(view: 'cloud' | 'wisp', src: string) {
    const image = new Image();
    image.src = src;
    try {
      await image.decode();
      if (!life.signal.aborted) {
        images[view] = image;
      }
    } catch {
      /* A failed illustration must not prevent Skip or navigation. */
    }
    if (!life.signal.aborted) {
      paint();
      schedule();
    }
  }
  async function start() {
    if (starting || life.signal.aborted) {
      return;
    }
    starting = true;
    booted = false;
    schedule();
    try {
      const [{ createTerrain }, jet] = await Promise.all([
        import('@/components/travel-atlas/lib/terrain'),
        import('@/components/travel-atlas/lib/airliner').then(
          async ({ loadAircraft, createAirliner }) => {
            const aircraft = await loadAircraft(life.signal);
            return () => createAirliner(contextLost, aircraft);
          }
        ),
      ]);
      if (life.signal.aborted) {
        return;
      }
      if (reduced.matches) {
        starting = false;
        booted = true;
        root.dataset.booted = 'true';
        paint();
        return;
      }
      terrain = createTerrain(canvas);
      images.jet = jet();
      if (boarding) {
        paint();
      }
      void prepareCurrent();
      void prepareClouds();
      await Promise.all([
        terrain
          .sky(life.signal)
          .then(() => {
            if (!life.signal.aborted) {
              previousTerrain = undefined;
              paint();
            }
          })
          .catch(() => {
            /* The world remains usable under a clear sky. */
          }),
        flight.mode === FlightMode.Wake ? loadOpening() : undefined,
        terrain.world(life.signal).then(() => {
          if (!life.signal.aborted) {
            previousTerrain = undefined;
            paint();
          }
        }),
        loadCity(),
        loadImage('wisp', '/travel-atlas/cloud-wisp.webp'),
        loadImage('cloud', '/travel-atlas/cloud-bank.webp'),
      ]);
    } catch {
      if (!life.signal.aborted) {
        failed = true;
        settle();
      }
    }
    if (!life.signal.aborted) {
      booted = true;
      root.dataset.booted = 'true';
      paint();
      schedule();
    }
  }
  void Promise.resolve().then(() => {
    if (life.signal.aborted) {
      return;
    }
    audio.board(() => {
      if (!life.signal.aborted) {
        paint();
      }
    });
    const passage = takeBoarding();
    if (passage && mode === FlightMode.Wake && !studio && !reduced.matches) {
      const bounds = root.getBoundingClientRect();
      const focus = {
        x: passage.focus.x - bounds.left,
        y: passage.focus.y - bounds.top,
      };
      flight = frameBoarding(flight, focus, width, height);
      boarding = passage;
      void passage.finished.then(() => {
        boarding = undefined;
        if (!life.signal.aborted) {
          schedule();
        }
      });
    } else {
      passage?.cancel();
    }
    if (flight.mode === FlightMode.Arrived) {
      booted = true;
      root.dataset.booted = 'true';
      paint();
    } else {
      void start();
    }
  });

  return {
    select,
    skip: landNow,
    strikeFlap() {
      if (sound && boardReady && !document.hidden && !reduced.matches) {
        audio.click();
      }
    },
    sound(preference: SoundPreference) {
      sound = preference === SoundPreference.Enabled;
      if (!sound) {
        audio.clear();
      }
      paint();
    },
    unlock() {
      audio.unlock();
    },
    seek(value: number) {
      if (!studio || reduced.matches) {
        return;
      }
      resetClock();
      resetLook();
      audio.clear();
      paused = true;
      waveJoin = 0;
      elapsed = Math.min(flight.duration, Math.max(0, value));
      updateState(
        elapsed >= flight.duration ? FlightMode.Arrived : flight.mode
      );
      paint();
    },
    toggle() {
      if (!studio || reduced.matches) {
        return;
      }
      resetClock();
      if (mode === FlightMode.Arrived && flight.duration > 0) {
        elapsed = 0;
        paused = false;
        updateState(flight.mode);
      } else {
        paused = !paused;
      }
      paint();
      schedule();
    },
    replay() {
      if (!studio || reduced.matches) {
        return;
      }
      resetClock();
      resetLook();
      waveJoin = 0;
      originCode = '';
      id = FIRST_CITY;
      elapsed = 0;
      paused = false;
      flight = makeFlight(FlightMode.Wake, cityCamera(id), cityCamera(id));
      updateState(flight.mode);
      if (!terrain && !failed) {
        void start();
      } else {
        void loadCity();
        void loadOpening();
      }
      paint();
      schedule();
    },
    probe() {
      probe = 1 - probe;
      debugDot.hidden = !probe;
      previousTerrain = undefined;
      paint();
    },
    toggleCurrent() {
      if (studio) {
        setCurrent(
          lights === OpeningLights.Wave
            ? OpeningLights.Streets
            : OpeningLights.Wave
        );
      }
    },
    destroy() {
      life.abort();
      boarding?.cancel();
      cancelClouds();
      cancelCurrent();
      releaseOpening();
      request.abort();
      resetClock();
      audio.destroy();
      images.jet?.destroy();
      terrain?.destroy();
      observer.disconnect();
      reduced.removeEventListener('change', paint);
      window.removeEventListener('popstate', readCurrent);
      document.removeEventListener('visibilitychange', visibility);
      canvas.removeEventListener('webglcontextlost', contextLost);
      root.removeEventListener('pointerdown', unlock);
      root.removeEventListener('keydown', unlock);
      surface.removeEventListener('pointerdown', startDrag);
      surface.removeEventListener('lostpointercapture', endDrag);
      root.removeEventListener('pointermove', lookAround);
      root.removeEventListener('pointerleave', centerLook);
    },
  };
}
