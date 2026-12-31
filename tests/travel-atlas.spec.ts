import { expect, test, type Page } from '@playwright/test';

const baseURL =
  process.env.PLAYWRIGHT_BASE_URL ??
  `http://127.0.0.1:${process.env.CI ? 3001 : 3000}`;
const url = baseURL + '/travel-atlas';

async function measureWaveAtLimb(times: number[]) {
  const root = document.querySelector('main')!;
  const slider = root.querySelector<HTMLInputElement>('[data-timeline]')!;
  const toggle = root.querySelector<HTMLButtonElement>(
    '[data-current-toggle]'
  )!;
  const gl = root
    .querySelector<HTMLCanvasElement>('[data-terrain]')!
    .getContext('webgl')!;
  const seek = (t: number) => {
    slider.value = String(t);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  };
  if (toggle.getAttribute('aria-pressed') === 'true') {
    toggle.click();
  }
  // The first visible frame sizes the WebGL drawing buffer.
  seek(times[0] - 0.02);
  const w = gl.drawingBufferWidth,
    h = gl.drawingBufferHeight;
  const pixels = () => {
    const data = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return data;
  };
  const references = times.map(t => {
    seek(t - 0.01);
    let sky: Uint8Array | undefined;
    const draw = gl.drawArrays;
    try {
      // Keep the sky before the globe covers it to locate the rendered horizon.
      gl.drawArrays = (mode, first, count) => {
        draw.call(gl, mode, first, count);
        const program = gl.getParameter(gl.CURRENT_PROGRAM);
        if (gl.getUniformLocation(program, 'panorama')) {
          sky = pixels();
        }
      };
      seek(t);
    } finally {
      gl.drawArrays = draw;
    }
    if (!sky) {
      throw new Error('Sky pass missing');
    }
    return { sky, terrain: pixels() };
  });
  toggle.click();
  function measure(t: number, index: number) {
    seek(t - 0.01);
    seek(t);
    const lit = pixels(),
      { sky, terrain } = references[index];
    let skyPixels = 0,
      litSky = 0,
      litGround = 0;
    for (let x = 0; x < w; x++) {
      let above = true;
      for (let y = h - 1; y >= 0; y--) {
        const i = 4 * (y * w + x);
        above &&=
          sky[i] === terrain[i] &&
          sky[i + 1] === terrain[i + 1] &&
          sky[i + 2] === terrain[i + 2];
        const change = Math.max(
          Math.abs(lit[i] - terrain[i]),
          Math.abs(lit[i + 1] - terrain[i + 1]),
          Math.abs(lit[i + 2] - terrain[i + 2])
        );
        if (above) {
          skyPixels++;
          litSky += Number(change > 0);
        } else if (change > 8) {
          litGround++;
        }
      }
    }
    return { t, skyPixels, litSky, litGround };
  }
  // Wait for the wave material on a cold page before comparing the limb.
  const end = performance.now() + 8000;
  while (measure(times[0], 0).litGround === 0 && performance.now() < end) {
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  return times.map(measure);
}

test('파동이 지평선을 돌아갈 때 보이는 지표만 밝히고 하늘을 그대로 둔다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await page.goto(url + '?studio=1');
  await expect(page.getByRole('main')).toHaveAttribute('data-booted', 'true');
  const frames = await page.evaluate(measureWaveAtLimb, [3.62, 3.91, 4.18]);
  for (const frame of frames) {
    expect(frame.skyPixels).toBeGreaterThan(1000);
    expect(frame.litGround).toBeGreaterThan(200);
    expect(frame.litSky).toBe(0);
  }
});

function horizonContrast() {
  const slider = document.querySelector<HTMLInputElement>('[data-timeline]')!;
  const canvas = document.querySelector<HTMLCanvasElement>('[data-terrain]')!;
  const probe = document.createElement('canvas');
  probe.width = 1280;
  probe.height = 720;
  const brush = probe.getContext('2d', { willReadFrequently: true })!;
  return [6.64, 6.7, 6.74, 6.81].map(time => {
    slider.value = String(time);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    brush.drawImage(canvas, 0, 0, probe.width, probe.height);
    // The sea below the horizon has no street lights in this part of the descent.
    const strip = brush.getImageData(280, 0, 720, 350);
    const peaks: number[] = [];
    const row = strip.width * 4;
    for (let x = 0; x < strip.width; x += 15) {
      let peak = 0;
      for (let i = row + x * 4 + 2; i < strip.data.length; i += row) {
        peak = Math.max(peak, Math.abs(strip.data[i] - strip.data[i - row]));
      }
      peaks.push(peak);
    }
    return peaks.sort((a, b) => a - b)[Math.floor(peaks.length / 2)];
  });
}

test('하강 중 하늘과 바다가 한 픽셀 경계에서 끊기지 않는다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(url + '?studio=1');
  await expect(page.getByRole('main')).toHaveAttribute('data-map', 'ready');
  const contrast = await page.evaluate(horizonContrast);
  expect(Math.max(...contrast)).toBeLessThan(32);
  expect(Math.min(...contrast)).toBeGreaterThan(0);
});

test('비행 시간이 눈금 사이에 끝나도 검수 막대의 End 키로 도착한다', async ({
  page,
}) => {
  await page.goto(url + '?studio=1');
  const main = page.getByRole('main');
  await expect(main).toHaveAttribute('data-map', 'ready');
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.getByRole('button', { name: 'Singapore', exact: true }).click();
  await expect(main).toHaveAttribute('data-mode', 'transfer');
  await page.getByRole('slider', { name: '재생 위치' }).press('End');
  await expect(main).toHaveAttribute('data-mode', 'arrived');
  await expect(
    page.getByRole('button', { name: 'Singapore 사진첩 열기' })
  ).toBeVisible();
});

test('일반 첫 비행에서만 지표 파동을 준비한다', async ({ page }) => {
  let maps = 0;
  page.on('request', request => {
    if (request.url().endsWith('/opening-current.webp')) {
      maps++;
    }
  });
  await page.goto(url);
  const main = page.getByRole('main');
  await expect(main).toHaveAttribute('data-booted', 'true');
  await expect.poll(() => maps).toBe(1);
  await page.reload();
  await expect(main).toHaveAttribute('data-booted', 'true');
  await expect(main).toHaveAttribute('data-mode', 'arrived');
  expect(maps).toBe(1);
});

