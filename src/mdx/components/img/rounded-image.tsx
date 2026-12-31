import Image from 'next/image';
import type { ComponentProps } from 'react';
import { z } from 'zod';

import { cn } from '@/lib/utils';
import { createMDXComponent } from '@/mdx/common/create-mdx-component';

type RoundedImageProps = Omit<
  ComponentProps<'img'>,
  'src' | 'srcSet' | 'width' | 'height'
> & {
  src?: string;
};

const ImageSchema = z.object({
  src: z.string().min(1).optional(),
  alt: z.string().optional(),
  className: z.string().optional(),
});

function RoundedImage({
  className,
  alt = '',
  src,
  ...props
}: RoundedImageProps) {
  if (!src) {
    throw new Error('src is required for RoundedImage');
  }

  // SVG data URI인지 확인
  const isSvgDataUri = src.startsWith('data:image/svg+xml');

  if (isSvgDataUri) {
    // SVG data URI는 일반 img 태그로 처리
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        alt={alt}
        src={src}
        className={cn('mx-auto rounded-lg max-w-full h-auto', className)}
        {...props}
      />
    );
  }

  return (
    <Image
      alt={alt}
      src={src}
      width={1344}
      height={768}
      sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 672px"
      quality={80}
      className={cn('rounded-lg object-cover', className)}
      {...props}
    />
  );
}

export const MDXRoundedImage = createMDXComponent(RoundedImage, ImageSchema);
