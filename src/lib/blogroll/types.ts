export type FeedStatus = 'ok' | 'error';

export interface BlogrollFeed {
  readonly title: string;
  readonly feed_url: string;
  readonly site_url: string;
  readonly status: FeedStatus;
  readonly error: string | null;
  readonly etag: string | null;
  readonly last_modified: string | null;
}

export interface BlogrollPost {
  readonly title: string;
  readonly url: string;
  readonly published: string;
  readonly feed_url: string;
  readonly feed_title: string;
  readonly site_url: string;
}

export interface BlogrollData {
  readonly updated_at: string;
  readonly feeds: readonly BlogrollFeed[];
  readonly posts: readonly BlogrollPost[];
}
