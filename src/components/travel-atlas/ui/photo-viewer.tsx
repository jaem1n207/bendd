'use client';

import { ArrowLeft, ArrowRight, PlaneLanding, X } from 'lucide-react';
import Image from 'next/image';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { airportStamps } from '@/components/travel-atlas/model/airport-stamps';
import {
  cities,
  type CityId,
  type Photo,
} from '@/components/travel-atlas/model/cities';
import styles from '@/components/travel-atlas/ui/photo-album.module.css';
import { createPrintDeck } from '@/components/travel-atlas/ui/print-deck';
import {
  transferPrint,
  type AlbumSide,
} from '@/components/travel-atlas/ui/print-transfer';

const REDUCE = '(prefers-reduced-motion: reduce)';
const PREPARED_PRINT_EDGE = 960;
const frameNumber = (index: number) => String(index + 1).padStart(2, '0');

function sizePrint(width: number, height: number, limit = width) {
  return {
    width: `min(${limit}px, calc(100cqw - 2 * var(--rim)), calc((100cqh - 2 * var(--rim)) * ${width / height}))`,
    aspectRatio: `auto ${width} / ${height}`,
  };
}

type Props = {
  photos: Photo[];
  start: number;
  opener: HTMLButtonElement;
  input: 'pointer' | 'keyboard';
  cityId: CityId;
  onClose: () => void;
};

function DestinationTag({ cityId }: { cityId: CityId }) {
  const city = cities[cityId];
  const stamp = airportStamps[cityId];
  return (
    <header className={styles.port}>
      <span className={styles.arrivals}>
        <PlaneLanding size={17} aria-hidden="true" />
        {stamp.arrivals}
      </span>
      <strong className={styles.code}>{city.code}</strong>
      <span className={styles.city}>{city.name}</span>
      <span className={styles.airport}>
        {city.airport} · {city.country}
      </span>
      <span
        className={styles.seal}
        role="img"
        aria-label={`${city.airport} 활주로 배치 · ${stamp.icao}`}
      >
        <span className={styles.airfield} aria-hidden="true">
          {stamp.strokes.map(([x, y, length, degrees]) => (
            <i
              key={x}
              style={{
                left: `${x}%`,
                top: `${y}%`,
                width: `${length}%`,
                transform: `rotate(${degrees}deg)`,
              }}
            />
          ))}
        </span>
        <span aria-hidden="true">{stamp.icao}</span>
      </span>
    </header>
  );
}

function PhotoCredit({ photo }: { photo: Photo }) {
  return (
    <p className={styles.credit}>
      {photo.demo && <span>데모 사진 · </span>}
      {photo.source ? (
        <a href={photo.source} target="_blank" rel="noreferrer">
          {photo.author}
        </a>
      ) : (
        photo.author
      )}
      {photo.license && (
        <>
          {' '}
          ·{' '}
          {photo.licenseUrl ? (
            <a href={photo.licenseUrl} target="_blank" rel="noreferrer">
              {photo.license}
            </a>
          ) : (
            photo.license
          )}
        </>
      )}
    </p>
  );
}

