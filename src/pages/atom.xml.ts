import type { APIRoute } from 'astro';
import { buildAtomXml } from '../lib/atom';
import { getPostImages, getPostPath, getPublishedPosts } from '../lib/posts';
import { SITE } from '../site.config';

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts({ includeDrafts: false });
  const entries = await Promise.all(
    posts.map(async (post) => ({
      title: post.data.title,
      description: post.data.description,
      url: new URL(getPostPath(post), SITE.url).href,
      date: post.data.date,
      updated: post.data.updated,
      markdownBody: post.body ?? '',
      images: await getPostImages(post),
    })),
  );

  return new Response(buildAtomXml(entries), {
    headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' },
  });
};
