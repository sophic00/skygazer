import type { APIRoute } from 'astro';
import { buildAtomXml } from '../lib/atom';
import { getPostPath, getPublishedPosts } from '../lib/posts';
import { SITE } from '../site.config';

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts({ includeDrafts: false });
  const xml = buildAtomXml(
    posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      url: new URL(getPostPath(post), SITE.url).href,
      date: post.data.date,
      updated: post.data.updated,
      markdownBody: post.body ?? '',
    })),
  );

  return new Response(xml, {
    headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' },
  });
};
