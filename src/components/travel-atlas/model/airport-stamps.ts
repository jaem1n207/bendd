import type { CityId } from '@/components/travel-atlas/model/cities';

// OurAirports runway endpoints projected onto a north-up 100 × 100 stamp.
// Each stroke starts at (x, y) and extends by its length at the given angle.
type Stroke = readonly [x: number, y: number, length: number, degrees: number];

export const airportStamps = {
  barcelona: {
    icao: 'LEBL',
    arrivals: 'Arribades',
    strokes: [
      [48.4, 75.3, 71.5, -71.1],
      [7, 58, 94.5, -24.5],
      [23.7, 92.3, 74.9, -24.5],
    ],
  },
  london: {
    icao: 'EGLL',
    arrivals: 'Arrivals',
    strokes: [
      [7, 34.6, 86, -0.3],
      [11, 65.8, 80.7, -0.3],
    ],
  },
  singapore: {
    icao: 'WSSS',
    arrivals: 'Ketibaan',
    strokes: [
      [34.2, 83.8, 51.8, -67.2],
      [24.2, 54.9, 51.9, -67.3],
      [55.7, 93, 51.7, -67.2],
    ],
  },
  tokyo: {
    icao: 'RJTT',
    arrivals: '到着',
    strokes: [
      [7, 44.3, 39.1, -55.1],
      [66.6, 87.7, 39.1, -47.5],
      [42.7, 15, 52.5, 60],
      [18, 25.2, 46.9, 60],
    ],
  },
  osaka: {
    icao: 'RJBB',
    arrivals: '到着',
    strokes: [
      [7, 61.6, 71.2, -39.3],
      [44.6, 83.5, 62.2, -39],
    ],
  },
} satisfies Record<
  CityId,
  { icao: string; arrivals: string; strokes: Stroke[] }
>;
