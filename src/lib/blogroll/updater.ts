import fs from 'node:fs';
import path from 'node:path';
import { BLOGROLL_CONFIG } from '../../site.config.ts';
import { parseFeedDocument } from './parser.ts';
import type { BlogrollData, BlogrollFeed, BlogrollPost } from './types.ts';
import { cleanFeedUrlToSite, hostnameTitle } from './url.ts';

// Identify honestly: spoofed browser agents are widely blocked, and the
// contact URL lets site owners reach out instead of banning the fetcher.
const REQUEST_HEADERS: Readonly<Record<string, string>> = {
  'User-Agent': 'skygazer-blogroll/2.0 (+https://sophic.dev/roll)',
  Accept:
    'application/rss+xml, application/atom+xml, application/feed+json, application/xml, text/xml, */*',
};

const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 3_000;
const FETCH_TIMEOUT_MS = 15_000;
const DEFAULT_CONCURRENCY = 8;

export interface FetchResult {
  readonly status: number;
  readonly headers: Readonly<Record<string, string | null>>;
  readonly body: string;
}

export type FeedFetcher = (
  url: string,
  headers: Readonly<Record<string, string>>,
) => Promise<FetchResult>;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Bounded retries on transient failures; intentionally ignores Retry-After so a single host cannot stall CI.
export async function fetchFeedWithRetry(
  url: string,
  headers: Readonly<Record<string, string>>,
  options: {
    maxRetries?: number;
    baseDelayMs?: number;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    sleepImpl?: (ms: number) => Promise<void>;
  } = {},
): Promise<FetchResult> {
  const maxRetries = options.maxRetries ?? MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? RETRY_BASE_DELAY_MS;
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl = options.sleepImpl ?? sleep;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: 'GET',
        headers: { ...headers },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await sleepImpl(baseDelayMs * 2 ** attempt);
      }
      continue;
    }

    if (RETRYABLE_STATUS_CODES.has(response.status) && attempt < maxRetries) {
      await sleepImpl(baseDelayMs * 2 ** attempt);
      continue;
    }

    if (response.status !== 304 && !response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
    }

    const responseHeaders = {
      'content-type': response.headers.get('content-type'),
      etag: response.headers.get('etag'),
      'last-modified': response.headers.get('last-modified'),
    };

    if (response.status === 304) {
      return { status: 304, headers: responseHeaders, body: '' };
    }

    try {
      return { status: response.status, headers: responseHeaders, body: await response.text() };
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await sleepImpl(baseDelayMs * 2 ** attempt);
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export interface ProcessFeedOutcome {
  readonly feed: BlogrollFeed;
  /** `null` when cached posts must be preserved (304 Not Modified or transient error). */
  readonly posts: BlogrollPost[] | null;
}

export async function processFeed(
  url: string,
  cachedFeed: BlogrollFeed | undefined,
  fetcher: FeedFetcher = fetchFeedWithRetry,
  log: (line: string) => void = console.log,
): Promise<ProcessFeedOutcome> {
  log(`Fetching: ${url}`);
  const headers: Record<string, string> = { ...REQUEST_HEADERS };
  if (cachedFeed?.etag) {
    headers['If-None-Match'] = cachedFeed.etag;
  }
  if (cachedFeed?.last_modified) {
    headers['If-Modified-Since'] = cachedFeed.last_modified;
  }

  try {
    const response = await fetcher(url, headers);
    if (response.status === 304) {
      log('  = not modified, using cache');
      const feed: BlogrollFeed = {
        title: cachedFeed?.title || hostnameTitle(url),
        feed_url: url,
        site_url: cachedFeed?.site_url || cleanFeedUrlToSite(url),
        status: 'ok',
        error: null,
        etag: response.headers.etag ?? cachedFeed?.etag ?? null,
        last_modified: response.headers['last-modified'] ?? cachedFeed?.last_modified ?? null,
      };
      return { feed, posts: null };
    }

    const parsed = parseFeedDocument(response.body, response.headers['content-type'], url);
    log(`  ✓ '${parsed.title}' — ${parsed.posts.length} entries`);
    return {
      feed: {
        title: parsed.title,
        feed_url: url,
        site_url: parsed.siteUrl,
        status: 'ok',
        error: null,
        etag: response.headers.etag ?? null,
        last_modified: response.headers['last-modified'] ?? null,
      },
      posts: parsed.posts,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log(`  ✗ ${url}: ${message}`);
    return {
      feed: {
        title: cachedFeed?.title || hostnameTitle(url),
        feed_url: url,
        site_url: cachedFeed?.site_url || cleanFeedUrlToSite(url),
        status: 'error',
        error: message,
        etag: cachedFeed?.etag ?? null,
        last_modified: cachedFeed?.last_modified ?? null,
      },
      posts: null,
    };
  }
}

function loadExistingBlogroll(jsonPath: string): BlogrollData | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as Partial<BlogrollData>;
    return {
      updated_at: typeof parsed.updated_at === 'string' ? parsed.updated_at : '',
      feeds: Array.isArray(parsed.feeds) ? parsed.feeds : [],
      posts: Array.isArray(parsed.posts) ? parsed.posts : [],
    };
  } catch {
    return null;
  }
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    fs.rmSync(tmpPath, { force: true });
    throw err;
  }
}