test('검수 화면에서 지표 파동을 켜고 끄면 같은 프레임이 복원된다', async ({
  page,
}) => {
  const currents: string[] = [];
  page.on('request', request => {
    if (request.url().endsWith('/opening-current.webp')) {
      currents.push(request.url());
    }
  });
  await page.goto(url + '?studio=1&wave=0');
  const main = page.getByRole('main');
  await expect(main).toHaveAttribute('data-booted', 'true');
  const toggle = page.getByRole('button', { name: '지표 파동' });
  const stamp = (time: number) =>
    main.evaluate((root, t) => {
      const slider = root.querySelector<HTMLInputElement>('[data-timeline]')!;
      const terrain = root.querySelector<HTMLCanvasElement>('[data-terrain]')!;
      // Draw synchronously before WebGL releases its default framebuffer.
      for (const at of [t - 0.01, t]) {
        slider.value = String(at);
        slider.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const probe = document.createElement('canvas');
      probe.width = 96;
      probe.height = 64;
      const ink = probe.getContext('2d')!;
      ink.drawImage(terrain, 0, 0, 96, 64);
      return ink
        .getImageData(0, 0, 96, 64)
        .data.reduce(
          (hash, value) => Math.imul(hash ^ value, 16777619),
          2166136261
        );
    }, time);
  const early = await stamp(1.32);
  const descent = await stamp(6.2);
  const original = await stamp(2.28);
  expect(currents).toHaveLength(0);
  await toggle.focus();
  await toggle.press('Space');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(main).toHaveAttribute('data-elapsed', '2.280');
  await expect(page).toHaveURL(/\?studio=1$/);
  await expect.poll(() => stamp(2.28)).not.toBe(original);
  expect(await stamp(1.32)).toBe(early);
  expect(await stamp(6.2)).toBe(descent);
  await stamp(2.28);
  await toggle.press('Space');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page).toHaveURL(/wave=0/);
  await expect(main).toHaveAttribute('data-elapsed', '2.280');
  expect(await stamp(2.28)).toBe(original);
  expect(currents).toHaveLength(1);
  await page.setViewportSize({ width: 320, height: 693 });
  const bounds = await toggle.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
});

test('파동 지도가 지연돼도 비행을 시작하고 Skip으로 즉시 도착한다', async ({
  page,
}) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => {
    release = resolve;
  });
  await page.route('**/opening-current.webp', async route => {
    await pending;
    await route.abort().catch(() => {});
  });
  const requested = page.waitForRequest('**/opening-current.webp');
  await page.goto(url + '?studio=1');
  const main = page.getByRole('main');
  try {
    await requested;
    await expect(main).toHaveAttribute('data-booted', 'true');
    await page.getByRole('button', { name: '첫 비행' }).click();
    await page.evaluate(async () => {
      for (let i = 0; i < 16; i++) {
        await new Promise(requestAnimationFrame);
      }
    });
    await expect
      .poll(async () => Number(await main.getAttribute('data-elapsed')))
      .toBeGreaterThan(0);
    await page.getByRole('button', { name: '비행 건너뛰기' }).click();
    await expect(main).toHaveAttribute('data-mode', 'arrived');
  } finally {
    release();
  }
});

test('첫 암전이 데스크톱 뷰포트의 오른쪽 끝까지 덮인다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url + '?studio=1');
  const edge = await page.getByRole('main').evaluate(el => ({
    right: el.getBoundingClientRect().right,
    viewport: window.innerWidth,
  }));
  expect(edge.right).toBe(edge.viewport);
});

test('실눈에서 착륙까지 같은 여객기를 한 번씩 그리고 선회하면 실루엣이 후방 시점으로 바뀐다', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const brush = CanvasRenderingContext2D.prototype;
    const clear = brush.clearRect,
      draw = brush.drawImage;
    const ids = new WeakMap<HTMLCanvasElement, number>();
    let nextID = 0;
    const sampler = document.createElement('canvas');
    sampler.width = sampler.height = 96;
    const pixels = sampler.getContext('2d', { willReadFrequently: true })!;
    brush.clearRect = function (...args) {
      if (this.canvas.hasAttribute('data-lights')) {
        this.canvas.dataset.airframes = '';
      }
      return clear.apply(this, args);
    };
    brush.drawImage = function (source: CanvasImageSource, ...args: number[]) {
      if (
        source instanceof HTMLCanvasElement &&
        source.dataset.airframe === 'twinjet' &&
        this.canvas.hasAttribute('data-lights')
      ) {
        if (!ids.has(source)) {
          ids.set(source, ++nextID);
        }
        this.canvas.dataset.airframes +=
          [ids.get(source), args[2], args[3]].join(',') + '|';
        pixels.clearRect(0, 0, 96, 96);
        pixels.drawImage(source, 0, 0, 96, 96);
        const rgba = pixels.getImageData(0, 0, 96, 96).data;
        let first = 96,
          last = -1;
        for (let i = 3; i < rgba.length; i += 4) {
          if (rgba[i] < 96) {
            continue;
          }
          const row = Math.floor(i / 4 / 96);
          first = Math.min(first, row);
          last = Math.max(last, row);
        }
        this.canvas.dataset.shape = String(last - first + 1);
        const m = this.getTransform(),
          bottom = args[1] + (args[3] * (last + 1)) / 96;
        this.canvas.dataset.tail = String(
          ((m.f + m.d * bottom) * this.canvas.clientHeight) / this.canvas.height
        );
      }
      return Reflect.apply(draw, this, [source, ...args]);
    };
  });
  await page.goto(url + '?studio=1');
  await expect(page.getByRole('main')).toHaveAttribute('data-booted', 'true');
  const slider = page.getByRole('slider', { name: '재생 위치' });
  const light = page.locator('[data-lights]');
  const frames = [];
  const profile = [];
  for (const time of [
    '0.12',
    '0.55',
    '0.57',
    '0.95',
    '1.32',
    '1.84',
    '2.20',
    '2.65',
    '3.74',
    '4.65',
    '6.54',
    '7.84',
  ]) {
    await slider.fill(time);
    frames.push(await light.getAttribute('data-airframes'));
    profile.push(Number(await light.getAttribute('data-shape')));
  }
  expect(Math.min(...profile)).toBeGreaterThan(10);
  expect(Math.max(...profile) - Math.min(...profile)).toBeGreaterThan(8);
  expect(new Set(frames).size).toBe(1);
  expect(frames[0]?.split('|').filter(Boolean)).toHaveLength(1);
  await page.setViewportSize({ width: 844, height: 390 });
  await slider.fill('4.65');
  const nav = await page
    .getByRole('navigation', { name: '목적지' })
    .boundingBox();
  expect(Number(await light.getAttribute('data-tail'))).toBeLessThan(
    nav!.y - 8
  );
});

test('홈 탑승권을 한 번 누르면 절취음에 이어 같은 장치에서 객실음이 재생된다', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'sound-enabled',
      JSON.stringify({ state: { isSoundEnabled: true }, version: 0 })
    );
    let paper: BaseAudioContext | undefined;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const result = start.apply(this, args);
      if (location.pathname === '/' && !this.loop) {
        paper = this.context;
      }
      if (
        location.pathname === '/travel-atlas' &&
        this.loop &&
        this.context === paper
      ) {
        document.documentElement.dataset.boardingAudio = this.context.state;
      }
      return result;
    };
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(baseURL);
  await page.getByRole('link', { name: /바르셀로나행 탑승하기/ }).click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-boarding-audio',
    'running'
  );
});

