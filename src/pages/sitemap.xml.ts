import type { APIRoute } from 'astro';
import { getPublishedDailyNotes } from '../lib/daily';
import { getPostPath, getPublishedPosts } from '../lib/posts';
import { buildSitemapXml, type SitemapEntry } from '../lib/sitemap';
import { SITE } from '../site.config';

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts({ includeDrafts: false });
  const dailyNotes = await getPublishedDailyNotes({ includeDrafts: false });
  const entries: SitemapEntry[] = [
    { url: new URL('/', SITE.url).href },
    { url: new URL('/about/', SITE.url).href },
    { url: new URL('/posts/', SITE.url).href },
    ...posts.map((post) => ({
      url: new URL(getPostPath(post), SITE.url).href,
      lastmod: post.data.updated ?? post.data.date,
    })),
    { url: new URL('/daily/', SITE.url).href },
    ...dailyNotes.map((note) => ({
      url: new URL(note.path, SITE.url).href,
      lastmod: note.date,
    })),
    { url: new URL('/privacy/', SITE.url).href },
    { url: new URL('/roll/', SITE.url).href },
  ];

  return new Response(buildSitemapXml(entries), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
