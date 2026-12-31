import { expect, test } from '@playwright/test';

const origin =
  process.env.PLAYWRIGHT_BASE_URL ??
  `http://127.0.0.1:${process.env.CI ? 3001 : 3000}`;

test('새로고침은 클라이언트 번들 도착 전부터 완성된 도착 구도를 유지한다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + '/travel-atlas');
  await expect(page.locator('main[data-mode]')).toBeVisible();
  let resume!: () => void;
  const gate = new Promise<void>(resolve => {
    resume = resolve;
  });
  await page.route('**/_next/static/**/*.js', async route => {
    await gate;
    await route.continue().catch(() => {});
  });
  try {
    await page.reload({ waitUntil: 'commit' });
    const album = page.getByRole('button', { name: 'Barcelona 사진첩 열기' });
    await expect(album).toBeVisible({ timeout: 3500 });
    await expect(
      page.getByRole('button', { name: '비행 건너뛰기' })
    ).toBeHidden();
    const pin = page.locator('[data-anchor]');
    const before = await pin.boundingBox();
    const deck = await album.boundingBox();
    resume();
    await expect(page.locator('main')).toHaveAttribute('data-mode', 'arrived');
    expect(await pin.boundingBox()).toEqual(before);
    expect(await album.boundingBox()).toEqual(deck);
  } finally {
    resume();
  }
});

test('본문 미디어는 디코딩 전부터 원본 비율을 예약한다', async ({ page }) => {
  await page.goto(origin + '/article/zustand-vs-context-performance');
  const chart = page.locator('article img[src*="split-context-flame.gif"]');
  await chart.scrollIntoViewIfNeeded();
  const media = await chart.evaluate(async (node: HTMLImageElement) => {
    await node.decode();
    return {
      declared:
        Number(node.getAttribute('width')) /
        Number(node.getAttribute('height')),
      actual: node.naturalWidth / node.naturalHeight,
    };
  });
  expect(media.declared).toBeCloseTo(media.actual, 2);
  await page.goto(origin + '/article/immediate-motion-component');
  const video = page.locator('article video');
  await expect(video).toHaveAttribute('height', /^\d+$/);
});

test('지도 본문이 도착하기 전부터 데스크톱 전체 폭을 확보한다', async ({
  page,
}) => {
  const url = origin + '/travel-atlas';
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route('**/_next/static/**/*.js', route => route.abort());
  await page.route(url, async route => {
    const response = await route.fetch();
    const [head] = (await response.text()).split('</head>');
    await route.fulfill({
      response,
      body:
        head + '</head><body><main style="height:200vh"></main></body></html>',
    });
  });
  await page.goto(url);
  const bounds = await page.getByRole('main').boundingBox();
  expect(bounds?.width).toBe(await page.evaluate(() => innerWidth));
  await expect(page.locator('html')).toHaveCSS('scrollbar-gutter', 'auto');
});
