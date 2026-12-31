import type { Metadata } from 'next';

import { TravelAtlas } from '@/components/travel-atlas';
import { siteMetadata } from '@/lib/site-metadata';

export const metadata: Metadata = {
  title: 'Travel Atlas',
  other: { 'bendd-surface': 'travel-atlas' },
  description: '야간 비행으로 다섯 도시의 여행 사진첩을 엽니다.',
  alternates: { canonical: siteMetadata.siteUrl + '/travel-atlas' },
};

export default function TravelAtlasPage() {
  return <TravelAtlas />;
}
