import Link from 'next/link';
import { type Route } from 'next';
import { z } from 'zod';

import { ExternalLink } from '@/components/ui/external-link';
import { createMDXComponent } from '@/mdx/common/create-mdx-component';

const LinkSchema = z.object({
  href: z.string().min(1).optional(),
  children: z.custom<React.ReactNode>(),
});

function CustomLink({
  href,
  children,
  ...props
}: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  if (!href) {
    throw new Error('href is required for CustomLink');
  }

  if (href.startsWith('/')) {
    return (
      <Link href={href as Route<''>} {...props}>
        {children}
      </Link>
    );
  }

  return (
    <ExternalLink
      affects="mdx"
      prefixEl={<span className="browser-icon" />}
      href={href}
      {...props}
    >
      {children}
    </ExternalLink>
  );
}

export const MDXCustomLink = createMDXComponent(CustomLink, LinkSchema);