test('착지 안내음을 재생하고 사진 네 장은 조용히 나타난다', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const bufferStart = AudioBufferSourceNode.prototype.start;
    const oscillatorStart = OscillatorNode.prototype.start;
    const counts = { paper: 0, flaps: 0, tones: 0 };
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (!this.loop) {
        const t = Number(
          document.querySelector<HTMLElement>('main[data-mode]')?.dataset
            .elapsed
        );
        if (t >= 8.4 && t < 9.2) {
          document.documentElement.dataset.flaps = String(++counts.flaps);
        } else {
          document.documentElement.dataset.paper = String(++counts.paper);
        }
      }
      return bufferStart.apply(this, args);
    };
    OscillatorNode.prototype.start = function (...args) {
      if (this.type === 'sine') {
        document.documentElement.dataset.tones = String(++counts.tones);
      }
      return oscillatorStart.apply(this, args);
    };
  });
  await page.goto(url + '?studio=1');
  await expect(page.getByRole('main')).toHaveAttribute('data-booted', 'true');
  const sound = page.getByRole('button', { name: '객실 사운드' });
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.click();
  const timeline = page.getByRole('slider', { name: '재생 위치' });
  await timeline.fill(
    (Number(await timeline.getAttribute('max')) * 0.6).toFixed(2)
  );
  await page.getByRole('button', { name: '재생', exact: true }).click();
  await expect(page.getByRole('main')).toHaveAttribute('data-mode', 'arrived', {
    timeout: 11000,
  });
  await expect(page.locator('html')).toHaveAttribute('data-tones', '2');
  await expect(page.locator('html')).toHaveAttribute('data-flaps', /^[1-9]/);
  expect(await page.locator('html').getAttribute('data-paper')).toBeNull();
  await expect(page.locator('[data-print]:not([inert])')).toHaveCount(4);
});

test('도착 안내판은 한 칸에서 공항을 미리 보고 클릭과 키보드로 정보를 넘긴다', async ({
  page,
}) => {
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  const board = page.locator('[data-board]');
  const control = board.getByRole('button');
  const flag = board.locator('img[data-flag]');
  await expect(flag).toHaveAttribute('src', /flags\/es\.webp/);
  const drums = control.locator('[data-drum]');
  const letter = (i: number) => drums.nth(i).locator('[data-letter]');
  await drums.nth(2).hover();
  await expect(letter(2)).toHaveText('BCN');
  await expect(letter(1)).toHaveText('A');
  await expect(letter(3)).toHaveText('C');
  await expect(control).toContainText('El Prat');
  await drums.nth(3).evaluate(cell => {
    const observer = new MutationObserver(() => {
      cell.dataset.turning = String(
        cell.closest('button')?.querySelectorAll('[data-reel]:not([hidden])')
          .length
      );
      observer.disconnect();
    });
    observer.observe(cell.querySelector('[data-reel]')!, {
      attributeFilter: ['hidden'],
    });
  });
  await drums.nth(3).hover();
  await expect(drums.nth(3)).toHaveAttribute('data-turning', '1');
  await expect(letter(2)).toHaveText('R');
  await drums.nth(2).click();
  const reading = page.locator('#atlas-board-reading');
  await expect(reading).toHaveText('공항 El Prat');
  await expect(letter(0)).toHaveText('E');
  await expect(letter(1)).toHaveText('L');
  await control.press('Space');
  await expect(reading).toHaveText('지도 핀 위도 41.390° N');
  await expect(control.locator('[data-reel]:visible')).toHaveCount(0);
  await control.press('Enter');
  await expect(reading).toHaveText('지도 핀 경도 2.169° E');
  await page
    .getByRole('button', { name: 'London', exact: true })
    .press('Shift+Enter');
  await expect(flag).toHaveAttribute('src', /flags\/gb\.webp/);
  await expect(reading).toHaveText('도시 London');
  await expect
    .poll(() => flag.evaluate(el => el.clientWidth / el.clientHeight))
    .toBeCloseTo(2, 1);
});

test('첫 비행에서 Barcelona를 다시 누르면 그 프레임에 앨범이 열린다', async ({
  page,
}) => {
  await page.goto(url + '?studio=1');
  const main = page.getByRole('main');
  await expect(main).toHaveAttribute('data-map', 'ready');
  const slider = page.getByRole('slider', { name: '재생 위치' });
  await slider.fill(
    (Number(await slider.getAttribute('max')) - 0.25).toFixed(2)
  );
  const cards = main.locator('[data-print]:not([inert])');
  await expect(cards).toHaveCount(4);
  await page.getByRole('button', { name: 'Barcelona', exact: true }).click();
  const afterInput = await main.evaluate(el => ({
    mode: el.getAttribute('data-mode'),
    cards: el.querySelectorAll('[data-print]:not([inert])').length,
  }));
  expect(afterInput).toEqual({ mode: 'arrived', cards: 4 });
});

test('목적지에 초점을 둔 채 비행 또는 즉시 도착을 고른다', async ({ page }) => {
  await page.goto(url);
  const london = page.getByRole('button', { name: 'London', exact: true });
  const singapore = page.getByRole('button', {
    name: 'Singapore',
    exact: true,
  });
  await london.focus();
  await page.keyboard.press('Shift+Enter');
  const main = page.getByRole('main');
  await expect(main).toHaveAttribute('data-mode', 'arrived');
  await expect(page.getByRole('status')).toContainText('London 도착');
  await page.keyboard.press('ArrowRight');
  await expect(singapore).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(main).toHaveAttribute('data-mode', 'transfer');
  await page.keyboard.press('Enter');
  await expect(main).toHaveAttribute('data-mode', 'arrived');
  await expect(singapore).toBeFocused();
});

test('첫 비행 건너뛰기, 사진 탐색과 같은 페이지 새로고침', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  const main = page.getByRole('main');
  await expect(main).toHaveAttribute('data-mode', 'arrived');
  const photo = page.getByRole('button', { name: 'Sagrada Família 사진 열기' });
  await photo.focus();
  await page.keyboard.press('Enter');
  const viewer = page.getByRole('dialog');
  await expect(viewer).toBeVisible();
  await viewer.evaluate(el =>
    el.querySelectorAll<HTMLImageElement>('[data-sheet] img')[1].decode()
  );
  await page.keyboard.press('ArrowRight');
  await expect(viewer.getByRole('heading')).toHaveText('Downhill');
  expect(
    await viewer.evaluate(
      el =>
        [...el.querySelectorAll('canvas')].flatMap(c => c.getAnimations())
          .length
    )
  ).toBe(0);
  await page.keyboard.press('Escape');
  await expect(photo).toBeFocused();
  await page.reload();
  await expect(main).toHaveAttribute('data-mode', 'arrived');
});

