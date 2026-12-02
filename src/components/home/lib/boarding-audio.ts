import { prepareBoardingAudio, SEAM_RELEASE_MS } from '@/components/boarding';
import { useSoundStore } from '@/components/sound';

const sampleRate = 24_000;
const duration = 0.22;
// The last perforation parts 36% into the stub's 320 ms rotation.
const release = SEAM_RELEASE_MS / 1000;
const fibers = [
  [0.012, 0.13],
  [0.029, 0.2],
  [0.046, 0.29],
  [0.058, 0.18],
  [0.072, 0.42],
  [0.081, 0.3],
  [0.094, 0.53],
  [0.103, 0.37],
  [release, 0.93],
  [0.121, 0.32],
  [0.138, 0.16],
] as const;

function paperBuffer(context: AudioContext) {
  const buffer = context.createBuffer(1, duration * sampleRate, sampleRate);
  const samples = buffer.getChannelData(0);
  let seed = 1937;
  let body = 0,
    surface = 0,
    crackle = 0,
    next = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const noise = seed / 0x80000000 - 1;
    body += 0.12 * (noise - body);
    surface += 0.74 * (noise - surface);
    const fiber = fibers[next];
    if (fiber && t >= fiber[0]) {
      crackle += fiber[1];
      next++;
    }
    const pull = Math.min(1, t / 0.035) * Math.max(0, 1 - t / release);
    const free = Math.max(0, t - release);
    const flutter = Math.min(1, free * 220) * Math.exp(-free * 41);
    const rasp = surface - body;
    samples[i] =
      ((0.23 * pull + 0.74 * crackle) * rasp +
        body * (0.29 * pull + 0.75 * flutter)) *
      Math.min(1, (duration - t) / 0.012);
    crackle *= 0.992;
  }
  return buffer;
}

export function playBoardingTear(signal: AbortSignal) {
  if (signal.aborted) {
    return;
  }
  const pressed = performance.now();
  const audio = prepareBoardingAudio();
  if (!audio) {
    return;
  }
  const { context, ready } = audio;
  let source: AudioBufferSourceNode | undefined;
  let finished = false;
  const unsubscribe = useSoundStore.subscribe(({ isSoundEnabled }) => {
    if (!isSoundEnabled) {
      finish();
    }
  });
  function finish() {
    if (finished) {
      return;
    }
    finished = true;
    unsubscribe();
    signal.removeEventListener('abort', finish);
    source?.disconnect();
  }
  signal.addEventListener('abort', finish, { once: true });

  try {
    source = context.createBufferSource();
    source.buffer = paperBuffer(context);
    source.connect(context.destination);
    source.onended = finish;
    function play() {
      if (finished || !source) {
        return;
      }
      const offset = (performance.now() - pressed) / 1000;
      if (offset >= duration) {
        finish();
        return;
      }
      source.start(0, offset);
    }
    if (context.state === 'running') {
      play();
    } else {
      void ready.then(play).catch(finish);
    }
  } catch {
    finish();
  }
}
