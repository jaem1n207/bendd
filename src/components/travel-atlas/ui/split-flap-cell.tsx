import { useLayoutEffect, useRef, useState } from 'react';

import styles from '@/components/travel-atlas/ui/atlas.module.css';

export enum FlapMotion {
  Settle,
  Turn,
  Preview,
}

const RIM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const INDEX_MS = 92;
const FALL_MS = 148;
const HINGE = [
  { transform: 'rotateX(0deg)', easing: 'cubic-bezier(.25,.42,.73,1)' },
  {
    offset: 0.46,
    transform: 'rotateX(-82deg)',
    easing: 'cubic-bezier(.41,.05,.68,.8)',
  },
  { transform: 'rotateX(-180deg)' },
];

function printLeaf(face: HTMLElement, value: string) {
  face.textContent = value;
  face.toggleAttribute('data-small', value.length > 1);
}

function fitDrum(cell: HTMLElement, strike: () => void) {
  const letter = cell.querySelector<HTMLElement>('[data-letter]')!;
  const reel = cell.querySelector<HTMLElement>('[data-reel]')!;
  const blade = reel.querySelector<HTMLElement>('[data-blade]')!;
  const shade = reel.querySelector<HTMLElement>('[data-shade]')!;
  const [upper, lower, front, back] = reel.querySelectorAll<HTMLElement>('i');
  let seated = letter.textContent ?? '';
  let wanted = seated;
  let moving: Animation | undefined;
  let shadow: Animation | undefined;
  let startDelay = 0;

  function park(value: string) {
    if (moving) {
      moving.onfinish = null;
      moving.cancel();
      shadow?.cancel();
      moving = undefined;
      shadow = undefined;
    }
    seated = value;
    printLeaf(letter, value);
    reel.hidden = true;
  }

  function turn(value: string, duration: number, delay: number) {
    startDelay = delay;
    printLeaf(upper, value);
    printLeaf(lower, seated);
    printLeaf(front, seated);
    printLeaf(back, value);
    reel.hidden = false;
    const timing: KeyframeAnimationOptions = { duration, delay, fill: 'both' };
    const fall = blade.animate(HINGE, timing);
    shadow = shade.animate(
      [{ opacity: 0 }, { offset: 0.48, opacity: 0.64 }, { opacity: 0 }],
      timing
    );
    moving = fall;
    fall.onfinish = () => {
      if (moving !== fall) {
        return;
      }
      park(fall.playbackRate < 0 ? seated : value);
      strike();
      if (wanted !== seated) {
        turn(wanted, FALL_MS, 0);
      }
    };
  }

  return {
    set(value: string, motion: FlapMotion, delay: number) {
      wanted = value;
      if (motion === FlapMotion.Settle || typeof blade.animate !== 'function') {
        park(value);
        return;
      }
      if (moving) {
        // Catch the same sheet on the hinge. A different request takes the next tooth.
        const reversing = moving.playbackRate < 0;
        if ((value === seated) !== reversing) {
          if (value === seated && Number(moving.currentTime) <= startDelay) {
            park(value);
          } else {
            moving.reverse();
            shadow?.reverse();
          }
        }
        return;
      }
      if (value === seated) {
        return;
      }
      const index = RIM.indexOf(seated);
      const neighbor = RIM[(index + 1) % RIM.length];
      if (motion === FlapMotion.Preview && neighbor !== value) {
        turn(neighbor, INDEX_MS, 0);
      } else {
        turn(value, FALL_MS, delay);
      }
    },
    stop() {
      park(wanted);
    },
  };
}

export function SplitFlapCell({
  slot,
  value,
  motion,
  delay,
  strike,
}: {
  slot: number;
  value: string;
  motion: FlapMotion;
  delay: number;
  strike: () => void;
}) {
  const cell = useRef<HTMLSpanElement>(null);
  const drum = useRef<ReturnType<typeof fitDrum> | null>(null);
  const [initial] = useState(value);
  useLayoutEffect(() => {
    const motor = fitDrum(cell.current!, strike);
    drum.current = motor;
    return () => {
      motor.stop();
      drum.current = null;
    };
  }, [strike]);
  useLayoutEffect(() => {
    drum.current?.set(value, motion, delay);
  }, [value, motion, delay]);

  return (
    <span ref={cell} className={styles.cell} data-drum={slot}>
      <b data-letter="">{initial}</b>
      <span className={styles.reel} data-reel="" hidden>
        <span className={styles.upper}>
          <i />
        </span>
        <span className={styles.lower}>
          <i />
        </span>
        <span className={styles.leafShadow} data-shade="" />
        <span className={styles.blade} data-blade="">
          <span className={styles.front}>
            <i />
          </span>
          <span className={styles.back}>
            <i />
          </span>
        </span>
      </span>
    </span>
  );
}