test('새로고침한 문서에서도 홈에서 다시 탑승하거나 뒤로 가면 첫 비행을 시작한다', async ({
  page,
}) => {
  await page.goto(url);
  const main = page.locator('main[data-mode]');
  await expect(main).toHaveAttribute('data-mode', 'wake');
  await page.reload();
  await expect(main).toHaveAttribute('data-mode', 'arrived');
  const home = page.getByRole('link', { name: 'bendd 홈으로' });
  const ticket = page.getByRole('link', { name: /바르셀로나행 탑승하기/ });
  await home.click();
  await ticket.click();
  await expect(main).toHaveAttribute('data-mode', 'wake');
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await home.click();
  await expect(ticket).toBeVisible();
  await page.goBack();
  await expect(main).toHaveAttribute('data-mode', 'wake');
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.goto(baseURL + '/craft');
  await page.goBack();
  await expect(main).toHaveAttribute('data-mode', 'wake');
});

test('작은 가로 화면에서도 지도 출처가 보이고 사진첩을 닫을 수 있다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  const sources = page.getByRole('complementary', { name: '지도 출처' });
  await expect(sources).toBeInViewport({ ratio: 1 });
  const header = await page.locator('main header').boundingBox();
  const board = await page.locator('[data-board]').boundingBox();
  expect(board!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  await page.locator('[data-print]').first().click();
  await page.getByRole('button', { name: '사진 닫기' }).click();
  await expect(page.getByRole('dialog')).not.toBeAttached();
});

test('화면 회전 후에도 사진 제목, 필름 선택과 스크롤 위치가 같은 사진을 가리킨다', async ({
  page,
}) => {
  await page.goto(url);
  await expect(page.getByRole('main')).toHaveAttribute('data-booted', 'true');
  await page
    .getByRole('button', { name: 'London', exact: true })
    .press('Shift+Enter');
  const opener = page.getByRole('button', {
    name: 'Violet Hour 사진 열기',
  });
  await opener.click();
  const album = page.getByRole('dialog', { name: 'London 사진첩' });
  const rail = album.locator('[data-photo-rail]');
  const film = album.getByRole('navigation', { name: '앨범 사진 탐색' });
  await expect(
    album.getByRole('img', { name: 'Heathrow 활주로 배치 · EGLL' })
  ).toBeVisible();
  await expect(album.getByRole('heading')).toHaveText('Violet Hour');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => rail.evaluate(el => el.scrollLeft / el.clientWidth))
    .toBeCloseTo(2);
  await rail.evaluate(el => {
    el.scrollTo({ left: el.clientWidth, behavior: 'instant' });
  });
  const second = film.getByRole('button', {
    name: '02 Phone Box 사진으로 이동',
  });
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(album.getByRole('heading')).toHaveText('Phone Box');
  await expect(album.getByText('길모퉁이에서 만난 익숙한 빨강.')).toBeVisible();
  await expect(album.getByText('데모 사진', { exact: false })).toHaveCount(0);
  await second.press('End');
  const exposures = film.locator('button[aria-pressed]');
  const last = exposures.last();
  const count = await exposures.count();
  await expect(last).toBeFocused();
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await expect(
    album.getByText(`${count} / ${count}`, { exact: true })
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await page.keyboard.press('ArrowRight');
  await expect(album.getByRole('heading')).toHaveText('Tower Bridge');
  await rail.evaluate(async el => {
    const film = el.closest('dialog')!.querySelectorAll('nav [aria-pressed]');
    const pick = (i: number) =>
      film[i].dispatchEvent(
        new MouseEvent('click', { bubbles: true, detail: 1 })
      );
    const moving = new Promise<void>(done =>
      el.addEventListener('scroll', () => done(), { once: true })
    );
    pick(1);
    await moving;
    pick(2);
  });
  await expect(album.getByRole('heading')).toHaveText('Violet Hour');
  await expect
    .poll(() =>
      rail.evaluate(async el => {
        const offset = () =>
          Math.abs(
            el.scrollLeft - 2 * el.querySelector('[data-sheet]')!.clientWidth
          );
        const start = offset();
        await new Promise<void>(done =>
          requestAnimationFrame(() => requestAnimationFrame(() => done()))
        );
        return Math.max(start, offset());
      })
    )
    .toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 320, height: 568 });
  await expect
    .poll(() => album.evaluate(el => el.scrollHeight - el.clientHeight))
    .toBe(0);
  await page.keyboard.press('ArrowLeft');
  await expect(album.getByRole('heading')).toHaveText('Phone Box');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect
    .poll(() => rail.evaluate(el => el.scrollLeft / el.clientWidth))
    .toBeCloseTo(1);
  await expect(album.getByRole('heading')).toHaveText('Phone Box');
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  const cover = page.getByRole('button', { name: 'London 사진첩 열기' });
  await cover.press('Enter');
  await expect(album.getByRole('heading')).toHaveText('Tower Bridge');
  const exit = await album.evaluate(el => {
    el.querySelector('[aria-label="사진 닫기"]')!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1 })
    );
    return el.getAnimations().map(a => a.effect?.getTiming().duration);
  });
  expect(exit).toEqual([150]);
  await expect(cover).toBeFocused();
});

test('지도 인화지의 모서리에서 확대하고 넘겨 본 사진의 지도 자리로 돌아간다', async ({
  page,
}) => {
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  const corner = await page.evaluate(async () => {
    const card =
      document.querySelectorAll<HTMLButtonElement>('[data-print]')[1];
    card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await new Promise(requestAnimationFrame);
    const viewer = document.querySelector('dialog[open]')!;
    const moving = viewer.querySelector('[data-moving-paper]')!;
    const animations = viewer.getAnimations({ subtree: true });
    for (const animation of animations) {
      animation.pause();
      animation.currentTime = 0;
    }
    const map = card.getBoundingClientRect(),
      sheet = moving.getBoundingClientRect();
    const error = Math.max(
      Math.abs(map.left - sheet.left),
      Math.abs(map.top - sheet.top),
      Math.abs(map.right - sheet.right),
      Math.abs(map.bottom - sheet.bottom)
    );
    for (const animation of animations) {
      animation.play();
    }
    return error;
  });
  expect(corner).toBeLessThan(1);
  const viewer = page.getByRole('dialog');
  await expect(viewer.getByRole('heading')).toHaveText('Downhill');
  await expect(viewer.locator('[data-moving-paper]')).toHaveCount(0);
  const join = await viewer.evaluate(el => {
    const sheet = el.querySelector('[data-sheet][aria-hidden="false"]')!;
    const photo = sheet.querySelector('img')!.getBoundingClientRect();
    const caption = sheet
      .querySelector('[data-caption]')!
      .getBoundingClientRect();
    return Math.max(
      Math.abs(photo.bottom - caption.top),
      Math.abs(photo.left - caption.left),
      Math.abs(photo.right - caption.right)
    );
  });
  expect(join).toBeLessThan(0.1);
  const turn = await viewer.evaluate(async el => {
    const film = el.querySelectorAll<HTMLButtonElement>('nav [aria-pressed]');
    film[3].dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1 })
    );
    await new Promise(requestAnimationFrame);
    const sheets = Array.from(el.querySelectorAll('[data-sheet]'));
    const moving = sheets.flatMap((s, i) =>
      getComputedStyle(s).visibility === 'visible' ? [i] : []
    );
    return moving;
  });
  expect(turn).toEqual([1, 3]);
  await expect(viewer.locator('[data-turning]')).toHaveCount(0);
  await expect(viewer.getByRole('heading')).toHaveText('Barceloneta');
  await expect
    .poll(() =>
      viewer.evaluate(el => el.getAnimations({ subtree: true }).length)
    )
    .toBe(0);
  const returning = await viewer.evaluate(async el => {
    el.querySelector('[aria-label="사진 닫기"]')!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1 })
    );
    await new Promise(requestAnimationFrame);
    return document
      .querySelector('[data-print][data-in-transit]')
      ?.getAttribute('aria-label');
  });
  expect(returning).toBe('Barceloneta 사진 열기');
  await expect(viewer).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Downhill 사진 열기' })
  ).toBeFocused();
  await expect(page.locator('[data-in-transit]')).toHaveCount(0);
});

