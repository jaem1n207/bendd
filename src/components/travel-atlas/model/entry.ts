export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

// 이 함수는 번들 다운로드 전에도 실행되므로 바깥 스코프를 참조하지 않는다.
function resolveEntry(
  query: string,
  development: boolean,
  load: 'document' | 'route'
) {
  const studio =
    new URLSearchParams(location.search).get('studio') === '1' &&
    (development ||
      ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname));
  const navigation =
    load === 'document'
      ? performance.getEntriesByType('navigation')[0]
      : undefined;
  const reload =
    navigation && 'type' in navigation && navigation.type === 'reload';
  return {
    studio,
    arrived: matchMedia(query).matches || (!studio && !!reload),
  };
}

const development = process.env.NODE_ENV === 'development';
export function readAtlasEntry(root: HTMLElement) {
  // Navigation Timing describes the original document even after a client-side transition.
  const load = root.hasAttribute('data-entry') ? 'document' : 'route';
  return resolveEntry(REDUCED_MOTION, development, load);
}

export const ATLAS_ENTRY_SCRIPT =
  'document.currentScript.parentElement.dataset.entry=(' +
  resolveEntry.toString() +
  ')(' +
  [REDUCED_MOTION, development, 'document']
    .map(value => JSON.stringify(value))
    .join(',') +
  ').arrived?"arrived":"wake"';
