'use client';

import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Globe2,
  Plane,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type CSSProperties,
} from 'react';
import { useSoundStore } from '@/components/sound';
import { FlightMode, WAKE_SECONDS } from '@/components/travel-atlas/lib/flight';
import {
  albums,
  cities,
  coordinates,
  FIRST_CITY,
  type CityId,
} from '@/components/travel-atlas/model/cities';
import {
  CityAction,
  createJourney,
  SoundPreference,
} from '@/components/travel-atlas/model/journey';
import { SplitFlapCell } from '@/components/travel-atlas/ui/split-flap-cell';
import { PhotoViewer } from '@/components/travel-atlas/ui/photo-viewer';
import styles from '@/components/travel-atlas/ui/atlas.module.css';

const DIRECT = ['barcelona', 'london', 'singapore'] as const;
const JAPAN = ['tokyo', 'osaka'] as const;
const CELL_COUNT = 9;
const CELL_SLOTS = Array.from({ length: CELL_COUNT }, (_, i) => i);

function moveFocus(e: KeyboardEvent<HTMLElement>) {
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) {
    return;
  }
  const buttons = Array.from(
    e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([hidden])')
  ).filter(b => b.offsetWidth > 0);
  const index = buttons.indexOf(e.target as HTMLButtonElement);
  if (index < 0) {
    return;
  }
  e.preventDefault();
  const next =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? buttons.length - 1
        : (index + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) %
          buttons.length;
  buttons[next].focus();
}