test('다음 인화지는 두 장까지만 포개지고 마지막 장에서는 사라진다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  await page.locator('[data-print]').first().click();
  const album = page.getByRole('dialog');
  const front = album.locator('[data-sheet][aria-hidden="false"]');
  const stack = album.locator(
    '[data-sheet][aria-hidden="false"] + div [data-stack]'
  );
  const film = album.locator('nav button[aria-pressed]');
  await expect(stack).toHaveAttribute('aria-hidden', 'true');
  await expect(stack.locator('img')).toHaveCount(2);
  const edges = await front.evaluate(el => {
    const photo = el.querySelector('img')!.getBoundingClientRect();
    const [next, last] = Array.from(
      el.nextElementSibling!.querySelectorAll('[data-stack] > *'),
      item => item.getBoundingClientRect()
    );
    return [next.right - photo.right, photo.left - last.left];
  });
  for (const edge of edges) {
    expect(edge).toBeGreaterThan(5);
  }
  await film.first().press('End');
  await expect(stack.locator('img')).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await expect(stack.locator('img')).toHaveCount(1);
  const lastPhoto = await film.last().locator('img').getAttribute('src');
  await expect(stack.locator('img')).toHaveAttribute('src', lastPhoto!);
});

test('지도에 없는 필름 사진도 닫을 때 인화지가 돌아간다', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  const opener = page.locator('[data-print]').first();
  await opener.click();
  const viewer = page.getByRole('dialog');
  await viewer
    .getByRole('button', { name: '01 Sagrada Família 사진으로 이동' })
    .press('End');
  await expect(viewer.getByRole('heading')).toHaveText('Cafè');
  await viewer
    .locator('[data-sheet][aria-hidden="false"] img')
    .evaluate(image => (image as HTMLImageElement).decode());
  const returning = await viewer.evaluate(el => {
    el.querySelector<HTMLButtonElement>(
      '[aria-label="사진 닫기"]'
    )!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    return !!el.querySelector('[data-moving-paper]');
  });
  expect(returning).toBe(true);
  await expect(viewer).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('일본 메뉴 키보드 탐색과 재생 중 모션 감소', async ({ page }) => {
  await page.goto(url);
  const japan = page.getByRole('button', { name: 'Japan' });
  await japan.focus();
  await page.keyboard.press('ArrowDown');
  const tokyo = page.getByRole('button', { name: /Tokyo/ });
  await expect(tokyo).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('Tokyo');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByRole('main')).toHaveAttribute('data-mode', 'arrived');
  await japan.click();
  await page.getByRole('button', { name: /Osaka/ }).click();
  await expect(page.getByRole('main')).toHaveAttribute('data-mode', 'arrived');
  await expect(
    page.getByRole('button', { name: 'Riverside 사진 열기' })
  ).toBeVisible();
});

test('응답이 늦은 이전 목적지가 새 사진첩을 덮지 않는다', async ({ page }) => {
  let release: () => void = () => {};
  const delayed = new Promise<void>(resolve => {
    release = resolve;
  });
  await page.route('**/maps/london-lanes.webp', async route => {
    await delayed;
    await route.continue().catch(() => {});
  });
  await page.goto(url);
  await expect(page.getByRole('main')).toHaveAttribute('data-map', 'ready');
  const waiting = page.waitForRequest('**/maps/london-lanes.webp');
  await page.getByRole('button', { name: 'London', exact: true }).click();
  await waiting;
  await page.getByRole('button', { name: 'Singapore', exact: true }).click();
  await page.getByRole('button', { name: '선택한 도시에 바로 도착' }).click();
  release();
  await expect(page.getByRole('main')).toHaveAttribute('data-map', 'ready');
  await expect(page.getByRole('status')).toContainText('Singapore 도착');
  await expect(
    page.getByRole('button', { name: 'Marina Bay 사진 열기' })
  ).toBeVisible();
});

test('지도 응답 전에 모션 감소를 켜면 목적지 정적 화면에 정착한다', async ({
  page,
}) => {
  const pending = Promise.withResolvers<void>();
  await page.route('**/maps/london-lanes.webp', async route => {
    await pending.promise;
    await route.continue().catch(() => {});
  });
  try {
    await page.goto(url);
    const main = page.getByRole('main');
    await expect(main).toHaveAttribute('data-map', 'ready');
    const loading = page.waitForRequest('**/maps/london-lanes.webp');
    await page.getByRole('button', { name: 'London', exact: true }).click();
    await loading;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(main).toHaveAttribute('data-mode', 'arrived');
    await expect(main).toHaveAttribute('data-map', 'still');
    await expect(page.getByRole('status')).toContainText('London 도착');
  } finally {
    pending.resolve();
  }
});

