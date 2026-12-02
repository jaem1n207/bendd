import styles from '@/components/boarding/ui/passage.module.css';
import { flightBaseline } from '@/lib/flight-framing';

export const SEAM_RELEASE_MS = 115;
const dissolveMs = 180;
const routeWaitMs = 8000;
const rendererWaitMs = 1800;

interface Passage {
  focus: { x: number; y: number };
  finished: Promise<void>;
  commit: () => void;
  enter: () => void;
  reveal: () => void;
  cancel: () => void;
}

let departing: Passage | undefined;

export function takeBoarding() {
  const passage = departing;
  departing = undefined;
  passage?.enter();
  return passage;
}

function element(className: string) {
  const node = document.createElement('span');
  node.className = className;
  return node;
}

export function beginBoarding(
  ticket: HTMLElement,
  stub: HTMLElement,
  press: Pick<MouseEvent, 'clientX' | 'clientY'>
) {
  const face = stub.firstElementChild;
  const code = stub.querySelector<HTMLElement>('[data-ticket-barcode]');
  if (!(face instanceof HTMLElement) || !code || !stub.animate) {
    return;
  }
  const print = { face, code };
  departing?.cancel();
  const width = window.innerWidth,
    height = window.innerHeight;
  const focus = {
    x: width * 0.45,
    y: height * flightBaseline(width, height),
  };
  const root = element(styles.passage);
  root.dataset.boardingBridge = '';
  root.dataset.phase = 'tear';
  root.inert = true;
  root.setAttribute('aria-hidden', 'true');
  const source = code.getBoundingClientRect();
  const bounds = ticket.getBoundingClientRect();
  ticket.style.setProperty('--check-from', press.clientX - bounds.left + 'px');
  ticket.style.setProperty(
    '--check-to',
    source.left + source.width / 2 - bounds.left + 'px'
  );
  root.style.setProperty('--source-x', press.clientX + 'px');
  root.style.setProperty('--source-y', press.clientY + 'px');
  root.style.setProperty('--focus-x', focus.x + 'px');
  root.style.setProperty('--focus-y', focus.y + 'px');
  const shade = element(styles.night);
  const across = element(styles.axis);
  const down = element(styles.axis);
  const fold = element(styles.fold);
  const stock = element(ticket.className + ' ' + styles.stock);
  const windows = element(styles.windows);
  windows.dataset.boardingGlint = '';
  const sheet = face.cloneNode(true);
  stock.append(sheet);
  fold.append(stock);
  down.append(fold, windows);
  across.append(down);
  root.append(shade, across);
  document.body.append(root);

  const life = new AbortController();
  let landed = false,
    ready = false,
    dissolving = false;
  const finished = new Promise<void>(resolve =>
    life.signal.addEventListener('abort', () => resolve(), { once: true })
  );
  const liftTimer = window.setTimeout(lift, SEAM_RELEASE_MS);
  let deadline = window.setTimeout(dissolve, routeWaitMs);
  const passage: Passage = {
    focus,
    finished,
    cancel,
    commit() {
      if (!life.signal.aborted && !dissolving) {
        lift();
        departing = passage;
      }
    },
    enter() {
      window.clearTimeout(deadline);
      deadline = window.setTimeout(dissolve, rendererWaitMs);
      root.dataset.attached = '';
    },
    reveal() {
      ready = true;
      uncover();
    },
  };

  function cancel() {
    if (life.signal.aborted) {
      return;
    }
    life.abort();
    window.clearTimeout(liftTimer);
    window.clearTimeout(deadline);
    if (departing === passage) {
      departing = undefined;
    }
    delete stub.dataset.inTransit;
    ticket.style.removeProperty('--check-from');
    ticket.style.removeProperty('--check-to');
    root
      .getAnimations({ subtree: true })
      .forEach(animation => animation.cancel());
    root.remove();
  }
  function uncover() {
    if (landed && ready) {
      dissolve();
    }
  }
  function dissolve() {
    if (dissolving || life.signal.aborted) {
      return;
    }
    window.clearTimeout(deadline);
    if (departing === passage) {
      departing = undefined;
    }
    dissolving = true;
    root.dataset.phase = 'reveal';
    const release = root.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: dissolveMs,
      easing: 'cubic-bezier(.32,0,.25,1)',
      fill: 'forwards',
    });
    void release.finished.then(cancel, cancel);
    deadline = window.setTimeout(cancel, dissolveMs + 100);
  }
  function lift() {
    if (root.dataset.phase !== 'tear' || life.signal.aborted) {
      return;
    }
    const barcode = print.code.getBoundingClientRect();
    const x = barcode.left + barcode.width / 2,
      y = barcode.top + barcode.height / 2;
    const tilt = new DOMMatrixReadOnly(getComputedStyle(stub).transform);
    const degrees = (Math.atan2(tilt.b, tilt.a) * 180) / Math.PI;
    Object.assign(stock.style, {
      width: print.face.clientWidth + 'px',
      height: print.face.clientHeight + 'px',
      left: -(print.code.offsetLeft + print.code.offsetWidth / 2) + 'px',
      top: -(print.code.offsetTop + print.code.offsetHeight / 2) + 'px',
      fontFamily: getComputedStyle(ticket).fontFamily,
    });
    const distance = Math.hypot(focus.x - x, focus.y - y);
    const duration = Math.min(620, Math.max(410, 325 + distance * 0.43));
    root.style.setProperty('--glide', duration + 'ms');
    root.style.setProperty('--tilt', degrees + 'deg');
    root.style.setProperty('--barcode', barcode.width + 'px');
    stub.dataset.inTransit = '';
    root.dataset.phase = 'glide';
    const travel = (
      node: HTMLElement,
      axis: 'X' | 'Y',
      from: number,
      to: number,
      easing: string
    ) =>
      node.animate(
        [from, to].map(v => ({
          transform: 'translate' + axis + '(' + v + 'px)',
        })),
        { duration, easing, fill: 'both' }
      );
    travel(across, 'X', x, focus.x, 'cubic-bezier(.32,.05,.22,1)');
    const ground = travel(down, 'Y', y, focus.y, 'cubic-bezier(.53,0,.23,1)');
    void ground.finished.then(
      () => {
        landed = true;
        uncover();
      },
      () => {}
    );
  }

  const { signal } = life;
  window.addEventListener('pagehide', cancel, { signal });
  window.addEventListener('popstate', cancel, { signal });
  window.addEventListener('resize', cancel, { signal });
  window
    .matchMedia('(prefers-reduced-motion: reduce)')
    .addEventListener('change', cancel, { signal });
  document.addEventListener('keydown', cancel, { signal });
  document.addEventListener(
    'pointerdown',
    event => {
      if (event.target instanceof Node && !ticket.contains(event.target)) {
        cancel();
      }
    },
    { signal, capture: true }
  );
  return passage;
}