export function TravelAtlas() {
  const root = useRef<HTMLElement>(null);
  const journey = useRef<ReturnType<typeof createJourney> | null>(null);
  const japanTrigger = useRef<HTMLButtonElement>(null);
  const japanMenu = useRef<HTMLDivElement>(null);
  const [id, setId] = useState<CityId>(FIRST_CITY);
  const [mode, setMode] = useState(FlightMode.Wake);
  const [japan, setJapan] = useState(false);
  const [photo, setPhoto] = useState<{
    index: number;
    opener: HTMLButtonElement;
  } | null>(null);
  const sound = useSoundStore(s => s.isSoundEnabled);
  const [mounted, setMounted] = useState(false);
  const city = cities[id],
    prints = albums[id];
  useLayoutEffect(() => {
    const driver = createJourney(root.current!, (next, state) => {
      setId(next);
      setMode(state);
    });
    journey.current = driver;
    const syncSound = ({
      isSoundEnabled,
    }: ReturnType<typeof useSoundStore.getState>) =>
      driver.sound(
        isSoundEnabled ? SoundPreference.Enabled : SoundPreference.Muted
      );
    syncSound(useSoundStore.getState());
    const unsubscribe = useSoundStore.subscribe(syncSound);
    setMounted(true);
    return () => {
      unsubscribe();
      driver.destroy();
      journey.current = null;
    };
  }, []);
  useEffect(() => {
    if (!japan) {
      return;
    }
    function dismiss(e: PointerEvent) {
      if (e.target instanceof Node && !japanMenu.current?.contains(e.target)) {
        setJapan(false);
      }
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [japan]);
  function choose(next: CityId, action: CityAction) {
    if (japanMenu.current?.contains(document.activeElement)) {
      japanTrigger.current?.focus();
    }
    setJapan(false);
    journey.current?.select(next, action);
  }
  function cityButtonProps(next: CityId) {
    return {
      'aria-keyshortcuts': 'Shift+Enter',
      'aria-describedby': 'atlas-city-keys',
      'aria-pressed': id === next,
      onClick: () => choose(next, CityAction.Fly),
      onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
        if (event.key === 'Enter' && event.shiftKey) {
          event.preventDefault();
          choose(next, CityAction.OpenAlbum);
        }
      },
    };
  }
  function toggleSound() {
    if (!useSoundStore.getState().isSoundEnabled) {
      journey.current?.unlock();
    }
    useSoundStore.getState().toggleSoundEnabled();
  }
  const arrived = mode === FlightMode.Arrived;
  const status = arrived
    ? 'Arrived'
    : mode === FlightMode.Wake
      ? 'Night flight'
      : 'In flight';
  return (
    <main ref={root} className={styles.atlas} aria-labelledby="atlas-title">
      <div className={styles.sky} aria-hidden="true" />
      <div
        className={styles.still}
        aria-hidden="true"
        style={
          {
            '--still-image': 'url(/travel-atlas/maps/' + id + '-still.webp)',
          } as CSSProperties
        }
      />
      <canvas data-terrain="" className={styles.canvas} aria-hidden="true" />
      <div className={styles.vignette} aria-hidden="true" />
      <canvas data-lights="" className={styles.canvas} aria-hidden="true" />

      <div
        data-look-surface=""
        className={styles.lookSurface}
        aria-hidden="true"
      />
      <header className={styles.header}>
        <div className={styles.brand}>
          <Link href="/" prefetch={false} aria-label="bendd 홈으로">
            <ArrowLeft size={14} />
            bendd.
          </Link>
          <span className={styles.divider} />
          <h1 id="atlas-title">Travel Atlas</h1>
        </div>
        <div className={styles.controls}>
          {!arrived && (
            <button
              className={styles.skip}
              onClick={event => {
                journey.current?.skip();
                if (event.detail === 0) {
                  root.current
                    ?.querySelector<HTMLButtonElement>(
                      'nav button[aria-pressed="true"]:not([hidden]),nav button[data-selected="true"]'
                    )
                    ?.focus();
                }
              }}
              aria-label={
                mode === FlightMode.Wake
                  ? '비행 건너뛰기'
                  : '선택한 도시에 바로 도착'
              }
            >
              {mode === FlightMode.Wake ? 'Skip' : 'Land now'}{' '}
              <SkipForward size={13} />
            </button>
          )}
          <button
            className={styles.audio}
            onClick={toggleSound}
            aria-label="객실 사운드"
            aria-pressed={mounted && sound}
            title={mounted && sound ? '객실 사운드 끄기' : '객실 사운드 켜기'}
          >
            {mounted && sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
        </div>
      </header>

      <div className={styles.anchor} data-anchor="">
        <div data-marker="" className={styles.marker} aria-hidden="true">
          <i />
          <i />
          <i />
          <span data-pin-body="" className={styles.pinBody}>
            <b>
              <span />
            </b>
          </span>
        </div>
        <div className={styles.board} data-board="" aria-hidden="true">
          <div className={styles.boardHead}>
            <span>
              <Plane size={16} fill="currentColor" /> Arrival
            </span>
            <b>Arrived</b>
          </div>
          <div className={styles.cells}>
            {CELL_SLOTS.map(i => (
              <SplitFlapCell
                key={i}
                glyph={city.name[i]?.toUpperCase()}
                mode={mode}
              />
            ))}
          </div>
          <div className={styles.boardFoot}>
            <strong>{city.code}</strong>
            <span>{city.country}</span>
            <Image
              data-flag={city.flag}
              src={'/travel-atlas/flags/' + city.flag + '.webp'}
              alt=""
              width={city.flag === 'gb' ? 36 : 27}
              height={18}
              unoptimized
            />
          </div>
        </div>
      </div>
      <div
        className={styles.crosshair}
        aria-hidden="true"
        data-crosshair=""
        hidden
      >
        <i />
      </div>
      <div
        className={styles.prints}
        role="group"
        aria-label={city.name + ' 사진'}
      >
        {prints.slice(0, 4).map((item, i) => (
          <button
            key={i}
            type="button"
            className={styles.print}
            data-print=""
            inert
            aria-label={item.title + ' 사진 열기'}
            onClick={event =>
              setPhoto({ index: i, opener: event.currentTarget })
            }
          >
            <span className={styles.picture}>
              <Image
                src={item.src}
                alt={item.alt}
                fill
                sizes="(max-width: 619px) 26vw, (max-width: 1600px) 14vw, 224px"
                draggable={false}
              />
            </span>
            <span className={styles.caption}>{item.title}</span>
          </button>
        ))}
      </div>

      <section className={styles.deck} aria-label="비행 및 목적지">
        <div className={styles.readout}>
          <span className={styles.status}>
            <i />
            {status}{' '}
            <span>
              {arrived ? '/' : '→'} {city.code}
            </span>
          </span>
          {arrived && <span className={styles.coords}>{coordinates(id)}</span>}
        </div>
        <nav
          className={styles.destinations}
          aria-label="목적지"
          onKeyDown={moveFocus}
        >
          <Globe2 size={17} className={styles.globe} aria-hidden="true" />
          {DIRECT.map(key => (
            <button key={key} {...cityButtonProps(key)}>
              {cities[key].name}
            </button>
          ))}
          <div
            className={styles.japan}
            ref={japanMenu}
            onKeyDown={e => {
              if (e.key === 'Escape') {
                setJapan(false);
                japanTrigger.current?.focus();
                e.preventDefault();
              }
            }}
          >
            <button
              ref={japanTrigger}
              onClick={() => setJapan(!japan)}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setJapan(true);
                  requestAnimationFrame(() =>
                    japanMenu.current
                      ?.querySelector<HTMLButtonElement>('[data-japan-city]')
                      ?.focus()
                  );
                }
              }}
              aria-expanded={japan}
              aria-controls="atlas-japan"
              data-selected={JAPAN.some(key => key === id)}
            >
              Japan <ChevronDown size={13} />
            </button>
            <div className={styles.menu} id="atlas-japan" hidden={!japan}>
              {JAPAN.map(key => (
                <button key={key} data-japan-city="" {...cityButtonProps(key)}>
                  {cities[key].name}
                  <small>{cities[key].code}</small>
                </button>
              ))}
            </div>
          </div>
          <span className={styles.keyHint} id="atlas-city-keys">
            Enter 비행 · Shift + Enter 바로 도착
          </span>
        </nav>
        <div className={styles.printCount}>
          {prints.some(p => p.demo) ? 'Demo photos' : 'Travel photos'}{' '}
          <span>× {String(prints.length).padStart(2, '0')}</span>
        </div>
      </section>
      <aside className={styles.credit} aria-label="지도 출처">
        <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">
          OpenFreeMap
        </a>{' '}
        ·{' '}
        <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">
          © OpenMapTiles
        </a>{' '}
        ·{' '}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors
        </a>{' '}
        ·{' '}
        <a
          href="/travel-atlas/maps/SOURCES.md"
          target="_blank"
          rel="noreferrer"
        >
          지도 자료
        </a>
      </aside>
      <div className={styles.studio} aria-label="장면 검수">
        <button data-playback="" onClick={() => journey.current?.toggle()}>
          재생
        </button>
        <input
          data-timeline=""
          type="range"
          min="0"
          max={WAKE_SECONDS}
          step=".01"
          defaultValue="0"
          aria-label="재생 위치"
          onInput={e => journey.current?.seek(Number(e.currentTarget.value))}
        />
        <output data-clock="" />
        <button onClick={() => journey.current?.replay()}>첫 비행</button>
        <button onClick={() => journey.current?.probe()}>기준점</button>
        <button
          data-current-toggle=""
          aria-pressed="false"
          onClick={() => journey.current?.toggleCurrent()}
        >
          파동 실험
        </button>
      </div>
      <p className="sr-only" role="status">
        {city.name} {arrived ? '도착. 사진첩을 열 수 있습니다.' : '비행 중.'}
      </p>
      <noscript>
        <p className={styles.noScript}>
          Barcelona · 여행 사진첩{' '}
          <a href={prints[0].src}>
            첫 번째 데모 사진 열기 <ChevronRight size={14} />
          </a>
        </p>
      </noscript>
      {photo !== null && (
        <PhotoViewer
          city={city.name}
          photos={prints}
          start={photo.index}
          opener={photo.opener}
          onClose={() => setPhoto(null)}
        />
      )}
    </main>
  );
}
