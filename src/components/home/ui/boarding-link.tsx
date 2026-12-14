'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';

import {
  beginBoarding,
  cancelBoardingAudio,
  prepareBoardingAudio,
} from '@/components/boarding';
import { playBoardingTear } from '@/components/home/lib/boarding-audio';
import styles from '@/components/home/ui/atlas-boarding-pass.module.css';

const destination = '/travel-atlas';
const boardingDeadlineMs = 400;

function opensInPlace(event: MouseEvent) {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey
  );
}

export function BoardingLink({ children }: { children: ReactNode }) {
  const router = useRouter();
  const reset = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      reset.current?.();
      if (location.pathname !== destination) {
        cancelBoardingAudio();
      }
    },
    []
  );

  function board(event: ReactMouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || !opensInPlace(event.nativeEvent)) {
      return;
    }
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (!event.detail || reduced) {
      reset.current?.();
      if (!reduced) {
        prepareBoardingAudio();
      }
      return;
    }

    const ticket = event.currentTarget;
    if (ticket.dataset.boarding === 'accepted') {
      return;
    }
    if (reset.current) {
      event.preventDefault();
      return;
    }

    ticket.dataset.boarding = 'tearing';
    const stub = ticket.querySelector<HTMLElement>('[data-ticket-stub]');
    const tear = stub?.getAnimations?.()[0];
    if (!stub || !tear) {
      delete ticket.dataset.boarding;
      prepareBoardingAudio();
      return;
    }

    event.preventDefault();
    const lifecycle = new AbortController();
    const { signal } = lifecycle;
    const passage = beginBoarding(ticket, stub, event);
    const deadline = window.setTimeout(enterAtlas, boardingDeadlineMs);
    function restore() {
      window.clearTimeout(deadline);
      lifecycle.abort();
      delete ticket.dataset.boarding;
      reset.current = null;
    }
    function cancel() {
      passage?.cancel();
      cancelBoardingAudio();
      restore();
    }
    reset.current = () => {
      if (
        ticket.dataset.boarding === 'accepted' &&
        location.pathname === destination
      ) {
        restore();
      } else {
        cancel();
      }
    };
    window.addEventListener('pagehide', cancel, { signal });
    window.addEventListener('popstate', cancel, { signal });
    document.addEventListener(
      'click',
      next => {
        if (!opensInPlace(next) || !(next.target instanceof Element)) {
          return;
        }
        const other = next.target.closest<HTMLAnchorElement>('a[href]');
        if (
          other &&
          other !== ticket &&
          (!other.target || other.target === '_self') &&
          !other.hasAttribute('download')
        ) {
          cancel();
        }
      },
      { capture: true, signal }
    );

    playBoardingTear(signal);
    router.prefetch(destination);
    function enterAtlas() {
      if (signal.aborted || ticket.dataset.boarding !== 'tearing') {
        return;
      }
      window.clearTimeout(deadline);
      ticket.dataset.boarding = 'accepted';
      passage?.commit();
      router.push(destination);
    }
    // 모션 감소 전환으로 CSS가 재생을 취소해도 이미 선택한 여행을 연다.
    void tear.finished.then(enterAtlas, enterAtlas);
  }

  return (
    <Link
      href={destination}
      prefetch={false}
      onClick={board}
      className={styles.pass}
      aria-label="Travel Atlas 여행 사진첩, 바르셀로나행 탑승하기"
    >
      {children}
    </Link>
  );
}
