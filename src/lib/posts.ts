import { getImage } from 'astro:assets';
import { type CollectionEntry, getCollection } from 'astro:content';
import path from 'node:path';
import type { ImageMetadata } from 'astro';
import { SITE } from '../site.config';

export type PostEntry = CollectionEntry<'posts'>;

// Every format Astro accepts, in any case, because cameras write names like IMG_0001.JPG.
const IMAGES = import.meta.glob<ImageMetadata>(
  '/src/content/posts/**/*.{apng,avif,gif,jpeg,jpg,png,svg,tiff,webp}',
  { import: 'default', caseSensitive: false },
);

/** Returns published posts sorted newest-first. Includes drafts only in `astro dev`. */
export async function getPublishedPosts(options?: {
  includeDrafts?: boolean;
}): Promise<PostEntry[]> {
  const includeDrafts = options?.includeDrafts ?? import.meta.env.DEV;
  const posts = await getCollection('posts', ({ data }) => includeDrafts || !data.draft);
  return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export function getPostPath(post: Pick<PostEntry, 'id'>): string {
  return `/posts/${post.id}/`;
}

/**
 * Where a post's own images are on the site, by the path its Markdown uses (`./photo.png`).
 * Astro does this for pages, but the feed is rendered straight from the Markdown.
 */
export async function getPostImages(post: PostEntry): Promise<Map<string, string>> {
  const folder = path.posix.dirname(post.filePath ?? '');
  const images = new Map<string, string>();
  for (const src of post.rendered?.metadata?.imagePaths ?? []) {
    if (URL.canParse(src)) continue;
    const load = IMAGES[`/${path.posix.join(folder, src)}`];
    if (!load) {
      throw new Error(
        `${post.filePath}: move ${src} into src/content/posts for the feed to show it`,
      );
    }
    const image = await getImage({ src: await load() });
    images.set(src, new URL(image.src, SITE.url).href);
  }
  return images;
}