test('모션 감소로 첫 진입하면 정적 지도를 쓰고 다음 비행에서 렌더러를 연다', async ({
  page,
}) => {
  const terrain: string[] = [];
  page.on('request', req => {
    if (
      /\/maps\/.*(?:-lanes|-coasts|earth|opening-current)\.webp/.test(req.url())
    ) {
      terrain.push(req.url());
    }
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  const main = page.getByRole('main');
  await expect(main).toHaveAttribute('data-mode', 'arrived');
  await expect(main).toHaveAttribute('data-map', 'still');
  await page.getByRole('button', { name: 'Singapore', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Marina Bay 사진 열기' })
  ).toBeVisible();
  expect(terrain).toHaveLength(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'London', exact: true }).click();
  await expect(main).toHaveAttribute('data-mode', 'transfer');
  await expect(main).toHaveAttribute('data-map', 'ready');
});

test('싱가포르 순항 중 도쿄로 바꿔도 기체 고도와 카메라 높이를 유지한다', async ({
  page,
}) => {
  await page.goto(url + '?studio=1');
  const main = page.getByRole('main');
  await expect(main).toHaveAttribute('data-booted', 'true');
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.getByRole('button', { name: 'Singapore', exact: true }).click();
  await expect(main).toHaveAttribute('data-map', 'ready');
  const timeline = page.getByRole('slider', { name: '재생 위치' });
  await timeline.fill(
    (Number(await timeline.getAttribute('max')) * 0.53).toFixed(2)
  );
  const view = () =>
    main.evaluate(el => [
      el.dataset.range,
      el.dataset.pitch,
      el.dataset.altitude,
    ]);
  const cruise = await view();
  expect(Number(cruise[2])).toBeCloseTo(11);
  await page.getByRole('button', { name: 'Japan' }).click();
  await page.getByRole('button', { name: 'Tokyo HND' }).click();
  const duration = Number(await timeline.getAttribute('max'));
  for (const fraction of [0, 0.15, 0.4]) {
    await timeline.fill(String(Math.round(duration * fraction * 100) / 100));
    expect(await view()).toEqual(cruise);
  }
});

test('새 도시의 지도는 프레임당 최대 2MiB씩 전송한다', async ({ page }) => {
  await page.goto(url + '?studio=1');
  const main = page.getByRole('main');
  await expect(main).toHaveAttribute('data-booted', 'true');
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  const terrain = page.locator('canvas[data-terrain]');
  await terrain.evaluate(element => {
    if (!(element instanceof HTMLCanvasElement)) {
      throw new Error('Missing terrain');
    }
    const gl = element.getContext('webgl')!;
    const upload = gl.texImage2D;
    const subImage = gl.texSubImage2D;
    let largest = 0,
      frameTexels = 0,
      transferred = 0;
    function observePixels(args: unknown[]) {
      const image = args.at(-1);
      if (image instanceof ImageBitmap) {
        const texels = image.width * image.height;
        frameTexels += texels;
        transferred += texels;
        largest = Math.max(largest, frameTexels);
        element.dataset.largestUpload = String(largest);
        element.dataset.transferred = String(transferred);
      }
    }
    gl.texSubImage2D = function (...args: unknown[]) {
      observePixels(args);
      return Reflect.apply(subImage, gl, args);
    };
    let count = 0,
      burst = 0,
      total = 0;
    function tick() {
      count = 0;
      frameTexels = 0;
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    gl.texImage2D = function (...args: unknown[]) {
      observePixels(args);
      total++;
      burst = Math.max(++count, burst);
      element.dataset.uploads = String(total);
      element.dataset.burst = String(burst);
      return Reflect.apply(upload, gl, args);
    };
  });
  await page.getByRole('button', { name: 'London', exact: true }).click();
  await expect(main).toHaveAttribute('data-map', 'ready');
  await expect(terrain).toHaveAttribute('data-uploads', '3');
  await expect(terrain).toHaveAttribute('data-burst', '1');
  const largest = Number(await terrain.getAttribute('data-largest-upload'));
  expect(largest).toBeGreaterThan(0);
  expect(largest).toBeLessThanOrEqual(512 * 1024);
  expect(Number(await terrain.getAttribute('data-transferred'))).toBe(
    3 * 2048 ** 2
  );
});

async function printPointer(page: Page, engine: string) {
  if (engine === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    return {
      down: (x: number, y: number) =>
        cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x, y }],
        }),
      move: (x: number, y: number) =>
        cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y }],
        }),
      up: () =>
        cdp.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [],
        }),
    };
  }
  return {
    async down(x: number, y: number) {
      await page.mouse.move(x, y);
      await page.mouse.down();
    },
    move: (x: number, y: number) => page.mouse.move(x, y),
    up: () => page.mouse.up(),
  };
}

test('처음 밀 때 맨 위 인화지만 움직이고 뒷장은 제자리에 남는다', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.locator('[data-print]').first().click();
  const rail = page.locator('[data-photo-rail]');
  await expect(page.locator('[data-moving-paper]')).toHaveCount(0);
  const pointer = await printPointer(page, browserName);
  const left = (element: typeof rail) =>
    element.evaluate(node => node.getBoundingClientRect().left);
  // Measure the print rather than its layout container.
  const center = (element: typeof rail) =>
    element.locator('img').evaluate(node => {
      const rect = node.getBoundingClientRect();
      return rect.left + rect.width / 2;
    });
  for (const [index, direction] of [
    [0, 1],
    [1, -1],
  ]) {
    const stack = rail.locator('[data-stack]').nth(index);
    const front = rail.locator('[data-sheet]').nth(index);
    const under = rail.locator('[data-sheet]').nth(index + 1);
    await page
      .locator('dialog nav button[aria-pressed]')
      .nth(index)
      .press('Enter');
    await expect(front).toHaveAttribute('aria-hidden', 'false');
    const backLeft = await left(stack);
    const start = await center(front);
    const underLeft = await left(under);
    await pointer.down(195, 340);
    for (const distance of [18, 36, 65, 18]) {
      await pointer.move(195 - direction * distance, 340);
      // Chromium can dispatch a coalesced touch move on the next animation frame.
      await expect
        .poll(async () =>
          Math.abs(direction * (start - (await center(front))) - distance)
        )
        .toBeLessThan(1);
      expect(Math.abs((await left(stack)) - backLeft)).toBeLessThan(0.5);
      expect(Math.abs((await left(under)) - underLeft)).toBeLessThan(0.5);
      await expect(under).toBeVisible();
      await expect(under).toHaveCSS('opacity', '1');
    }
    // Finish the stacking check at the origin. The deck tests replay the
    // 18px release with controlled event timestamps at several input rates.
    await pointer.move(195, 340);
    await expect
      .poll(async () => Math.abs((await center(front)) - start))
      .toBeLessThan(1);
    await pointer.up();
    await expect(rail).not.toHaveAttribute('data-turning', '');
    await expect(front).toHaveAttribute('aria-hidden', 'false');
  }
});

test('세로로 밀어도 인화지는 필름 위에 있고 화면의 스크롤 영역은 늘지 않는다', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.locator('[data-print]').first().click();
  const album = page.getByRole('dialog');
  await expect(album.locator('[data-moving-paper]')).toHaveCount(0);
  const pointer = await printPointer(page, browserName);
  const height = await album.evaluate(el => el.scrollHeight);
  await pointer.down(195, 300);
  await pointer.move(195, 545);
  await expect
    .poll(() =>
      album.evaluate(el => {
        const strip = el.querySelector('nav')!.getBoundingClientRect();
        return (
          document.elementFromPoint(195, strip.top + strip.height / 2) ===
          el.querySelector('[data-sheet] img')
        );
      })
    )
    .toBe(true);
  expect(await album.evaluate(el => el.scrollHeight)).toBe(height);
  await pointer.up();
  await expect(album.locator('[data-turning]')).toHaveCount(0);
  await expect(album.getByRole('heading')).toHaveText('Downhill');
});

