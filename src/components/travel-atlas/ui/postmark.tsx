import { useId } from 'react';

import { airportStamps } from '@/components/travel-atlas/model/airport-stamps';
import { cities, type CityId } from '@/components/travel-atlas/model/cities';
import styles from '@/components/travel-atlas/ui/photo-album.module.css';

// Original line drawings for the five postage stamps, in a 60 × 52 print area.
const landmarks = {
  barcelona:
    'M2 47H58 M5 46V35L10 31V45 M12 46L14 21L16 12L18 21L20 45 M20 45L22 14L24 6L26 14L27 31 M33 31L34 14L36 6L38 14L40 45 M40 45L42 21L44 12L46 21L48 46 M49 45V31L55 35V46 M17 45L30 25L43 45 M23 45Q30 24 37 45 M30 27V1M27 4H33 M16 25V32M44 25V32 M5 51H55',
  london:
    'M0 43H60 M1 39L13 28M47 28L59 39 M12 42V16L15 18L18 6L21 18L24 16V42 M36 42V16L39 18L42 6L45 18L48 16V42 M24 21H36M24 24H36M1 37H59M16 36V28Q18 24 20 28V36M40 36V28Q42 24 44 28V36M13 22H23M37 22H47 M6 47H29M34 47H55M20 51H45',
  singapore:
    'M1 46H59 M9 45Q9 30 2 20Q14 17 26 20Q17 30 17 45 M14 45V20M8 23L14 36L21 23 M25 45L28 17M32 45L32 17M37 45V17M42 45L41 17M47 45V17M53 45L50 17 M21 11Q38 7 58 10L54 15H25Z M3 50H55',
  tokyo:
    'M2 46H58 M17 46C26 32 28 19 30 3C32 19 34 32 43 46 M23 46Q30 34 37 46 M24 30H36V27H24Z M27 18H33V16H27Z M25 31L36 37M35 31L24 37 M27 25L32 20M28 20L33 25 M2 43V34H9V43H14V38 M45 42V32H49V24H53V40H58 M10 50H50',
  osaka:
    'M4 48H56L51 40H9Z M12 40V31M48 40V31 M15 31V22M45 31V22 M20 22V13M40 22V13 M3 30Q16 30 30 21Q44 30 57 30Z M8 21Q20 21 30 13Q40 21 52 21Z M14 12Q24 12 30 4Q36 12 46 12Z M24 12V8M36 12V8 M19 34V38M24 34V38M29 34V38M34 34V38M39 34V38 M15 45H22M32 43H45',
} satisfies Record<CityId, string>;

export function Postmark({ id }: { id: CityId }) {
  const arc = useId();
  const { airport, code } = cities[id];
  const { strokes, icao } = airportStamps[id];
  return (
    <svg
      viewBox="0 0 166 86"
      className={styles.postmark}
      role="img"
      aria-label={`${airport} 활주로 배치 · ${icao}`}
    >
      <g transform="translate(96 5) rotate(5 33 38)">
        <rect width="66" height="76" fill="currentColor" />
        <rect
          width="66"
          height="76"
          stroke="var(--stock-color)"
          strokeWidth="5"
          strokeDasharray="2.5 3.5"
          fill="none"
        />
        <g fill="var(--stock-color)">
          <rect x="5" y="5" width="56" height="66" />
          <circle cx="48" cy="16" r="6" fill="currentColor" opacity=".38" />
        </g>
        <path
          d={landmarks[id]}
          transform="translate(7 8) scale(.87)"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <text x="34" y="66" fill="currentColor" fontSize="14" letterSpacing="3">
          {code}
        </text>
      </g>
      <g className={styles.postalInk} transform="rotate(-12 63 44)">
        <g stroke="currentColor" strokeWidth="1.6" fill="none">
          <circle cx="63" cy="44" r="36" />
          <circle cx="63" cy="44" r="32.5" strokeWidth=".85" />
          <path id={arc} d="M38 44A25 25 0 0 1 88 44" stroke="none" />
          <path d="M7 38Q17 34 30 39M5 45Q17 41 30 46M3 52Q17 48 30 53M96 38C110 30 115 47 136 37M96 45C110 37 115 54 136 44M96 52C110 44 115 61 136 51" />
          <g transform="translate(46 26) scale(.34)" strokeWidth="6">
            {strokes.map(([x, y, length, degrees]) => (
              <path
                key={x}
                d={`M0 0h${length}`}
                transform={`translate(${x} ${y}) rotate(${degrees})`}
              />
            ))}
          </g>
        </g>
        <text fill="currentColor" fontSize="10" letterSpacing="1.5">
          <textPath href={`#${arc}`} startOffset="50%">
            {airport.toUpperCase()}
          </textPath>
        </text>
        <text
          x="63"
          y="68"
          fill="currentColor"
          fontSize="9"
          letterSpacing="1.2"
        >
          {icao}
        </text>
      </g>
    </svg>
  );
}
