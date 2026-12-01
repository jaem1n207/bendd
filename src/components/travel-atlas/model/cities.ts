import photographs from '@/components/travel-atlas/model/albums.json';
import regions from '@/components/travel-atlas/model/regions.json';
import maps from '@/components/travel-atlas/model/cartography.json';
import { landing } from '@/components/travel-atlas/lib/flight';

export const cities = {
  barcelona: {
    name: 'Barcelona',
    country: 'Spain',
    code: 'BCN',
    flag: 'es',
    area: 'europe',
  },
  london: {
    name: 'London',
    country: 'United Kingdom',
    code: 'LHR',
    flag: 'gb',
    area: 'europe',
  },
  singapore: {
    name: 'Singapore',
    country: 'Singapore',
    code: 'SIN',
    flag: 'sg',
    area: 'malaya',
  },
  tokyo: {
    name: 'Tokyo',
    country: 'Japan',
    code: 'HND',
    flag: 'jp',
    area: 'japan',
  },
  osaka: {
    name: 'Osaka',
    country: 'Japan',
    code: 'KIX',
    flag: 'jp',
    area: 'japan',
  },
} as const;

export type CityId = keyof typeof cities;
export interface Photo {
  title: string;
  alt: string;
  src: string;
  author: string;
  demo: boolean;
  source?: string;
  license?: string;
  licenseUrl?: string;
}
export const albums: Record<CityId, Photo[]> = photographs;
export { maps, regions };
export const FIRST_CITY: CityId = 'barcelona';
export function cityCamera(id: CityId) {
  const [lon, lat] = maps[id].pin;
  return landing(lon, lat);
}
export function coordinates(id: CityId) {
  const [lon, lat] = maps[id].pin;
  return (
    lat.toFixed(3) +
    '° N  /  ' +
    Math.abs(lon).toFixed(3) +
    '° ' +
    (lon < 0 ? 'W' : 'E')
  );
}
