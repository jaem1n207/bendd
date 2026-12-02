import { act, fireEvent, render, screen } from '@testing-library/react';
import Link from 'next/link';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AtlasBoardingPass } from '@/components/home/ui/atlas-boarding-pass';
import { useSoundStore } from '@/components/sound';
import { createCabinAudio } from '@/components/travel-atlas/lib/cabin-audio';

const router = vi.hoisted(() => ({ prefetch: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const atlas = '/travel-atlas';
const nativeClick = vi.fn((event: MouseEvent) => {
  const handled = event.defaultPrevented;
  event.preventDefault();
  return handled;
});
let release: () => void;
let cancel: () => void;
let reduced = false;
const animations = vi.fn();

function ticket() {
  return screen.getByRole('link', { name: /Travel Atlas/ });
}

function stubAudio(resume?: () => Promise<void>) {
  const open = vi.fn();
  const start = vi.fn();
  const close = vi.fn(async () => {});
  const source = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    start,
    onended: () => {},
  };
  class TestAudioContext {
    state = resume ? 'suspended' : 'running';
    resume = resume;
    close = close;
    constructor() {
      open();
    }
    createBuffer(_channels: number, frames: number) {
      return { getChannelData: () => new Float32Array(frames) };
    }
    createBufferSource() {
      return source;
    }
  }
  vi.stubGlobal('AudioContext', TestAudioContext);
  return { open, start, close, finishPaper: () => source.onended?.() };
}

beforeEach(() => {
  vi.clearAllMocks();
  reduced = false;
  const finished = new Promise<void>((resolve, reject) => {
    release = resolve;
    cancel = () => reject(new DOMException('Canceled', 'AbortError'));
  });
  animations.mockReturnValue([{ finished }]);
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value: animations,
  });
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  document.addEventListener('click', nativeClick);
});

