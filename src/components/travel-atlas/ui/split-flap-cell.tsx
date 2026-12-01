import { useEffect, useState } from 'react';

import { FlightMode } from '@/components/travel-atlas/lib/flight';
import styles from '@/components/travel-atlas/ui/atlas.module.css';

const POINTER_MOTION =
  '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const TURN_TIMES = [152, 176, 212];

function HoverReel({ glyph, finish }: { glyph: string; finish: () => void }) {
  const [turn, setTurn] = useState(0);
  const i = LETTERS.indexOf(glyph);
  const leaves = [glyph, LETTERS[(i + 24) % 26], LETTERS[(i + 25) % 26], glyph];
  const current = leaves[turn],
    next = leaves[turn + 1];
  function advance() {
    if (turn + 1 === TURN_TIMES.length) {
      finish();
    } else {
      setTurn(turn + 1);
    }
  }
  return (
    <span className={styles.reel} data-reel="">
      <span className={styles.upper}>
        <i>{next}</i>
      </span>
      <span className={styles.lower}>
        <i>{current}</i>
      </span>
      <span
        key={'out' + turn}
        className={styles.turnOut}
        style={{ animationDuration: TURN_TIMES[turn] + 'ms' }}
      >
        <i>{current}</i>
      </span>
      <span
        key={'in' + turn}
        className={styles.turnIn}
        style={{ animationDuration: TURN_TIMES[turn] + 'ms' }}
        onAnimationEnd={advance}
      >
        <i>{next}</i>
      </span>
    </span>
  );
}

export function SplitFlapCell({
  glyph,
  mode,
}: {
  glyph?: string;
  mode: FlightMode;
}) {
  const [activeGlyph, setActiveGlyph] = useState<string>();
  const turning = Boolean(glyph && activeGlyph === glyph);
  useEffect(() => {
    if (!turning) {
      return;
    }
    const motion = matchMedia(POINTER_MOTION);
    const settle = () => setActiveGlyph(undefined);
    if (!motion.matches || mode !== FlightMode.Arrived) {
      settle();
      return;
    }
    motion.addEventListener('change', settle);
    return () => motion.removeEventListener('change', settle);
  }, [turning, mode]);

  return (
    <div
      className={styles.cell}
      hidden={!glyph}
      onPointerEnter={event => {
        if (
          event.pointerType === 'mouse' &&
          mode === FlightMode.Arrived &&
          matchMedia(POINTER_MOTION).matches
        ) {
          setActiveGlyph(glyph);
        }
      }}
      onPointerLeave={() => setActiveGlyph(undefined)}
    >
      <b data-glyph="">{glyph}</b>
      <span data-flap="" className={styles.flap} hidden>
        <i />
      </span>
      {turning && glyph && mode === FlightMode.Arrived && (
        <HoverReel
          key={glyph}
          glyph={glyph}
          finish={() => setActiveGlyph(undefined)}
        />
      )}
    </div>
  );
}
