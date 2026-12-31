// @vitest-environment node
import { join } from 'node:path';

import sharp from 'sharp';
import { expect, test } from 'vitest';

import {
  albums,
  cities,
  type CityId,
} from '@/components/travel-atlas/model/cities';

test('도시마다 지도에 올릴 인화지와 메타데이터를 지운 공개용 사진을 준비한다', async () => {
  const paths = new Set<string>();
  for (const city of Object.keys(cities) as CityId[]) {
    expect(albums[city].length).toBeGreaterThanOrEqual(4);
    for (const photo of albums[city]) {
      expect(photo.demo).toBe(false);
      expect(photo.src).toMatch(
        new RegExp('^/travel-atlas/photos/' + city + '-[0-9]+\\.webp$')
      );
      expect(paths.has(photo.src)).toBe(false);
      paths.add(photo.src);
      const image = await sharp(join('public', photo.src)).metadata();
      expect(image.format).toBe('webp');
      expect(image.width).toBe(photo.width);
      expect(image.height).toBe(photo.height);
      expect(image.exif).toBeUndefined();
      expect(image.xmp).toBeUndefined();
      expect(image.iptc).toBeUndefined();
      expect(image.icc).toBeUndefined();
    }
  }
});
