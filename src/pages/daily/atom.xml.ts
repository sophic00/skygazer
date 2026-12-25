import type { APIRoute } from 'astro';
import { buildAtomXml } from '../../lib/atom';
import { getDailyImages, getPublishedDailyNotes } from '../../lib/daily';
import { formatReadingFooterHtml } from '../../lib/daily-utils';
import { SITE } from '../../site.config';

export const GET: APIRoute = async () => {
  const notes = await getPublishedDailyNotes({ includeDrafts: false });
  const entries = await Promise.all(
    notes.map(async (note) => ({
      title: note.entry.data.title,
      description: note.entry.data.description,
      url: new URL(note.path, SITE.url).href,
      date: note.date,
      markdownBody: note.entry.body ?? '',
      images: await getDailyImages(note.entry),
      footerHtml: note.entry.data.reading
        ? formatReadingFooterHtml(note.entry.data.reading)
        : undefined,
    })),
  );

  return new Response(
    buildAtomXml(entries, {
      title: `${SITE.title} — Daily`,
      subtitle: 'Short daily notes on systems, projects, reading, and ideas.',
      feedPath: SITE.dailyFeed,
      alternatePath: '/daily/',
    }),
    {
      headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' },
    },
  );
};
