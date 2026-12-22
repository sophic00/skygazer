import { type CollectionEntry, getCollection } from 'astro:content';

export type PostEntry = CollectionEntry<'posts'>;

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
