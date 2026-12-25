import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const posts = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './src/content/posts',
    // Keep clean folder-bundle slugs (`learning-go-optimizations/index.md` -> `learning-go-optimizations`).
    generateId: ({ entry }) => entry.replace(/\/index\.md$/, '').replace(/\.md$/, ''),
  }),
  schema: z.object({
    title: z.string().min(1),
    description: z.string().min(1),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    draft: z.boolean().default(false),
  }),
});

const daily = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './src/content/daily',
    generateId: ({ entry }) => entry.replace(/\/index\.md$/, '').replace(/\.md$/, ''),
  }),
  schema: z.object({
    title: z.string().min(1),
    date: z.coerce.date().optional(),
    description: z.string().min(1).optional(),
    reading: z
      .object({
        title: z.string().min(1),
        url: z.url().refine((u) => /^https?:\/\//.test(u), {
          message: 'reading.url must use http:// or https://',
        }),
      })
      .optional(),
    draft: z.boolean().default(false),
  }),
});

export const collections = { posts, daily };
