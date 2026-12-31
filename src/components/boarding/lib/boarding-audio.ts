import { useSoundStore } from '@/components/sound';

interface BoardingAudio {
  context: AudioContext;
  ready: Promise<void>;
}

let pending: { audio: BoardingAudio; release: () => void } | undefined;

export function takeBoardingAudio() {
  const reservation = pending;
  pending = undefined;
  reservation?.release();
  return reservation?.audio;
}

export function cancelBoardingAudio() {
  const audio = takeBoardingAudio();
  if (audio) {
    void audio.context.close().catch(() => {});
  }
}

export function prepareBoardingAudio() {
  if (!useSoundStore.getState().isSoundEnabled) {
    return;
  }
  if (pending) {
    return pending.audio;
  }

  let context: AudioContext;
  try {
    context = new AudioContext({ latencyHint: 'interactive' });
  } catch {
    return;
  }
  // Request playback while the trusted ticket activation is still on the stack.
  async function wake() {
    if (context.state !== 'running') {
      await context.resume();
    }
  }
  const audio = { context, ready: wake() };
  const life = new AbortController();
  const unsubscribe = useSoundStore.subscribe(({ isSoundEnabled }) => {
    if (!isSoundEnabled) {
      cancelBoardingAudio();
    }
  });
  window.addEventListener('pagehide', cancelBoardingAudio, {
    signal: life.signal,
  });
  window.addEventListener('popstate', cancelBoardingAudio, {
    signal: life.signal,
  });
  pending = {
    audio,
    release() {
      life.abort();
      unsubscribe();
    },
  };
  void audio.ready.catch(() => {
    if (pending?.audio === audio) {
      cancelBoardingAudio();
    }
  });
  return audio;
}
