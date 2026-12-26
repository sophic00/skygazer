import type { APIRoute } from 'astro';
import { getPublishedDailyNotes } from '../lib/daily';
import { getPostPath, getPublishedPosts, type PostEntry } from '../lib/posts';
import { buildSitemapXml, type SitemapEntry } from '../lib/sitemap';
import { SITE } from '../site.config';

const postLastmod = (post: PostEntry) => post.data.updated ?? post.data.date;

const newest = (dates: readonly Date[]) =>
  dates.length > 0 ? new Date(Math.max(...dates.map(Number))) : undefined;

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts({ includeDrafts: false });
  const dailyNotes = await getPublishedDailyNotes({ includeDrafts: false });
  const entries: SitemapEntry[] = [
    { url: new URL('/', SITE.url).href },
    { url: new URL('/about/', SITE.url).href },
    { url: new URL('/posts/', SITE.url).href, lastmod: newest(posts.map(postLastmod)) },
    ...posts.map((post) => ({
      url: new URL(getPostPath(post), SITE.url).href,
      lastmod: postLastmod(post),
    })),
    { url: new URL('/daily/', SITE.url).href, lastmod: dailyNotes[0]?.date },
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
