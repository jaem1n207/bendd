'use client';

import { useSyncExternalStore, type ReactNode } from 'react';

const emptySubscribe = () => () => {};

function useDocumentRender() {
  return useSyncExternalStore(
    emptySubscribe,
    () => false,
    () => true
  );
}

export function ClientGate({ children }: { children: ReactNode }) {
  return useDocumentRender() ? null : children;
}

// 첫 HTML과 hydration에서만 같은 태그를 렌더링한다. 내부 이동에서는
// 브라우저가 문서를 파싱하지 않으므로 초기화 스크립트를 삽입하지 않는다.
export function DocumentScript({ code }: { code: string }) {
  return useDocumentRender() ? (
    <script dangerouslySetInnerHTML={{ __html: code }} />
  ) : null;
}