function formatUtcTimestamp(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function runWorker(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      const item = items[index];
      if (item !== undefined) {
        results[index] = await worker(item);
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

export interface RunBlogrollOptions {
  readonly feedsFile?: string;
  readonly dataFile?: string;
  readonly maxPostsPerFeed?: number;
  readonly concurrency?: number;
  readonly processFeedFn?: (
    url: string,
    cachedFeed: BlogrollFeed | undefined,
  ) => Promise<ProcessFeedOutcome>;
  readonly now?: () => Date;
  readonly log?: (line: string) => void;
}

export async function runBlogrollUpdate(options: RunBlogrollOptions = {}): Promise<number> {
  const feedsFile = options.feedsFile ?? BLOGROLL_CONFIG.feedsFile;
  const dataFile = options.dataFile ?? BLOGROLL_CONFIG.dataFile;
  const maxPostsPerFeed = options.maxPostsPerFeed ?? BLOGROLL_CONFIG.maxPostsPerFeed;
  const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
  const log = options.log ?? console.log;
  const now = options.now ?? (() => new Date());
  const processFn =
    options.processFeedFn ??
    ((url: string, cached: BlogrollFeed | undefined) =>
      processFeed(url, cached, fetchFeedWithRetry, log));

  if (!fs.existsSync(feedsFile)) {
    log(`Error: ${feedsFile} not found.`);
    return 1;
  }

  const feedUrls = fs
    .readFileSync(feedsFile, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  const existing = loadExistingBlogroll(dataFile);
  const cachedFeeds = new Map<string, BlogrollFeed>(
    (existing?.feeds ?? []).map((feed) => [feed.feed_url, feed]),
  );

  const cachedPostsByFeed = new Map<string, BlogrollPost[]>();
  for (const post of existing?.posts ?? []) {
    if (!post.feed_url) continue;
    const list = cachedPostsByFeed.get(post.feed_url) ?? [];
    list.push(post);
    cachedPostsByFeed.set(post.feed_url, list);
  }

  const outcomes = await mapWithConcurrency(feedUrls, concurrency, (url) => {
    const cached = cachedFeeds.get(url);
    // "Not modified" answers carry no posts, so only ask for changes when none of ours are missing.
    const isComplete = (cachedPostsByFeed.get(url)?.length ?? 0) >= maxPostsPerFeed;
    return processFn(
      url,
      cached && !isComplete ? { ...cached, etag: null, last_modified: null } : cached,
    );
  });

  const newFeeds = outcomes.map((o) => o.feed);
  const postsByFeed = new Map<string, BlogrollPost[] | null>(
    outcomes.map((o) => [o.feed.feed_url, o.posts]),
  );

  const mergedPosts: BlogrollPost[] = [];
  for (const url of feedUrls) {
    const fresh = postsByFeed.get(url);
    mergedPosts.push(...(fresh ?? cachedPostsByFeed.get(url) ?? []));
  }

  const postsByUrl = new Map<string, BlogrollPost>();
  for (const post of mergedPosts) {
    postsByUrl.set(post.url, post);
  }

  // The page shows only the newest `maxPosts`. All of them are saved, so older ones can move up again.
  let finalPosts = Array.from(postsByUrl.values()).sort((a, b) =>
    b.published.localeCompare(a.published),
  );

  if (maxPostsPerFeed > 0) {
    const counts = new Map<string, number>();
    const capped: BlogrollPost[] = [];
    for (const post of finalPosts) {
      const key = post.feed_url || post.feed_title;
      const count = counts.get(key) ?? 0;
      if (count < maxPostsPerFeed) {
        capped.push(post);
        counts.set(key, count + 1);
      }
    }
    finalPosts = capped;
  }

  const failedFeeds = newFeeds.filter((f) => f.status === 'error');
  if (failedFeeds.length > 0) {
    log(`\n${failedFeeds.length} of ${newFeeds.length} feeds failed:`);
    for (const feed of failedFeeds) {
      log(`  ✗ ${feed.feed_url}: ${feed.error ?? 'unknown error'}`);
    }
  }

  // A total outage must fail CI instead of silently keeping stale data with a green exit.
  if (newFeeds.length > 0 && failedFeeds.length === newFeeds.length) {
    log('\nAll feeds failed — keeping the last good blogroll data.');
    return 1;
  }

  const unchanged =
    existing !== null &&
    JSON.stringify(existing.feeds) === JSON.stringify(newFeeds) &&
    JSON.stringify(existing.posts) === JSON.stringify(finalPosts);

  if (unchanged) {
    log(`\nNo changes — ${finalPosts.length} posts from ${newFeeds.length} feeds are up to date.`);
    return 0;
  }

  const output: BlogrollData = {
    updated_at: formatUtcTimestamp(now()),
    feeds: newFeeds,
    posts: finalPosts,
  };

  writeJsonAtomic(dataFile, output);
  log(
    `\nUpdated blogroll JSON file with ${finalPosts.length} posts from ${newFeeds.length} feeds.`,
  );
  return 0;
}