afterEach(() => {
  useSoundStore.getState().setSoundEnabled(false);
  document.removeEventListener('click', nativeClick);
  Reflect.deleteProperty(Element.prototype, 'getAnimations');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Travel Atlas boarding', () => {
  it('starts loading on a confirmed tap and opens once at the tear, including a double tap', async () => {
    render(<AtlasBoardingPass />);
    const link = ticket();
    fireEvent.pointerEnter(link);
    fireEvent.touchStart(link);
    fireEvent.focus(link);
    expect(router.prefetch).not.toHaveBeenCalled();
    fireEvent.click(link, { detail: 1 });
    fireEvent.click(link, { detail: 2 });
    expect(router.prefetch.mock.calls).toEqual([[atlas]]);
    expect(router.push).not.toHaveBeenCalled();
    await act(async () => release());
    expect(router.push.mock.calls).toEqual([[atlas]]);
  });

  it('leaves keyboard, modified clicks and reduced motion to the link', () => {
    render(<AtlasBoardingPass />);
    const link = ticket();
    fireEvent.click(link, { detail: 0 });
    fireEvent.click(link, { detail: 1, metaKey: true });
    fireEvent.click(link, { detail: 1, ctrlKey: true });
    reduced = true;
    fireEvent.click(link, { detail: 1 });
    expect(link.getAttribute('href')).toBe(atlas);
    expect(nativeClick.mock.results.map(result => result.value)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(router.prefetch).not.toHaveBeenCalled();
  });

  it('plays one paper tear on an enabled tap and silences it when boarding is canceled', () => {
    const { open, start, close } = stubAudio();
    const { unmount } = render(<AtlasBoardingPass />);
    const link = ticket();
    fireEvent.click(link, { detail: 1 });
    expect(open).not.toHaveBeenCalled();
    fireEvent(window, new PopStateEvent('popstate'));
    useSoundStore.getState().setSoundEnabled(true);
    fireEvent.pointerEnter(link);
    fireEvent.click(link, { detail: 1, metaKey: true });
    reduced = true;
    fireEvent.click(link, { detail: 1 });
    expect(open).not.toHaveBeenCalled();
    reduced = false;
    fireEvent.click(link, { detail: 1 });
    fireEvent.click(link, { detail: 2 });
    expect(start).toHaveBeenCalledOnce();
    fireEvent(window, new PopStateEvent('popstate'));
    expect(close).toHaveBeenCalledOnce();
    fireEvent.click(link, { detail: 1 });
    useSoundStore.getState().setSoundEnabled(false);
    expect(start).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledTimes(2);
    unmount();
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('keeps the device unlocked for the cabin after the paper sound ends', async () => {
    const { open, start, close, finishPaper } = stubAudio();
    useSoundStore.getState().setSoundEnabled(true);
    render(<AtlasBoardingPass />);
    fireEvent.click(ticket(), { detail: 1 });
    expect(start).toHaveBeenCalledOnce();
    finishPaper();
    await act(async () => release());
    expect(router.push.mock.calls).toEqual([[atlas]]);
    expect(open).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
    fireEvent(window, new PopStateEvent('popstate'));
    expect(close).toHaveBeenCalledOnce();
  });

  it('boards by keyboard with one audio device and releases it when leaving the cabin', async () => {
    const { open, start, close } = stubAudio();
    useSoundStore.getState().setSoundEnabled(true);
    const { unmount } = render(<AtlasBoardingPass />);
    fireEvent.click(ticket(), { detail: 0 });
    expect(open).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();

    const cabin = createCabinAudio();
    const ready = vi.fn();
    cabin.board(ready);
    await Promise.resolve();
    expect(ready).toHaveBeenCalledOnce();
    unmount();
    cabin.unlock();
    expect(open).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
    cabin.destroy();
    expect(close).toHaveBeenCalledOnce();
  });

  it('skips a late paper sound and keeps the waking device for the cabin', async () => {
    vi.useFakeTimers();
    const device = Promise.withResolvers<void>();
    const { start, close } = stubAudio(() => device.promise);
    useSoundStore.getState().setSoundEnabled(true);
    render(<AtlasBoardingPass />);
    fireEvent.click(ticket(), { detail: 1 });
    await act(async () => vi.advanceTimersByTime(250));
    await act(async () => device.resolve());
    expect(start).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    await act(async () => release());
    expect(router.push.mock.calls).toEqual([[atlas]]);
  });

  it('opens immediately when the tear is disabled mid-flight or missing from CSS', async () => {
    render(<AtlasBoardingPass />);
    fireEvent.click(ticket(), { detail: 1 });
    expect(router.prefetch).toHaveBeenCalledOnce();
    reduced = true;
    await act(async () => cancel());
    expect(router.push.mock.calls).toEqual([[atlas]]);
    fireEvent(window, new Event('pagehide'));
    reduced = false;
    animations.mockReturnValue([]);
    fireEvent.click(ticket(), { detail: 1 });
    expect(nativeClick.mock.results.at(-1)?.value).toBe(false);
  });

  it('discards the old destination when another link is chosen during the tear', async () => {
    render(
      <>
        <AtlasBoardingPass />
        <Link href="/craft">Craft</Link>
      </>
    );
    fireEvent.click(ticket(), { detail: 1 });
    fireEvent.click(screen.getByRole('link', { name: 'Craft' }), { detail: 1 });
    await act(async () => release());
    expect(router.push).not.toHaveBeenCalled();
    expect(ticket().hasAttribute('data-boarding')).toBe(false);
  });

  it('still boards once when the browser suspends the animation clock', async () => {
    vi.useFakeTimers();
    render(<AtlasBoardingPass />);
    fireEvent.click(ticket(), { detail: 1 });
    await act(async () => vi.advanceTimersByTime(400));
    expect(router.push.mock.calls).toEqual([[atlas]]);
    await act(async () => release());
    expect(router.push.mock.calls).toEqual([[atlas]]);
  });

  it('restores a complete ticket on history traversal and on unmount', async () => {
    const { unmount } = render(<AtlasBoardingPass />);
    fireEvent.click(ticket(), { detail: 1 });
    fireEvent(window, new PopStateEvent('popstate'));
    expect(ticket().hasAttribute('data-boarding')).toBe(false);
    fireEvent.click(ticket(), { detail: 1 });
    unmount();
    await act(async () => release());
    expect(router.push).not.toHaveBeenCalled();
  });

  it('keeps boarding in the original tab if another link opens separately', async () => {
    render(
      <>
        <AtlasBoardingPass />
        <Link href="/craft" target="_blank">
          Craft
        </Link>
      </>
    );
    fireEvent.click(ticket(), { detail: 1 });
    fireEvent.click(screen.getByRole('link', { name: 'Craft' }), { detail: 1 });
    await act(async () => release());
    expect(router.push.mock.calls).toEqual([[atlas]]);
  });
});
