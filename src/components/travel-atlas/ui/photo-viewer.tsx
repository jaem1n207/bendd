'use client';

import Image from 'next/image';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Photo } from '@/components/travel-atlas/model/cities';
import styles from '@/components/travel-atlas/ui/atlas.module.css';

interface Props {
  photos: Photo[];
  start: number;
  opener: HTMLButtonElement;
  city: string;
  onClose: () => void;
}
export function PhotoViewer({ photos, start, city, onClose, opener }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(start);
  const photo = photos[index];
  const move = (step: number) =>
    setIndex(i => (i + step + photos.length) % photos.length);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      el.close();
      if (opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [opener]);
  return (
    <dialog
      className={styles.viewer}
      ref={dialog}
      aria-label={city + ' 사진첩'}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={e => {
        if (e.target === dialog.current) {
          onClose();
        }
      }}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          move(-1);
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          move(1);
        }
      }}
    >
      <div className={styles.viewerBody}>
        <header>
          <span>
            {city}{' '}
            <small>
              {index + 1} / {photos.length}
            </small>
          </span>
          <button type="button" aria-label="사진 닫기" onClick={onClose}>
            <X />
          </button>
        </header>
        <div className={styles.viewerImage}>
          <Image
            src={photo.src}
            alt={photo.alt}
            fill
            unoptimized
            sizes="(max-width: 700px) 90vw, 760px"
          />
        </div>
        <div className={styles.viewerCaption}>
          <div>
            <h2>{photo.title}</h2>
            <p>
              {photo.demo ? '데모 사진 · ' : ''}
              {photo.source ? (
                <a href={photo.source} target="_blank" rel="noreferrer">
                  {photo.author}
                </a>
              ) : (
                photo.author
              )}
              {photo.license && (
                <>
                  {' '}
                  ·{' '}
                  {photo.licenseUrl ? (
                    <a href={photo.licenseUrl} target="_blank" rel="noreferrer">
                      {photo.license}
                    </a>
                  ) : (
                    photo.license
                  )}
                </>
              )}
            </p>
          </div>
          <div className={styles.stepButtons}>
            <button aria-label="이전 사진" onClick={() => move(-1)}>
              <ChevronLeft />
            </button>
            <button aria-label="다음 사진" onClick={() => move(1)}>
              <ChevronRight />
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