test('제목을 다시 잡아 당겨도 한 장 전체가 원점으로 돌아온다', async ({
  page,
  browserName,
}) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.locator('[data-print]').first().click();
  const album = page.getByRole('dialog');
  await expect(album.locator('[data-moving-paper]')).toHaveCount(0);
  const pointer = await printPointer(page, browserName);
  const caption = album.locator('[data-caption]').first();
  const box = (await caption.boundingBox())!;
  await pointer.down(195, 350);
  await pointer.move(195, 250);
  await page.evaluate(() => new Promise(done => setTimeout(done, 110)));
  // Keep browser round-trip latency from moving the caption past the contact.
  await page.clock.pauseAt(now + 60_000);
  await pointer.up();
  await page.clock.runFor(32);
  const y = (await caption.boundingBox())!.y + box.height / 2;
  await pointer.down(170, y);
  await page.clock.resume();
  const grabbed = (await caption.boundingBox())!;
  await page.evaluate(() => new Promise(done => setTimeout(done, 200)));
  expect(Math.abs((await caption.boundingBox())!.y - grabbed.y)).toBeLessThan(
    1
  );
  await pointer.move(170, y + 36);
  await pointer.move(170, y + 100);
  await pointer.up();
  await expect(album.locator('[data-turning]')).toHaveCount(0);
  await expect(album.getByRole('heading')).toHaveText('Sagrada Família');
});

test('넘기는 도중 필름을 다시 선택하고 모션을 줄여도 목적지가 유지된다', async ({
  page,
  browserName,
}) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.locator('[data-print]').first().click();
  const album = page.getByRole('dialog');
  await expect(album.locator('[data-moving-paper]')).toHaveCount(0);
  const pointer = await printPointer(page, browserName);
  await pointer.down(195, 340);
  await pointer.move(195, 240);
  await page.evaluate(() => new Promise(done => setTimeout(done, 110)));
  await page.clock.pauseAt(now + 60_000);
  await pointer.up();
  await page.clock.runFor(32);
  const selected = await album.evaluate(el => {
    const second = el.querySelectorAll('nav [aria-pressed]')[1];
    const selected = second.getAttribute('aria-pressed');
    second.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    return selected;
  });
  await page.clock.runFor(16);
  const position = await album.evaluate(el => {
    const first = el.querySelector('[data-sheet]')!;
    const m = new DOMMatrix(getComputedStyle(first).transform);
    return { x: m.e, y: m.f };
  });
  expect(selected).toBe('true');
  expect(Math.abs(position.x)).toBeLessThan(1);
  expect(position.y).toBeLessThanOrEqual(-99);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.resume();
  await expect(album.locator('[data-turning]')).toHaveCount(0);
  await expect(album.getByRole('heading')).toHaveText('Downhill');
});

test('빠르게 연속으로 두 번 밀면 정착을 기다리지 않고 두 장을 넘긴다', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.locator('[data-print]').first().click();
  await expect(page.locator('[data-moving-paper]')).toHaveCount(0);
  const pointer = await printPointer(page, browserName);
  const viewer = page.getByRole('dialog');
  for (const [direction, title] of [
    [1, 'One Light'],
    [-1, 'Window Seat'],
  ] as const) {
    for (let i = 0; i < 2; i++) {
      await pointer.down(195, 340);
      await pointer.move(195 - direction * 102, 340);
      await pointer.up();
    }
    await expect
      .poll(() =>
        viewer.evaluate(el => el.getAnimations({ subtree: true }).length)
      )
      .toBe(0);
    await expect(viewer.locator('[data-turning]')).toHaveCount(0);
    await expect(viewer.getByRole('heading')).toHaveText(title);
  }
});

test('짧게 여러 번 밀어도 한 번에 한 장씩 다음 사진으로 이동한다', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.locator('[data-print]').first().click();
  const viewer = page.getByRole('dialog');
  await expect(page.locator('[data-moving-paper]')).toHaveCount(0);
  const pointer = await printPointer(page, browserName);
  for (const [direction, title] of [
    [1, 'Window Seat'],
    [-1, 'A la taula'],
  ] as const) {
    for (let i = 0; i < 4; i++) {
      await pointer.down(195, 340);
      // Pausing before the next stroke must not merge two distinct swipes.
      await page.evaluate(() => new Promise(done => setTimeout(done, 140)));
      for (const dx of [17, 39, 68]) {
        await pointer.move(195 - direction * dx, 340 - dx / 8);
      }
      // Include a brief pause so distance alone must also carry a deliberate stroke.
      await page.evaluate(() => new Promise(done => setTimeout(done, 95)));
      await pointer.up();
    }
    await expect(viewer.locator('[data-turning]')).toHaveCount(0);
    await expect(viewer.getByRole('heading')).toHaveText(title);
  }
});

test('인화지 양쪽이 함께 손을 따라가고 화면 가장자리까지 이어진다', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.locator('[data-print]').first().click();
  await expect(page.locator('[data-moving-paper]')).toHaveCount(0);
  const pointer = await printPointer(page, browserName);
  const rail = page.locator('[data-photo-rail]');
  const print = rail.locator('[data-sheet]').first().locator('img');
  const start = (await print.boundingBox())!;
  await pointer.down(290, 340);
  await pointer.move(188, 340);
  await expect
    .poll(async () => (await print.boundingBox())!.x)
    .toBeLessThan(start.x - 1);
  const result = await print.evaluate(node => {
    const box = node.getBoundingClientRect();
    const matrix = new DOMMatrix(
      getComputedStyle(node.parentElement!).transform
    );
    return {
      width: box.width,
      center: box.x + box.width / 2,
      scale: Math.hypot(matrix.a, matrix.b),
      atEdge: document.elementFromPoint(1, 340) === node,
    };
  });
  await pointer.up();
  expect(Math.abs(result.width - start.width)).toBeLessThan(8);
  expect(result.scale).toBeCloseTo(1, 3);
  expect(
    Math.abs(result.center - (start.x + start.width / 2 - 102))
  ).toBeLessThan(3);
  expect(result.atEdge).toBe(true);
});

test('어느 쪽으로 밀어도 민 방향으로 움직이고 다음 한 장이 보인다', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.locator('[data-print]').first().click();
  const viewer = page.getByRole('dialog');
  await expect(viewer.locator('[data-moving-paper]')).toHaveCount(0);
  const pointer = await printPointer(page, browserName);
  const film = viewer.locator('nav [aria-pressed]');
  for (const [index, [dx, dy]] of [
    [103, 0],
    [0, -102],
    [0, 103],
    [-84, 84],
    [80, -90],
    [-100, 0],
  ].entries()) {
    const front = viewer.locator('[data-sheet]').nth(index);
    await pointer.down(195, 340);
    await pointer.move(195 + dx, 340 + dy);
    await expect
      .poll(() =>
        front.evaluate(
          (sheet, [x, y]) => {
            const m = new DOMMatrix(getComputedStyle(sheet).transform);
            return Math.hypot(m.e - x, m.f - y);
          },
          [dx, dy]
        )
      )
      .toBeLessThan(2);
    await pointer.up();
    await expect(viewer.locator('[data-turning]')).toHaveCount(0);
    await expect(film.nth(index + 1)).toHaveAttribute('aria-pressed', 'true');
  }
  await viewer.getByRole('button', { name: '이전 사진', exact: true }).click();
  await expect(film.nth(5)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(film.nth(4)).toHaveAttribute('aria-pressed', 'true');
});

