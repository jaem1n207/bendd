import type { ComponentProps } from 'react';
import { z } from 'zod';

import { cn } from '@/lib/utils';
import { createMDXComponent } from '@/mdx/common/create-mdx-component';

type VideoProps = Omit<ComponentProps<'video'>, 'src'> & {
  src?: string;
};

const VideoSchema = z.object({
  src: z.string().min(1).optional(),
  className: z.string().optional(),
});

function AutoplayVideo({ src, className, ...props }: VideoProps) {
  return (
    <div className="relative my-3 h-auto w-full overflow-hidden rounded-xl bg-gray-100 ring-1 ring-gray-200">
      <video
        autoPlay
        loop
        muted
        playsInline
        src={src}
        className={cn('w-full object-contain h-auto block my-0', className)}
        aria-label="Video player"
        {...props}
      />
    </div>
  );
}

function PreLoadVideo({ src, className, ...props }: VideoProps) {
  return (
    <div className="relative my-3 h-auto w-full overflow-hidden rounded-xl bg-gray-100 ring-1 ring-gray-200">
      <video
        controls
        preload="metadata"
        loop
        muted
        playsInline
        className={cn('my-0 block h-auto w-full object-contain', className)}
        aria-label="Video player"
        {...props}
      >
        <source src={src} type="video/mp4" />
        동영상을 지원하지 않는 브라우저에요.
      </video>
    </div>
  );
}

export const MDXAutoplayVideo = createMDXComponent(AutoplayVideo, VideoSchema);

export const MDXPreLoadVideo = createMDXComponent(PreLoadVideo, VideoSchema);
