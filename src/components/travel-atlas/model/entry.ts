export const ATLAS_SESSION_KEY = 'travel-atlas-wake';
export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

// 이 함수는 번들 다운로드 전에도 실행되므로 바깥 스코프를 참조하지 않는다.
function resolveEntry(key: string, query: string, development: boolean) {
  const studio =
    new URLSearchParams(location.search).get('studio') === '1' &&
    (development ||
      ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname));
  let seen = false;
  try {
    seen = sessionStorage.getItem(key) === '1';
  } catch {
    // 저장소가 차단된 탭은 첫 방문으로 처리한다.
  }
  return { studio, arrived: matchMedia(query).matches || (seen && !studio) };
}

const development = process.env.NODE_ENV === 'development';
export function readAtlasEntry() {
  return resolveEntry(ATLAS_SESSION_KEY, REDUCED_MOTION, development);
}

export const ATLAS_ENTRY_SCRIPT =
  'document.currentScript.parentElement.dataset.entry=(' +
  resolveEntry.toString() +
  ')(' +
  [ATLAS_SESSION_KEY, REDUCED_MOTION, development]
    .map(value => JSON.stringify(value))
    .join(',') +
  ').arrived?"arrived":"wake"';
