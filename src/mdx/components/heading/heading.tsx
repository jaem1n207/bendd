import Link from 'next/link';
import { createElement } from 'react';
import { z } from 'zod';

import { createMDXComponent } from '@/mdx/common/create-mdx-component';
import type { HeadingLevel } from '@/mdx/common/table-of-contents/toc';

const HeadingSchema = z.object({
  level: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
  ]),
  id: z.string().optional(),
  children: z.custom<React.ReactNode>(),
});

function Heading({
  level,
  children,
  ...props
}: React.DetailedHTMLProps<
  React.HTMLAttributes<HTMLHeadingElement>,
  HTMLHeadingElement
> & {
  level: HeadingLevel;
}) {
  const tag = `h${level}`;
  return createElement(
    tag,
    { tabIndex: -1, ...props },
    <Link
      className="header-anchor"
      href={`#${props.id}`}
      aria-label={
        typeof children === 'string' ? `Permalink to "${children}"` : undefined
      }
    >
      {children}
    </Link>
  );
}

export const MDXHeading = createMDXComponent(Heading, HeadingSchema);
