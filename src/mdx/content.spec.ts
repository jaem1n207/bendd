// @vitest-environment node
import { expect, test } from 'vitest';

import { readArticles, readCraftArticles } from '@/mdx/mdx';

for (const [name, read] of [
  ['article', readArticles],
  ['craft', readCraftArticles],
] as const) {
  test(`${name} routes have unique slugs and valid dates`, () => {
    const slugs = new Set<string>();
    for (const { slug, metadata } of read()) {
      expect(slugs.has(slug), slug).toBe(false);
      slugs.add(slug);

      const date = metadata.publishedAt;
      expect(date, slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(date).toISOString().slice(0, 10), slug).toBe(date);
    }
    expect(slugs.size).toBeGreaterThan(0);
  });
}
