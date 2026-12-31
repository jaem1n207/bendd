import { afterEach, expect, test, vi } from 'vitest';

import { createPrintDeck } from '@/components/travel-atlas/ui/print-deck';

const width = 378;
const count = 34;

function album() {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('innerWidth', 390);
  vi.stubGlobal('innerHeight', 844);
  const rail = document.createElement('div');
  rail.innerHTML = '<div data-sheet><img></div><div data-stack></div>'.repeat(
    count
  );
  const sheets = rail.querySelectorAll<HTMLElement>('[data-sheet]');
  for (const stack of rail.querySelectorAll('[data-stack]')) {
    Object.defineProperties(stack, {
      offsetWidth: { value: 292 },
      offsetHeight: { value: 455 },
    });
  }
  Object.defineProperty(rail, 'scrollWidth', { value: width * count });
  rail.getBoundingClientRect = () => new DOMRect(6, 60, width, 560);
  rail.setPointerCapture = vi.fn();
  rail.hasPointerCapture = () => false;
  rail.scrollTo = (options?: ScrollToOptions | number) => {
    rail.scrollLeft =
      typeof options === 'number' ? options : options?.left ?? 0;
  };
  let selected = 0;
  const deck = createPrintDeck(
    rail,
    0,
    index => {
      selected = index;
    },
    vi.fn()
  );

  function pointer(type: 'down' | 'move' | 'up', dx: number, sheet = 0) {
    const event = new MouseEvent('pointer' + type, {
      bubbles: true,
      clientX: 195 + dx,
      clientY: 340,
    });
    Object.defineProperties(event, {
      isPrimary: { value: true },
      pointerId: { value: 1 },
      timeStamp: { value: performance.now() },
    });
    sheets[sheet].querySelector('img')!.dispatchEvent(event);
  }
  function scroll(left: number) {
    rail.scrollLeft = left;
    rail.dispatchEvent(new Event('scroll'));
    rail.dispatchEvent(new Event('scrollend'));
  }
  return {
    rail,
    sheets,
    pointer,
    scroll,
    turn: deck.turn,
    selected: () => selected,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('이전 사진을 취소하고 복귀 중 다시 밀면 다음 사진이 열린다', () => {
  const { turn, pointer, selected } = album();
  turn(count - 1, -1, 'turn');
  vi.advanceTimersByTime(140);
  turn(0, 1, 'turn');
  vi.advanceTimersByTime(170);
  pointer('down', 0);
  vi.advanceTimersByTime(30);
  pointer('move', -100);
  pointer('up', -100);
  vi.advanceTimersByTime(600);
  expect(selected()).toBe(1);
});

test('짧은 드래그를 취소한 뒤 다시 민 거리는 복귀 잔량과 무관하다', () => {
  const { pointer, selected } = album();
  pointer('down', 0);
  pointer('move', -30);
  vi.advanceTimersByTime(100);
  pointer('up', -30);
  vi.advanceTimersByTime(190);
  pointer('down', 0);
  pointer('move', -100);
  vi.advanceTimersByTime(120);
  pointer('up', -100);
  expect(selected()).toBe(1);
});

test('뒷장을 누르는 동안 앞장은 계속 나가고 이어서 뒷장을 밀 수 있다', () => {
  const { pointer, rail, selected } = album();
  pointer('down', 0);
  pointer('move', -140);
  vi.advanceTimersByTime(100);
  pointer('up', -140);
  vi.advanceTimersByTime(64);
  pointer('down', 60, 1);
  vi.advanceTimersByTime(410);
  expect(rail.hasAttribute('data-turning')).toBe(false);
  pointer('move', -40, 1);
  pointer('up', -40, 1);
  expect(selected()).toBe(2);
});

test('나가는 인화지 자체를 잡으면 멈추고 되당길 수 있다', () => {
  const { pointer, sheets, selected } = album();
  pointer('down', 0);
  pointer('move', -100);
  vi.advanceTimersByTime(100);
  pointer('up', -100);
  vi.advanceTimersByTime(32);
  pointer('down', -100);
  const stopped = sheets[0].style.transform;
  vi.advanceTimersByTime(200);
  expect(sheets[0].style.transform).toBe(stopped);
  pointer('move', -10);
  pointer('up', -10);
  expect(selected()).toBe(0);
});

test('버튼의 스크롤은 전환을 유지하고 직접 스크롤하면 새 위치에 정착한다', () => {
  const { turn, scroll, rail, selected } = album();
  turn(1, 1, 'turn');
  scroll(width);
  vi.advanceTimersByTime(86);
  expect(rail.hasAttribute('data-turning')).toBe(true);
  scroll(2 * width);
  vi.advanceTimersByTime(600);
  expect(selected()).toBe(2);
  expect(rail.scrollLeft).toBe(2 * width);
});

test.each([8, 9, 16])(
  '되당긴 인화지는 이동 간격이 %ims여도 원래 장에 남는다',
  ms => {
    const { pointer, selected } = album();
    pointer('down', 0);
    for (const dx of [-18, -36, -65, -18]) {
      vi.advanceTimersByTime(ms);
      pointer('move', dx);
    }
    vi.advanceTimersByTime(1);
    pointer('up', -18);
    vi.advanceTimersByTime(600);
    expect(selected()).toBe(0);
  }
);
