import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  FlapMotion,
  SplitFlapCell,
} from '@/components/travel-atlas/ui/split-flap-cell';

class TestFall {
  playbackRate = 1;
  currentTime = 65;
  onfinish: (() => void) | null = null;
  cancel = vi.fn();
  reverse() {
    this.playbackRate *= -1;
  }
}

const falls: TestFall[] = [];
const original = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'animate'
);

beforeEach(() => {
  falls.length = 0;
  Object.defineProperty(HTMLElement.prototype, 'animate', {
    configurable: true,
    value(this: HTMLElement) {
      const fall = new TestFall();
      if (this.hasAttribute('data-blade')) {
        falls.push(fall);
      }
      return fall;
    },
  });
});
afterEach(() => {
  if (original) {
    Object.defineProperty(HTMLElement.prototype, 'animate', original);
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  }
});

describe('도착 안내판의 플랩', () => {
  it('넘어가는 도중 다른 판을 선택하면 현재 장을 닫고 마지막 입력으로 이어진다', () => {
    const strike = vi.fn();
    const cell = (value: string, motion = FlapMotion.Turn) => (
      <SplitFlapCell
        slot={0}
        value={value}
        motion={motion}
        strike={strike}
        delay={0}
      />
    );
    const view = render(cell('R'));
    view.rerender(cell('BCN', FlapMotion.Preview));
    view.rerender(cell('E'));
    view.rerender(cell('4'));
    expect(falls).toHaveLength(1);
    act(() => falls[0].onfinish?.());
    expect(view.container.querySelector('[data-letter]')?.textContent).toBe(
      'S'
    );
    act(() => falls[1].onfinish?.());
    expect(view.container.querySelector('[data-letter]')?.textContent).toBe(
      '4'
    );
    expect(falls).toHaveLength(2);
    expect(strike).toHaveBeenCalledTimes(2);
  });

  it('호버를 거두면 현재 각도에서 되감고 즉시 표시나 언마운트 뒤에는 타격하지 않는다', () => {
    const strike = vi.fn();
    const cell = (value: string, motion: FlapMotion) => (
      <SplitFlapCell
        slot={1}
        value={value}
        motion={motion}
        strike={strike}
        delay={0}
      />
    );
    const view = render(cell('R', FlapMotion.Settle));
    view.rerender(cell('BCN', FlapMotion.Preview));
    view.rerender(cell('R', FlapMotion.Turn));
    expect(falls[0].playbackRate).toBe(-1);
    expect(falls).toHaveLength(1);
    act(() => falls[0].onfinish?.());
    expect(view.container.querySelector('[data-letter]')?.textContent).toBe(
      'R'
    );

    view.rerender(cell('E', FlapMotion.Turn));
    const late = falls[1].onfinish;
    view.rerender(cell('4', FlapMotion.Settle));
    act(() => late?.());
    expect(view.container.querySelector('[data-letter]')?.textContent).toBe(
      '4'
    );
    view.rerender(cell('L', FlapMotion.Turn));
    const removed = falls[2].onfinish;
    view.unmount();
    act(() => removed?.());
    expect(strike).toHaveBeenCalledTimes(1);
  });
});
