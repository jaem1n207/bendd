'use client';

import { ArrowLeft, ArrowRight, PlaneLanding, X } from 'lucide-react';
import Image from 'next/image';
import { useLayoutEffect, useRef, useState } from 'react';

import { airportStamps } from '@/components/travel-atlas/model/airport-stamps';
import {
  cities,
  type CityId,
  type Photo,
} from '@/components/travel-atlas/model/cities';
import styles from '@/components/travel-atlas/ui/photo-album.module.css';

const REDUCE = '(prefers-reduced-motion: reduce)';
const PREPARED_PRINT_EDGE = 960;
const frameNumber = (index: number) => String(index + 1).padStart(2, '0');

function frameWidth(rail: HTMLElement) {
  return rail.scrollWidth / rail.childElementCount;
}

type Props = {
  photos: Photo[];
  start: number;
  opener: HTMLButtonElement;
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

export function PhotoViewer({ photos, start, cityId, onClose, opener }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const selected = useRef(start);
  const scrollingTo = useRef<number | null>(null);
  const [index, setIndex] = useState(start);
  const photo = photos[index];

  useLayoutEffect(() => {
    const el = dialog.current!;
    const slides = rail.current!;
    const reduced = matchMedia(REDUCE);
    el.dataset.lift = String(!opener.matches(':focus-visible'));
    const source = opener.getBoundingClientRect();
    const dx = source.left + source.width / 2 - innerWidth / 2;
    const dy = source.top + source.height / 2 - innerHeight / 2;
    const distance = Math.max(1, Math.hypot(dx, dy));
    el.style.setProperty('--pickup-x', `${(12 * dx) / distance}px`);
    el.style.setProperty('--pickup-y', `${(12 * dy) / distance}px`);
    el.showModal();
    function align() {
      scrollingTo.current = null;
      slides.scrollTo({
        left: selected.current * frameWidth(slides),
        behavior: 'instant',
      });
    }
    align();
    let width = slides.clientWidth;
    const observer = new ResizeObserver(() => {
      if (slides.clientWidth !== width) {
        width = slides.clientWidth;
        align();
      }
    });
    observer.observe(slides);
    function settleMotion() {
      if (reduced.matches) {
        align();
      }
    }
    reduced.addEventListener('change', settleMotion);
    return () => {
      observer.disconnect();
      reduced.removeEventListener('change', settleMotion);
      el.close();
      if (opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [opener]);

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

  function select(next: number, detail: number) {
    const slides = rail.current!;
    const width = frameWidth(slides);
    const adjacent = Math.abs(slides.scrollLeft - next * width) <= width + 1;
    const smooth = adjacent && detail > 0 && !matchMedia(REDUCE).matches;
    scrollingTo.current = next;
    selected.current = next;
    setIndex(next);
    slides.scrollTo({
      left: next * width,
      behavior: smooth ? 'smooth' : 'instant',
    });
  }
  function move(step: number, detail: number) {
    select((selected.current + step + photos.length) % photos.length, detail);
  }
  function readScroll() {
    const slides = rail.current!;
    if (scrollingTo.current !== null || !slides.scrollWidth) {
      return;
    }
    const position = slides.scrollLeft / frameWidth(slides);
    const next = Math.max(0, Math.min(photos.length - 1, Math.round(position)));
    if (next !== selected.current) {
      selected.current = next;
      setIndex(next);
    }
  }
  function finishScroll() {
    const slides = rail.current!;
    const width = frameWidth(slides);
    if (!width) {
      return;
    }
    const nearest = Math.max(
      0,
      Math.min(photos.length - 1, Math.round(slides.scrollLeft / width))
    );
    if (scrollingTo.current !== null && scrollingTo.current !== nearest) {
      return;
    }
    scrollingTo.current = null;
    const left = nearest * width;
    // A compositor step from an interrupted smooth scroll can land a few pixels past the snap point.
    if (Math.abs(slides.scrollLeft - left) > 1) {
      slides.scrollTo({ left, behavior: 'instant' });
    }
    readScroll();
  }
  function takeRail() {
    scrollingTo.current = null;
  }

  return (
    <dialog
      className={styles.viewer}
      ref={dialog}
      aria-label={cities[cityId].name + ' 사진첩'}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === dialog.current) {
          onClose();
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
      <div className={styles.desk}>
        <div className={styles.toolbar}>
          <span>
            <i>Travel Atlas</i>
            <span>Photo journal</span>
          </span>
          <button
            type="button"
            className={styles.close}
            aria-label="사진 닫기"
            onClick={onClose}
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
            onScroll={readScroll}
            onScrollEnd={finishScroll}
            onPointerDown={takeRail}
            onWheel={takeRail}
          >
            {photos.map((item, i) => (
              <div key={i} className={styles.slide} aria-hidden={i !== index}>
                {Math.abs(i - index) <= 1 && (
                  <Image
                    className={styles.print}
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
          <div className={styles.note}>
            <div className={styles.frame}>
              <span>Frame</span> {frameNumber(index)}{' '}
              <span>/ {String(photos.length).padStart(2, '0')}</span>
            </div>
            <h2>{photo.title}</h2>
            {photo.note && <p className={styles.hand}>{photo.note}</p>}
            <PhotoCredit photo={photo} />
          </div>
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
            {index + 1} / {photos.length} · {photo.title}
          </span>
        </article>
      </div>
    </dialog>
  );
}
