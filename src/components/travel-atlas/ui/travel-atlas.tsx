'use client';

import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Globe2,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type CSSProperties,
} from 'react';
import { returnHome } from '@/components/boarding';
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
import { ATLAS_ENTRY_SCRIPT } from '@/components/travel-atlas/model/entry';
import { ArrivalBoard } from '@/components/travel-atlas/ui/arrival-board';
import { PhotoViewer } from '@/components/travel-atlas/ui/photo-viewer';
import styles from '@/components/travel-atlas/ui/atlas.module.css';

const DIRECT = ['barcelona', 'london', 'singapore'] as const;
const JAPAN = ['tokyo', 'osaka'] as const;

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
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    function returnFromCache(event: PageTransitionEvent) {
      if (event.persisted) {
        setVisit(previous => previous + 1);
      }
    }
    window.addEventListener('pageshow', returnFromCache);
    return () => window.removeEventListener('pageshow', returnFromCache);
  }, []);
  return <AtlasScene key={visit} />;
}

function AtlasScene() {
  const router = useRouter();
  const pointerReturn = useRef(false);
  const root = useRef<HTMLElement>(null);
  const journey = useRef<ReturnType<typeof createJourney> | null>(null);
  const japanTrigger = useRef<HTMLButtonElement>(null);
  const japanMenu = useRef<HTMLDivElement>(null);
  const [id, setId] = useState<CityId>(FIRST_CITY);
  const [mode, setMode] = useState(FlightMode.Wake);
  const [boardReady, setBoardReady] = useState(false);
  const [japan, setJapan] = useState(false);
  const [photo, setPhoto] = useState<{
    index: number;
    opener: HTMLButtonElement;
    input: 'pointer' | 'keyboard';
  } | null>(null);
  const closePhoto = useCallback(() => setPhoto(null), []);
  const sound = useSoundStore(s => s.isSoundEnabled);
  const [mounted, setMounted] = useState(false);
  const city = cities[id],
    prints = albums[id];
  useLayoutEffect(() => {
    const driver = createJourney(
      root.current!,
      (next, state) => {
        setId(next);
        setMode(state);
      },
      setBoardReady
    );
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
  const strike = useCallback(() => journey.current?.strikeFlap(), []);
  const arrived = mode === FlightMode.Arrived;
  const status = arrived
    ? 'Arrived'
    : mode === FlightMode.Wake
      ? 'Night flight'
      : 'In flight';
  return (
    <main
      ref={root}
      className={styles.atlas}
      suppressHydrationWarning
      data-port={id}
      aria-labelledby="atlas-title"
    >
      <script dangerouslySetInnerHTML={{ __html: ATLAS_ENTRY_SCRIPT }} />
      <h1 id="atlas-title" className="sr-only">
        Travel Atlas
      </h1>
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
        <Link
          className={styles.homeLink}
          href="/"
          prefetch={false}
          aria-label="bendd 홈으로"
          onClick={event => {
            pointerReturn.current = event.detail > 0;
          }}
          onNavigate={event => {
            if (pointerReturn.current && returnHome(() => router.push('/'))) {
              event.preventDefault();
            }
          }}
        >
          <ArrowLeft size={14} />
          <span data-bendd-wordmark="atlas">bendd.</span>
        </Link>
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
        <ArrivalBoard id={id} arrived={boardReady} strike={strike} />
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
              setPhoto({
                index: i,
                opener: event.currentTarget,
                input: event.detail > 0 ? 'pointer' : 'keyboard',
              })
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
            <span className={styles.caption}>
              <span className={styles.claim} aria-hidden="true">
                {city.code}
                <small>{String(i + 1).padStart(2, '0')}</small>
              </span>
              <span>{item.title}</span>
            </span>
          </button>
        ))}
      </div>

      <section className={styles.deck} aria-label="비행 및 목적지">
        <div className={styles.readout}>
          <span className={styles.status}>
            <i />
            <b className={styles.flightLabel}>{status}</b>
            {!mounted && <b className={styles.arrivalLabel}>Arrived</b>}
            <span>
              <i className={styles.flightSeparator}>{arrived ? '/' : '→'}</i>
              {!mounted && <i className={styles.arrivalLabel}>/</i>} {city.code}
            </span>
          </span>
          <span className={styles.coords} data-visible={arrived}>
            {coordinates(id)}
          </span>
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
        {(arrived || !mounted) && prints.length > 0 && (
          <button
            className={styles.albumButton}
            type="button"
            aria-label={city.name + ' 사진첩 열기'}
            onClick={event =>
              setPhoto({
                index: 0,
                opener: event.currentTarget,
                input: event.detail > 0 ? 'pointer' : 'keyboard',
              })
            }
            data-preview={!mounted || undefined}
          >
            {prints.some(p => p.demo) ? '데모 사진첩' : '여행 사진첩'}
            <span>{String(prints.length).padStart(2, '0')}</span>
            <ArrowUpRight size={15} />
          </button>
        )}
        {!arrived && (
          <div className={styles.printCount}>
            {prints.some(p => p.demo) ? 'Demo photos' : 'Travel photos'}{' '}
            <span>× {String(prints.length).padStart(2, '0')}</span>
          </div>
        )}
      </section>
      <aside className={styles.credit} aria-label="지도 출처">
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
          aria-pressed="true"
          onClick={() => journey.current?.toggleCurrent()}
        >
          지표 파동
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
          cityId={id}
          photos={prints}
          start={photo.index}
          opener={photo.opener}
          input={photo.input}
          onClose={closePhoto}
        />
      )}
    </main>
  );
}