export function PhotoViewer({
  photos,
  start,
  cityId,
  onClose,
  opener,
  input,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const selected = useRef(start);
  const deck = useRef<ReturnType<typeof createPrintDeck> | null>(null);
  const pickup = useRef<ReturnType<typeof transferPrint>>(undefined);
  const closing = useRef(false);
  const [view, setView] = useState<{ index: number; keep: number[] }>({
    index: start,
    keep: [],
  });
  const { index, keep } = view;

  function stopPickup() {
    pickup.current?.cancel();
    pickup.current = undefined;
  }
  const travel = useCallback(
    (side: AlbumSide, frame = selected.current) => {
      const el = dialog.current;
      const card =
        opener.parentElement?.querySelectorAll<HTMLButtonElement>(
          '[data-print]'
        )[frame];
      const hero = rail.current
        ?.querySelectorAll<HTMLElement>('[data-sheet]')
        [frame]?.querySelector('img');
      if (!el || !opener.hasAttribute('data-print') || !card || !hero) {
        return;
      }
      pickup.current = transferPrint(el, card, hero, side, arrived => {
        pickup.current = undefined;
        if (arrived === 'map') {
          onClose();
        }
      });
    },
    [opener, onClose]
  );
  function dismiss(method: 'pointer' | 'keyboard') {
    if (method === 'keyboard' || matchMedia(REDUCE).matches) {
      stopPickup();
      onClose();
      return;
    }
    if (closing.current) {
      return;
    }
    closing.current = true;
    const frame = deck.current?.hold();
    if (pickup.current && frame === start) {
      pickup.current.close();
      return;
    }
    stopPickup();
    travel('map', frame);
    if (!pickup.current) {
      onClose();
    }
  }
  useLayoutEffect(() => {
    const el = dialog.current!,
      slides = rail.current!;
    const reduced = matchMedia(REDUCE);
    el.showModal();
    deck.current = createPrintDeck(
      slides,
      start,
      (next, held) => {
        selected.current = next;
        setView(prev =>
          prev.index === next && !prev.keep.length && !held.length
            ? prev
            : { index: next, keep: held }
        );
      },
      () => pickup.current?.follow()
    );
    if (input === 'pointer' && !reduced.matches) {
      travel('album');
    }
    function settle() {
      stopPickup();
      if (closing.current) {
        onClose();
        return;
      }
      deck.current?.align();
    }
    let cw = el.clientWidth,
      ch = el.clientHeight;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth !== cw || el.clientHeight !== ch) {
        cw = el.clientWidth;
        ch = el.clientHeight;
        settle();
      }
    });
    observer.observe(el);
    function preference() {
      if (reduced.matches) {
        settle();
      }
    }
    function visibility() {
      if (document.hidden) {
        settle();
      }
    }
    reduced.addEventListener('change', preference);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      observer.disconnect();
      reduced.removeEventListener('change', preference);
      document.removeEventListener('visibilitychange', visibility);
      stopPickup();
      deck.current?.destroy();
      deck.current = null;
      el.close();
      if (opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [opener, input, start, onClose, travel]);

  useLayoutEffect(() => {
    const roll = strip.current;
    const frame = roll?.children[index];
    if (!roll || !(frame instanceof HTMLElement)) {
      return;
    }
    const left = frame.offsetLeft,
      right = left + frame.offsetWidth;
    if (left < roll.scrollLeft) {
      roll.scrollLeft = left;
    } else if (right > roll.scrollLeft + roll.clientWidth) {
      roll.scrollLeft = right - roll.clientWidth;
    }
  }, [index]);

  function preparePrint(image: HTMLImageElement | null, i: number) {
    if (!image) {
      return;
    }
    const { width, height } = photos[i];
    if (image.naturalWidth) {
      if (!width || !height) {
        Object.assign(
          image.style,
          sizePrint(image.naturalWidth, image.naturalHeight)
        );
      }
      image.style.removeProperty('background-image');
      return;
    }
    const card = opener
      .closest('main')
      ?.querySelectorAll<HTMLElement>('[data-print]')[i];
    const thumb =
      card?.querySelector('img') ??
      strip.current?.children[i]?.querySelector('img');
    if (thumb?.currentSrc) {
      image.style.backgroundImage = `url(${JSON.stringify(thumb.currentSrc)})`;
      if ((!width || !height) && thumb.naturalWidth) {
        Object.assign(
          image.style,
          sizePrint(
            thumb.naturalWidth,
            thumb.naturalHeight,
            PREPARED_PRINT_EDGE
          )
        );
      }
    }
  }
  function select(
    next: number,
    detail: number,
    direction = Math.sign(next - selected.current)
  ) {
    if (closing.current) {
      return;
    }
    if (detail === 0) {
      stopPickup();
    } else if (next !== selected.current) {
      // Keep the live crop attached to the outgoing sheet, just as for a drag.
      pickup.current?.follow();
    }
    deck.current?.turn(next, direction, detail > 0 ? 'turn' : 'instant');
  }
  function move(step: number, detail: number) {
    select(
      (selected.current + step + photos.length) % photos.length,
      detail,
      step
    );
  }

  return (
    <dialog
      className={styles.viewer}
      ref={dialog}
      data-lift={input === 'pointer'}
      data-cover={opener.hasAttribute('data-print') ? undefined : ''}
      aria-label={cities[cityId].name + ' 사진첩'}
      onCancel={event => {
        event.preventDefault();
        dismiss('keyboard');
      }}
      onClick={event => {
        if (event.target === dialog.current) {
          dismiss(event.detail ? 'pointer' : 'keyboard');
        }
      }}
      onKeyDown={event => {
        const inStrip =
          event.target instanceof Node && strip.current?.contains(event.target);
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          move(event.key === 'ArrowLeft' ? -1 : 1, 0);
        } else if (inStrip && (event.key === 'Home' || event.key === 'End')) {
          select(event.key === 'Home' ? 0 : photos.length - 1, 0);
        } else {
          return;
        }
        event.preventDefault();
        const thumb = strip.current?.children[selected.current];
        if (inStrip && thumb instanceof HTMLButtonElement) {
          thumb.focus({ preventScroll: true });
        }
      }}
    >
      <div className={styles.shade} data-album-shade="" aria-hidden="true" />
      <div className={styles.desk} data-album-desk="">
        <div className={styles.toolbar}>
          <span>
            <i>Travel Atlas</i>
            <span>Photo journal</span>
          </span>
          <button
            type="button"
            className={styles.close}
            aria-label="사진 닫기"
            onClick={e => dismiss(e.detail ? 'pointer' : 'keyboard')}
          >
            <X size={19} />
          </button>
        </div>
        <article className={styles.folio}>
          <DestinationTag cityId={cityId} />
          <div
            ref={rail}
            className={styles.rail}
            data-photo-rail=""
            tabIndex={-1}
            onWheelCapture={e => {
              if (!closing.current && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
                pickup.current?.follow();
              }
            }}
          >
            <div
              className={styles.track}
              style={{ width: `${photos.length * 100}%` }}
            >
              {photos.map((_, i) => (
                <i
                  key={i}
                  aria-hidden="true"
                  className={styles.snap}
                  style={{
                    left: `${(i / photos.length) * 100}%`,
                    width: `${100 / photos.length}%`,
                  }}
                />
              ))}
              <div
                className={styles.pile}
                style={{ width: `${100 / photos.length}%` }}
              >
                {photos.map((item, i) => (
                  <div
                    key={i}
                    className={styles.slide}
                    data-sheet=""
                    aria-hidden={i !== index}
                  >
                    {(Math.abs(i - index) <= 1 || keep.includes(i)) && (
                      <Image
                        className={styles.print}
                        ref={node => preparePrint(node, i)}
                        onLoad={event => preparePrint(event.currentTarget, i)}
                        style={
                          item.width && item.height
                            ? sizePrint(item.width, item.height)
                            : undefined
                        }
                        src={item.src}
                        alt={item.alt}
                        width={item.width ?? PREPARED_PRINT_EDGE}
                        height={item.height ?? 640}
                        sizes="(max-width: 690px) 94vw, (max-width: 1100px) 62vw, 710px"
                        unoptimized={
                          Math.max(
                            item.width ?? Infinity,
                            item.height ?? Infinity
                          ) <= PREPARED_PRINT_EDGE
                        }
                        draggable={false}
                        fetchPriority={i === index ? 'high' : 'low'}
                        loading="eager"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
          {photos.map((item, i) => {
            const active = i === index;
            const Title = active ? 'h2' : 'div';
            return (
              <div
                key={i}
                className={styles.note}
                inert={!active}
                aria-hidden={!active}
              >
                <div className={styles.frame}>
                  <span>Frame</span> {frameNumber(i)}{' '}
                  <span>/ {String(photos.length).padStart(2, '0')}</span>
                </div>
                <Title className={styles.noteTitle}>{item.title}</Title>
                {item.note && <p className={styles.hand}>{item.note}</p>}
                <PhotoCredit photo={item} />
              </div>
            );
          })}
          <nav className={styles.transport} aria-label="앨범 사진 탐색">
            <button
              type="button"
              className={styles.arrow}
              aria-label="이전 사진"
              disabled={photos.length === 1}
              onClick={e => move(-1, e.detail)}
            >
              <ArrowLeft size={17} />
            </button>
            <div className={styles.strip} ref={strip}>
              {photos.map((item, i) => (
                <button
                  type="button"
                  key={i}
                  className={styles.exposure}
                  aria-label={`${frameNumber(i)} ${item.title} 사진으로 이동`}
                  aria-pressed={index === i}
                  tabIndex={index === i ? 0 : -1}
                  onClick={e => select(i, e.detail)}
                >
                  <Image
                    src={item.src}
                    alt=""
                    width={76}
                    height={48}
                    draggable={false}
                  />
                  <span aria-hidden="true">{frameNumber(i)}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className={styles.arrow}
              aria-label="다음 사진"
              disabled={photos.length === 1}
              onClick={e => move(1, e.detail)}
            >
              <ArrowRight size={17} />
            </button>
          </nav>
          <span className="sr-only" aria-live="polite" aria-atomic="true">
            {index + 1} / {photos.length} · {photos[index].title}
          </span>
        </article>
      </div>
    </dialog>
  );
}
