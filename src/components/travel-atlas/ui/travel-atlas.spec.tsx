import { render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';

import { ATLAS_ENTRY_SCRIPT } from '@/components/travel-atlas/model/entry';
import { TravelAtlas } from '@/components/travel-atlas/ui/travel-atlas';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('@/components/travel-atlas/model/journey', async importOriginal => ({
  ...(await importOriginal<typeof import('../model/journey')>()),
  createJourney: () => ({ sound: vi.fn(), destroy: vi.fn() }),
}));

afterEach(() => vi.restoreAllMocks());

test('첫 화면을 정하는 스크립트는 문서에만 포함하고 내부 이동에서는 만들지 않는다', () => {
  const html = renderToString(<TravelAtlas />);
  expect(html).toContain(ATLAS_ENTRY_SCRIPT);

  const errors = vi.spyOn(console, 'error');
  const { container } = render(<TravelAtlas />);
  expect(errors).not.toHaveBeenCalledWith(
    expect.stringContaining('Encountered a script tag')
  );
  expect(container.querySelector('main script')).toBeNull();
});
