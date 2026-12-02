import { Plane, RotateCw } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useRef, useState, type PointerEvent } from 'react';

import {
  cities,
  pinCoordinates,
  type CityId,
} from '@/components/travel-atlas/model/cities';
import {
  FlapMotion,
  SplitFlapCell,
} from '@/components/travel-atlas/ui/split-flap-cell';
import styles from '@/components/travel-atlas/ui/atlas.module.css';

const SLOTS = Array.from({ length: 9 }, (_, i) => i);
const TOOTH_DELAY_MS = 18;
const FINE_POINTER = '(hover: hover) and (pointer: fine)';
const REDUCE = '(prefers-reduced-motion: reduce)';

function entries(id: CityId) {
  const city = cities[id],
    pin = pinCoordinates(id);
  return [
    { title: 'Arrival', label: '도시', value: city.name, stamp: 'CITY' },
    { title: 'Airport', label: '공항', value: city.airport, stamp: city.code },
    {
      title: 'Latitude',
      label: '지도 핀 위도',
      value: pin.latitude,
      stamp: 'LAT',
    },
    {
      title: 'Longitude',
      label: '지도 핀 경도',
      value: pin.longitude,
      stamp: 'LON',
    },
  ];
}

function BoardHead({ title, control }: { title: string; control?: boolean }) {
  return (
    <span className={styles.boardHead}>
      <span>
        <Plane size={16} fill="currentColor" />
        {title}
      </span>
      <b>Arrived{control && <RotateCw size={11} />}</b>
    </span>
  );
}

function BoardFoot({
  id,
  code,
  detail,
}: {
  id: CityId;
  code: string;
  detail: string;
}) {
  const { flag } = cities[id];
  return (
    <span className={styles.boardFoot}>
      <strong>{code}</strong>
      <span>{detail}</span>
      <Image
        data-flag={flag}
        src={'/travel-atlas/flags/' + flag + '.webp'}
        alt=""
        width={flag === 'gb' ? 36 : 27}
        height={18}
        unoptimized
      />
    </span>
  );
}

type BoardProps = { id: CityId; strike: () => void };

function ArrivedBoard({ id, strike }: BoardProps) {
  const city = cities[id],
    fields = entries(id);
  const [view, setView] = useState({
    page: 0,
    slot: -1,
    lastSlot: -1,
    motion: FlapMotion.Settle,
  });
  const pointerSlot = useRef(-1);
  const field = fields[view.page],
    next = fields[(view.page + 1) % fields.length];
  const text = field.value.toUpperCase().replace('° ', '°');
  const preview = view.slot >= 0;

  useEffect(() => {
    const reduced = matchMedia(REDUCE);
    function settle() {
      pointerSlot.current = -1;
      setView(v => ({ ...v, slot: -1, motion: FlapMotion.Settle }));
    }
    reduced.addEventListener('change', settle);
    document.addEventListener('visibilitychange', settle);
    return () => {
      reduced.removeEventListener('change', settle);
      document.removeEventListener('visibilitychange', settle);
    };
  }, []);

  function pointTo(slot: number) {
    if (pointerSlot.current === slot) {
      return;
    }
    pointerSlot.current = slot;
    const motion = matchMedia(REDUCE).matches
      ? FlapMotion.Settle
      : FlapMotion.Preview;
    setView(v => ({
      ...v,
      lastSlot: v.slot >= 0 ? v.slot : v.lastSlot,
      slot,
      motion,
    }));
  }
  function motionFor(slot: number) {
    if (view.motion !== FlapMotion.Preview || slot === view.slot) {
      return view.motion;
    }
    return view.slot >= 0 && slot === view.lastSlot
      ? FlapMotion.Settle
      : FlapMotion.Turn;
  }

  function hover(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType !== 'mouse' || !matchMedia(FINE_POINTER).matches) {
      return;
    }
    const drum =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-drum]')
        : null;
    pointTo(drum ? Number(drum.dataset.drum) : -1);
  }

  return (
    <>
      <button
        type="button"
        className={styles.boardFace}
        data-station={field.title}
        aria-label={city.name + ' 도착 안내판, 다음 정보 보기'}
        aria-describedby="atlas-board-reading"
        onPointerOver={hover}
        onPointerLeave={() => pointTo(-1)}
        onClick={event => {
          const motion =
            event.detail === 0 || matchMedia(REDUCE).matches
              ? FlapMotion.Settle
              : FlapMotion.Turn;
          setView(v => ({
            page: (v.page + 1) % fields.length,
            slot: -1,
            lastSlot: -1,
            motion,
          }));
        }}
      >
        <span aria-hidden="true" className={styles.boardInterior}>
          <BoardHead title={field.title} control />
          <span className={styles.cells}>
            {SLOTS.map(slot => (
              <SplitFlapCell
                key={slot}
                slot={slot}
                value={
                  slot === view.slot ? next.stamp : text[slot]?.trim() ?? ''
                }
                motion={motionFor(slot)}
                delay={
                  view.motion === FlapMotion.Turn ? slot * TOOTH_DELAY_MS : 0
                }
                strike={strike}
              />
            ))}
          </span>
          <BoardFoot
            id={id}
            code={preview ? next.stamp : city.code}
            detail={
              preview ? next.value : view.page === 0 ? city.country : city.name
            }
          />
        </span>
      </button>
      <span
        id="atlas-board-reading"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {field.label} {field.value}
      </span>
    </>
  );
}

export function ArrivalBoard({
  id,
  arrived,
  strike,
}: BoardProps & { arrived: boolean }) {
  const city = cities[id];
  return (
    <div className={styles.board} data-board="">
      <div className={styles.boardFace} hidden={arrived} aria-hidden="true">
        {!arrived && <BoardHead title="Arrival" />}
        <span className={styles.cells}>
          {SLOTS.map(i => (
            <span key={i} className={styles.cell}>
              <b data-glyph="">{city.name[i]?.toUpperCase()}</b>
              <span data-flap="" className={styles.flap} hidden>
                <i />
              </span>
            </span>
          ))}
        </span>
        {!arrived && (
          <BoardFoot id={id} code={city.code} detail={city.country} />
        )}
      </div>
      {arrived && <ArrivedBoard key={id} id={id} strike={strike} />}
    </div>
  );
}