test('교대로 빠르게 밀어도 매번 다음 장으로 넘어가고 마지막 사진을 밀면 첫 장으로 돌아온다', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.locator('[data-print]').first().click();
  const viewer = page.getByRole('dialog');
  await expect(viewer.locator('[data-moving-paper]')).toHaveCount(0);
  const pointer = await printPointer(page, browserName);
  const film = viewer.locator('nav [aria-pressed]');
  for (const dx of [-90, 90, -90, 90]) {
    await pointer.down(195, 340);
    await pointer.move(195 + dx, 340);
    await pointer.up();
  }
  await expect(viewer.locator('[data-turning]')).toHaveCount(0);
  await expect(film.nth(4)).toHaveAttribute('aria-pressed', 'true');
  await film.nth(4).press('End');
  await expect(film.last()).toHaveAttribute('aria-pressed', 'true');
  await pointer.down(195, 340);
  await pointer.move(295, 340);
  await pointer.move(85, 340);
  await pointer.up();
  await expect(viewer.locator('[data-turning]')).toHaveCount(0);
  await expect(film.first()).toHaveAttribute('aria-pressed', 'true');
});

test('인화지 모서리가 여백이 충분한 화면에서 잘리지 않는다', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.locator('[data-print]').first().click();
  await expect(page.locator('[data-moving-paper]')).toHaveCount(0);
  const pointer = await printPointer(page, browserName);
  const rail = page.locator('[data-photo-rail]');
  const print = rail.locator('[data-sheet]').first().locator('img');
  const start = (await print.boundingBox())!;
  await pointer.down(790, 340);
  await pointer.move(688, 340);
  await expect
    .poll(async () => (await print.boundingBox())!.x)
    .toBeLessThan(start.x - 1);
  const margins = await rail.evaluate(el => {
    const r = el.getBoundingClientRect();
    return [...el.querySelectorAll('[data-sheet] img, [data-caption]')]
      .filter(node => getComputedStyle(node).visibility === 'visible')
      .flatMap(node => {
        const box = node.getBoundingClientRect();
        return [
          box.left - r.left,
          r.right - box.right,
          box.top - r.top,
          r.bottom - box.bottom,
        ];
      });
  });
  await pointer.up();
  expect(Math.min(...margins)).toBeGreaterThan(0);
});

test('가로로 넘기는 인화지를 다시 짚으면 손 아래에 멈춘다', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  await page.locator('[data-print]').first().click();
  const rail = page.locator('[data-photo-rail]');
  await expect(page.locator('[data-moving-paper]')).toHaveCount(0);
  const pointer = await printPointer(page, browserName);
  const point = await rail.evaluate(el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 3, y: r.top + r.height / 2 };
  });
  // Start a film turn on the same frame as the probe, before delivering a real finger contact.
  await page.evaluate(() => {
    document
      .querySelectorAll('dialog nav [aria-pressed]')[1]
      .dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  });
  await pointer.down(point.x, point.y);
  const drift = await rail.evaluate(async el => {
    const paper = el.querySelector('[data-sheet] img')!;
    await new Promise(requestAnimationFrame);
    const left = paper.getBoundingClientRect().left;
    await new Promise(done => setTimeout(done, 135));
    return Math.abs(paper.getBoundingClientRect().left - left);
  });
  await pointer.up();
  expect(drift).toBeLessThan(1);
});

test('좁은 앨범의 설명이 바뀌어도 사진이 고정되고 Escape는 즉시 닫는다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  const opener = page.locator('[data-print]').first();
  await opener.click();
  await expect(page.locator('[data-moving-paper]')).toHaveCount(0);
  const rail = page.locator('[data-photo-rail]');
  const top = () => rail.evaluate(el => el.getBoundingClientRect().top);
  const before = await top();
  await page.keyboard.press('ArrowRight');
  expect.soft(Math.abs((await top()) - before)).toBeLessThan(1);
  await page.keyboard.press('Escape');
  expect(await rail.count()).toBe(0);
  await expect(opener).toBeFocused();
});

test('확대 중 인화지를 짚어도 같은 크롭과 테두리에서 이어진다', async ({
  page,
}) => {
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  const before = await page.evaluate(async () => {
    document
      .querySelectorAll('[data-print]')[1]
      .dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await new Promise(requestAnimationFrame);
    const album = document.querySelector('dialog')!;
    for (const animation of album.getAnimations({ subtree: true })) {
      animation.pause();
      animation.currentTime =
        Number(animation.effect!.getTiming().duration) * 0.45;
    }
    const paper = album
      .querySelector('[data-moving-paper]')!
      .getBoundingClientRect();
    const rail = album
      .querySelector('[data-photo-rail]')!
      .getBoundingClientRect();
    return {
      height: paper.height,
      x: rail.x + rail.width / 2,
      y: rail.y + rail.height / 2,
    };
  });
  await page.mouse.move(before.x, before.y);
  await page.mouse.down();
  const paper = page.locator('[data-moving-paper]');
  expect(await paper.count()).toBe(1);
  await page.mouse.move(before.x - 30, before.y, { steps: 3 });
  expect(await paper.count()).toBe(1);
  expect((await paper.boundingBox())!.height).toBeLessThan(before.height * 1.1);
  await page.mouse.up();
  await page.keyboard.press('Escape');
});

test('마지막 도착 글자가 정착하면 사진을 기다리지 않고 안내판을 조작한다', async ({
  page,
}) => {
  await page.goto(url + '?studio=1');
  await expect(page.getByRole('main')).toHaveAttribute('data-map', 'ready');
  const slider = page.getByRole('slider', { name: '재생 위치' });
  await slider.fill('9.06');
  const board = page.locator('[data-station]');
  await board.click();
  await expect(board).toHaveAttribute('data-station', 'Airport');
  await slider.fill('11.4');
  await expect(board).toHaveAttribute('data-station', 'Airport');
  await slider.fill('8.7');
  await expect(board).toHaveCount(0);
});

test('모바일 인화지 확대 중에도 현재 위치에서 다음 장을 넘긴다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole('button', { name: '비행 건너뛰기' }).click();
  const result = await page.evaluate(async () => {
    const click = (selector: string) =>
      document
        .querySelector(selector)!
        .dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
    click('[data-print]');
    await new Promise(requestAnimationFrame);
    const dialog = document.querySelector('dialog')!;
    for (const a of dialog.getAnimations({ subtree: true })) {
      a.pause();
      a.currentTime = 117;
    }
    const paper = dialog.querySelector('[data-moving-paper]')!;
    const before = paper.getBoundingClientRect();
    click('[aria-label="다음 사진"]');
    const after = paper.getBoundingClientRect();
    return {
      width: after.width,
      delta: Math.max(
        Math.abs(before.left - after.left),
        Math.abs(before.width - after.width)
      ),
    };
  });
  expect(result.width).toBeGreaterThan(100);
  expect(result.delta).toBeLessThan(1);
});
