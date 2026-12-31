import { takeBoardingAudio } from '@/components/boarding';

export enum CabinCue {
  Quiet,
  Cabin,
  Fly,
  Landing,
}

const FLAP_SECONDS = 0.078;
const FLAP_RATES = [1, 0.953, 1.036, 0.981, 1.017];

// A dry pawl strike followed by the plastic leaf hitting the hollow case.
function makeFlapBuffer(ctx: AudioContext) {
  const buffer = ctx.createBuffer(
    1,
    Math.ceil(ctx.sampleRate * FLAP_SECONDS),
    ctx.sampleRate
  );
  const samples = buffer.getChannelData(0);
  let previous = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / ctx.sampleRate;
    const white = Math.random() * 2 - 1;
    const edge = (white - previous) * 0.5;
    previous = white;
    const pawl =
      (edge * 0.86 + 0.22 * Math.sin(2 * Math.PI * 2180 * t)) *
      Math.exp(-t * 630);
    const hit = Math.max(0, t - 0.011);
    const shell =
      (0.45 * Math.sin(2 * Math.PI * 710 * hit) +
        0.27 * Math.sin(2 * Math.PI * 1260 * hit)) *
      Math.exp(-hit * 155);
    const stop =
      (shell + white * 0.49 * Math.exp(-hit * 420)) * Math.min(1, hit * 3200);
    samples[i] = Math.tanh(pawl + stop) * Math.min(1, t * 6000);
  }
  return buffer;
}

export function createCabinAudio() {
  let context: AudioContext | undefined;
  let noise: AudioBuffer | undefined;
  let flap: AudioBuffer | undefined;
  let lastStrike = -Infinity;
  let tooth = 0;
  let bed:
    | {
        source: AudioBufferSourceNode;
        filter: BiquadFilterNode;
        level: GainNode;
      }
    | undefined;
  let mode = CabinCue.Quiet;
  const voices = new Map<AudioScheduledSourceNode, GainNode>();
  const fadingBeds = new Map<AudioBufferSourceNode, GainNode>();

  function unlock() {
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') {
        void context.resume().catch(() => {});
      }
    } catch {
      /* The silent version uses the same visual cues. */
    }
  }
  function airBuffer(ctx: AudioContext) {
    if (noise) {
      return noise;
    }
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < samples.length; i++) {
      last = (last + 0.09 * (Math.random() * 2 - 1)) / 1.09;
      samples[i] = last * 2.5;
    }
    return noise;
  }
  function startBed(ctx: AudioContext) {
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const level = ctx.createGain();
    source.buffer = airBuffer(ctx);
    source.loop = true;
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    level.gain.value = 0;
    source.connect(filter).connect(level).connect(ctx.destination);
    source.onended = () => {
      fadingBeds.delete(source);
      source.disconnect();
      filter.disconnect();
      level.disconnect();
    };
    source.start();
    return { source, filter, level };
  }
  function releaseBed(seconds: number) {
    if (context && bed) {
      const now = context.currentTime;
      bed.level.gain.setTargetAtTime(0, now, seconds / 6);
      fadingBeds.set(bed.source, bed.level);
      bed.source.stop(now + seconds);
      bed = undefined;
    }
    mode = CabinCue.Quiet;
  }
  function scene(cue: CabinCue) {
    if (mode === cue || !context || context.state !== 'running') {
      return;
    }
    if (cue === CabinCue.Quiet) {
      releaseBed(0.65);
      return;
    }
    bed ??= startBed(context);
    const now = context.currentTime;
    const [cutoff, gain, decay] =
      cue === CabinCue.Fly
        ? [760, 0.15, 0.15]
        : cue === CabinCue.Landing
          ? [260, 0.034, 0.25]
          : [220, 0.08, 0.09];
    bed.filter.frequency.setTargetAtTime(cutoff, now, decay);
    bed.level.gain.setTargetAtTime(gain, now, decay);
    mode = cue;
  }

  function playVoice(
    ctx: AudioContext,
    source: AudioScheduledSourceNode,
    level: GainNode,
    start: number,
    end: number
  ) {
    source.connect(level).connect(ctx.destination);
    voices.set(source, level);
    source.onended = () => {
      voices.delete(source);
      source.disconnect();
      level.disconnect();
    };
    source.start(start);
    source.stop(end);
  }
  function cancelCues() {
    if (!context) {
      return;
    }
    const now = context.currentTime;
    for (const [source, level] of voices) {
      if (typeof level.gain.cancelAndHoldAtTime === 'function') {
        level.gain.cancelAndHoldAtTime(now);
      } else {
        const gain = level.gain.value;
        level.gain.cancelScheduledValues(now);
        level.gain.setValueAtTime(gain, now);
      }
      level.gain.setTargetAtTime(0, now, 0.005);
      source.stop(now + 0.025);
    }
  }
  function click() {
    if (!context || context.state !== 'running') {
      return;
    }
    const now = context.currentTime;
    if (now - lastStrike < 0.012) {
      return;
    }
    lastStrike = now;
    flap ??= makeFlapBuffer(context);
    const leaf = context.createBufferSource();
    const level = context.createGain();
    const rate = FLAP_RATES[tooth++ % FLAP_RATES.length];
    leaf.buffer = flap;
    leaf.playbackRate.value = rate;
    level.gain.value = 0.23;
    playVoice(context, leaf, level, now, now + flap.duration / rate);
  }
  function arrival() {
    if (!context || context.state !== 'running') {
      return;
    }
    const now = context.currentTime;
    for (const [offset, frequency, duration] of [
      [0, 659.25, 0.48],
      [0.245, 493.88, 0.64],
    ]) {
      const osc = context.createOscillator(),
        amp = context.createGain();
      const start = now + offset;
      osc.type = 'sine';
      amp.gain.value = 0;
      osc.frequency.value = frequency;
      amp.gain.setValueAtTime(0, start);
      amp.gain.linearRampToValueAtTime(0.082, start + 0.018);
      amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      playVoice(context, osc, amp, start, start + duration);
    }
  }
  function clear() {
    cancelCues();
    if (context) {
      const now = context.currentTime;
      for (const [source, level] of fadingBeds) {
        level.gain.setTargetAtTime(0, now, 0.006);
        source.stop(now + 0.04);
      }
    }
    releaseBed(0.04);
  }
  return {
    board(onReady: () => void) {
      const audio = takeBoardingAudio();
      if (audio) {
        context = audio.context;
        void audio.ready.then(onReady, () => {});
      }
    },
    unlock,
    scene,
    arrival,
    click,
    cancelCues,
    clear,
    destroy() {
      clear();
      if (context && context.state !== 'closed') {
        void context.close().catch(() => {});
      }
    },
  };
}
