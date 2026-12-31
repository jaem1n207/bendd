import { renderToReadableStream } from 'react-dom/server';
import { expect, test } from 'vitest';

import { CustomMDX } from '@/mdx/custom-mdx';

test('protects inline code, linked code and fenced blocks from translation', async () => {
  const content = await CustomMDX({
    source:
      '`Ctrl+Tab`으로 전환하고 [`tabs.update`](https://developer.chrome.com/docs/extensions/reference/api/tabs)를 호출해요.\n\n```ts\ntabs.update({ active: true });\n```',
  });
  const stream = await renderToReadableStream(content);
  const html = await new Response(stream).text();
  const document = new DOMParser().parseFromString(html, 'text/html');
  const codes = document.querySelectorAll('code');

  expect(codes).toHaveLength(3);
  for (const code of codes) {
    expect(code.getAttribute('translate')).toBe('no');
    expect(code.classList.contains('notranslate')).toBe(true);
  }
  expect(document.querySelector('a code')?.textContent).toBe('tabs.update');
  const pre = document.querySelector('pre');
  expect(pre?.getAttribute('translate')).toBe('no');
  expect(pre?.classList.contains('notranslate')).toBe(true);
});

test('keeps MDX expressions enabled with dangerous globals blocked', async () => {
  const content = await CustomMDX({ source: '' });
  const { options, components } = content.props.children.props;
  expect(options).toMatchObject({ blockJS: false, blockDangerousJS: true });

  for (const [name, component] of Object.entries(components)) {
    if (/^[A-Z]/.test(name)) {
      expect(component, name).toHaveProperty('validated', true);
    }
  }
});

test('renders headings, steps and videos with native attributes', async () => {
  const content = await CustomMDX({
    source:
      '## Setup\n\n<Steps>Start</Steps>\n\n<AutoplayVideo src="/clip.mp4" width={320} />\n\n<PreLoadVideo src="/film.mp4" />',
  });
  const stream = await renderToReadableStream(content);
  const html = await new Response(stream).text();
  const doc = new DOMParser().parseFromString(html, 'text/html');

  expect(doc.querySelector('h2#setup a')?.getAttribute('href')).toBe('#setup');
  expect(doc.querySelector('.bendd-steps')?.textContent).toBe('Start');
  expect(doc.querySelector('video[autoplay]')?.getAttribute('width')).toBe(
    '320'
  );
  expect(doc.querySelector('video[controls] source')?.getAttribute('src')).toBe(
    '/film.mp4'
  );
});
