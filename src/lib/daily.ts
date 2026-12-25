import { getImage } from 'astro:assets';
import { type CollectionEntry, getCollection } from 'astro:content';
import path from 'node:path';
import type { ImageMetadata } from 'astro';
import { type Season, SITE } from '../site.config';
import { parseDailyDate, seasonForDate } from './daily-utils';

type DailyEntry = CollectionEntry<'daily'>;

export interface DailyNote {
  readonly id: string;
  readonly entry: DailyEntry;
  readonly date: Date;
  readonly path: string;
  readonly season: Season;
}

// Every format Astro accepts, in any case, because cameras write names like IMG_0001.JPG.
const IMAGES = import.meta.glob<ImageMetadata>(
  '/src/content/daily/**/*.{apng,avif,gif,jpeg,jpg,png,svg,tiff,webp}',
  { import: 'default', caseSensitive: false },
);

/** Returns published daily notes sorted newest-first. Includes drafts only in `astro dev`. */
export async function getPublishedDailyNotes(options?: {
  includeDrafts?: boolean;
}): Promise<DailyNote[]> {
  const includeDrafts = options?.includeDrafts ?? import.meta.env.DEV;
  const entries = await getCollection('daily', ({ data }) => includeDrafts || !data.draft);
  return entries
    .map((entry) => {
      const date = parseDailyDate(entry.id, entry.data.date);
      return {
        id: entry.id,
        entry,
        date,
        path: `/daily/${entry.id}/`,
        season: seasonForDate(date),
      };
    })
    .sort((a, b) => b.date.getTime() - a.date.getTime() || b.id.localeCompare(a.id));
}

/**
 * Where a daily note's own images are on the site, by the path its Markdown uses (`./photo.png`).
 * Astro does this for pages, but the feed is rendered straight from the Markdown.
 */
export async function getDailyImages(entry: DailyEntry): Promise<Map<string, string>> {
  const folder = path.posix.dirname(entry.filePath ?? '');
  const images = new Map<string, string>();
  for (const src of entry.rendered?.metadata?.imagePaths ?? []) {
    const load = IMAGES[`/${path.posix.join(folder, src)}`];
    if (!load) {
      throw new Error(
        `${entry.filePath}: move ${src} into src/content/daily for the feed to show it`,
      );
    }
    const image = await getImage({ src: await load() });
    images.set(src, new URL(image.src, SITE.url).href);
  }
  return images;
}
