import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { beginBoarding, takeBoarding } from '@/components/boarding';

const animations: Array<ReturnType<typeof Promise.withResolvers<void>>> = [];
const press = { clientX: 320, clientY: 90 };
let ticket: HTMLAnchorElement;
let stub: HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.stubGlobal(
    'DOMMatrixReadOnly',
    class {
      a = 1;
      b = 0;
    }
  );
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value() {
      const run = Promise.withResolvers<void>();
      animations.push(run);
      return { finished: run.promise };
    },
  });
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  });
  ticket = document.createElement('a');
  ticket.innerHTML =
    '<span><span><span data-ticket-barcode></span></span></span>';
  document.body.append(ticket);
  stub = ticket.firstElementChild as HTMLElement;
});

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'));
  document.body.replaceChildren();
  Reflect.deleteProperty(Element.prototype, 'animate');
  Reflect.deleteProperty(Element.prototype, 'getAnimations');
  animations.length = 0;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('keeps the paper through a slow route swap and exposes the aircraft only when both frames meet', async () => {
  const handoff = beginBoarding(ticket, stub, press)!;
  const cover = document.querySelector<HTMLElement>('[data-boarding-bridge]')!;
  await vi.advanceTimersByTimeAsync(320);
  handoff.commit();
  await vi.advanceTimersByTimeAsync(2200);
  expect(cover.isConnected).toBe(true);
  ticket.remove();
  expect(takeBoarding()).toBe(handoff);
  expect(takeBoarding()).toBeUndefined();
  handoff.reveal();
  expect(cover.dataset.phase).toBe('glide');
  animations[1].resolve();
  await Promise.resolve();
  expect(cover.dataset.phase).toBe('reveal');
  animations[2].resolve();
  await handoff.finished;
  expect(cover.isConnected).toBe(false);
});

it('releases the ticket and discards a canceled departure before a later trip', async () => {
  const passage = beginBoarding(ticket, stub, press)!;
  passage.commit();
  expect(stub.hasAttribute('data-in-transit')).toBe(true);
  window.dispatchEvent(new Event('popstate'));
  await passage.finished;
  expect(stub.hasAttribute('data-in-transit')).toBe(false);
  expect(takeBoarding()).toBeUndefined();
  expect(document.querySelector('[data-boarding-bridge]')).toBeNull();
});

it('무관한 키와 빈 곳의 입력은 탑승권과 비행을 분리하지 않는다', () => {
  const passage = beginBoarding(ticket, stub, press)!;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  window.dispatchEvent(new Event('resize'));
  passage.commit();
  expect(takeBoarding()).toBe(passage);
  passage.cancel();
});
