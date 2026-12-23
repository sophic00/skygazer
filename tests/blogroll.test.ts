import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  parseEntryDate,
  parseFeedDocument,
  resolveFeedTitle,
  resolveSiteUrlFromLinks,
} from '../src/lib/blogroll/parser.ts';
import type { BlogrollData, BlogrollFeed, BlogrollPost } from '../src/lib/blogroll/types.ts';
import {
  type FetchResult,
  fetchFeedWithRetry,
  processFeed,
  runBlogrollUpdate,
} from '../src/lib/blogroll/updater.ts';
import {
  cleanFeedUrlToSite,
  cleanTitle,
  cleanUrl,
  hostnameTitle,
} from '../src/lib/blogroll/url.ts';
import { BLOGROLL_CONFIG } from '../src/site.config.ts';

const noopLog = () => {};

describe('URL and title helpers', () => {
  it('cleans, resolves relative URLs, and rejects unsafe schemes', () => {
    assert.equal(cleanUrl(' https://a.dev/post '), 'https://a.dev/post');
    assert.equal(cleanUrl(null), '');
    assert.equal(cleanUrl(''), '');
    assert.equal(cleanUrl('/posts/hello', 'https://a.dev/feed.xml'), 'https://a.dev/posts/hello');
    assert.equal(
      cleanUrl('hello.html', 'https://a.dev/blog/feed.xml'),
      'https://a.dev/blog/hello.html',
    );
    assert.equal(cleanUrl('/posts/hello'), '');
    assert.equal(cleanUrl('javascript:alert(1)', 'https://a.dev/feed.xml'), '');
    assert.equal(cleanUrl('data:text/html,hi', 'https://a.dev/feed.xml'), '');
    assert.equal(cleanUrl('ftp://a.dev/file'), '');
  });

  it('strips feed path segments while respecting segment boundaries and query/hash', () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      ['https://example.com/feed.xml', 'https://example.com/'],
      ['https://example.com/blog/feed/', 'https://example.com/blog/'],
      ['https://example.com/atom.xml', 'https://example.com/'],
      ['https://example.com/index.xml', 'https://example.com/'],
      ['https://example.com/posts/rss', 'https://example.com/posts/'],
      ['https://example.com/blog/', 'https://example.com/blog/'],
      ['https://example.com/feed', 'https://example.com/'],
      ['https://example.com/feed.xml?utm=1#top', 'https://example.com/?utm=1#top'],
      ['https://example.com/newsfeed', 'https://example.com/newsfeed'],
      ['https://example.com/phantom', 'https://example.com/phantom'],
      ['https://example.com/blog/rss/feed', 'https://example.com/blog/'],
    ];
    for (const [input, expected] of cases) {
      assert.equal(cleanFeedUrlToSite(input), expected, input);
    }
  });

  it('derives hostname titles and normalizes post titles', () => {
    assert.equal(hostnameTitle('https://www.example.com/post'), 'example.com');
    assert.equal(hostnameTitle('https://example.com'), 'example.com');
    assert.equal(hostnameTitle('not a url'), 'not a url');
    assert.equal(cleanTitle('  Hello\n\t World  '), 'Hello World');
    assert.equal(cleanTitle('   '), 'Untitled');
    assert.equal(cleanTitle(undefined), 'Untitled');
  });
});

describe('Feed parser helpers', () => {
  it('resolves feed titles with hostname fallback', () => {
    assert.equal(resolveFeedTitle('Dot Blog', '', ''), 'Dot Blog');
    assert.equal(
      resolveFeedTitle('', 'https://example.com/feed.xml', 'https://www.example.com/x'),
      'example.com',
    );
    assert.equal(
      resolveFeedTitle('https://spam.dev', 'https://example.com/feed.xml', 'https://example.com'),
      'example.com',
    );
  });

  it('resolves site URLs while filtering rel, MIME type, and origin', () => {
    assert.equal(
      resolveSiteUrlFromLinks(
        [{ href: 'https://example.com/', rel: 'alternate', type: 'text/html' }],
        'https://example.com/feed.xml',
      ),
      'https://example.com/',
    );
    assert.equal(
      resolveSiteUrlFromLinks(
        [{ href: '/about', rel: 'alternate' }],
        'https://example.com/feed.xml',
      ),
      'https://example.com/about',
    );
    assert.equal(
      resolveSiteUrlFromLinks(
        [
          { href: 'https://example.com/feed.xml', rel: 'self' },
          { href: 'https://other.dev/', rel: 'alternate' },
        ],
        'https://example.com/feed.xml',
      ),
      'https://example.com',
    );
    assert.equal(
      resolveSiteUrlFromLinks(
        [{ href: 'https://example.com/rss.xml', rel: 'alternate', type: 'application/rss+xml' }],
        'https://example.com/feed.xml',
      ),
      'https://example.com',
    );
    assert.equal(
      resolveSiteUrlFromLinks(
        [{ href: 'https://martinkl.blogspot.com/', rel: 'alternate' }],
        'https://feeds.feedburner.com/martinkl',
      ),
      'https://martinkl.blogspot.com/',
    );
  });

  it('parses ISO 8601, RFC 822, and returns stable empty strings for unparseable dates', () => {
    assert.equal(parseEntryDate('2026-01-02T03:04:05Z'), '2026-01-02');
    assert.equal(parseEntryDate('2026-01-02T00:30:00+05:30'), '2026-01-02');
    assert.equal(parseEntryDate('Mon, 02 Jan 2006 03:04:05 GMT'), '2006-01-02');
    assert.equal(parseEntryDate(new Date(Date.UTC(2026, 4, 1))), '2026-05-01');
    assert.equal(parseEntryDate('not a date'), '');
    assert.equal(parseEntryDate(undefined), '');
  });

  it('parses Atom, RSS, and JSON feeds and rejects HTML challenges and error XML', () => {
    const atom = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <title>Dot Blog</title>
        <link href="https://example.com/" rel="alternate" type="text/html"/>
        <entry>
          <title>First Post</title>
          <link href="/posts/first"/>
          <published>2026-05-01T00:00:00Z</published>
        </entry>
      </feed>`;
    const parsedAtom = parseFeedDocument(
      atom,
      'application/atom+xml',
      'https://example.com/feed.xml',
    );
    assert.equal(parsedAtom.title, 'Dot Blog');
    assert.equal(parsedAtom.siteUrl, 'https://example.com/');
    assert.equal(parsedAtom.posts.length, 1);
    assert.equal(parsedAtom.posts[0]?.url, 'https://example.com/posts/first');
    assert.equal(parsedAtom.posts[0]?.published, '2026-05-01');

    const rss = `<?xml version="1.0"?>
      <rss version="2.0"><channel>
        <title>Systems Notes</title>
        <link>https://sys.dev/</link>
        <description>Notes</description>
        <item>
          <title>Lock-free queues</title>
          <link>https://sys.dev/queues</link>
          <pubDate>Tue, 14 Jul 2026 00:00:00 GMT</pubDate>
        </item>
      </channel></rss>`;
    const parsedRss = parseFeedDocument(rss, 'application/rss+xml', 'https://sys.dev/rss.xml');
    assert.equal(parsedRss.title, 'Systems Notes');
    assert.equal(parsedRss.posts[0]?.published, '2026-07-14');

    const jsonFeed = JSON.stringify({
      version: 'https://jsonfeed.org/version/1.1',
      title: 'JSON Blog',
      home_page_url: 'https://json.dev/',
      items: [
        {
          id: '1',
          title: 'Hello JSON',
          url: 'https://json.dev/hello',
          date_published: '2026-08-01T12:00:00Z',
        },
      ],
    });
    const parsedJson = parseFeedDocument(
      jsonFeed,
      'application/feed+json',
      'https://json.dev/feed.json',
    );
    assert.equal(parsedJson.title, 'JSON Blog');
    assert.equal(parsedJson.posts[0]?.url, 'https://json.dev/hello');

    assert.throws(
      () =>
        parseFeedDocument(
          '<html><body>Just a moment...</body></html>',
          'text/html; charset=utf-8',
          'https://example.com/feed.xml',
        ),
      /Expected feed, got text\/html/,
    );

    assert.throws(
      () =>
        parseFeedDocument(
          '<error>rate limited</error>',
          'application/xml',
          'https://example.com/feed.xml',
        ),
      /not a recognized/i,
    );
  });
});

describe('HTTP retry and processFeed', () => {
  it('retries transient 503 responses ignoring unbounded Retry-After and stops on 404', async () => {
    let attempts = 0;
    const delays: number[] = [];
    const res = await fetchFeedWithRetry(
      'https://example.com/feed.xml',
      {},
      {
        maxRetries: 2,
        baseDelayMs: 10,
        sleepImpl: async (ms) => {
          delays.push(ms);
        },
        fetchImpl: async () => {
          attempts += 1;
          if (attempts === 1) {
            return new Response('busy', {
              status: 503,
              headers: { 'Retry-After': '3600' },
            });
          }
          return new Response('<rss/>', { status: 200 });
        },
      },
    );
    assert.equal(res.status, 200);
    assert.equal(attempts, 2);
    assert.deepEqual(delays, [10]);

    let notFoundAttempts = 0;
    await assert.rejects(
      () =>
        fetchFeedWithRetry(
          'https://example.com/missing.xml',
          {},
          {
            maxRetries: 2,
            baseDelayMs: 10,
            sleepImpl: async () => {},
            fetchImpl: async () => {
              notFoundAttempts += 1;
              return new Response('nope', { status: 404, statusText: 'Not Found' });
            },
          },
        ),
      /HTTP 404/,
    );
    assert.equal(notFoundAttempts, 1);
  });

  it('preserves cached metadata on HTML challenge and clears error on 304', async () => {
    const cached: BlogrollFeed = {
      title: 'Example Blog',
      feed_url: 'https://example.com/feed.xml',
      site_url: 'https://example.com/',
      status: 'error',
      error: 'previous timeout',
      etag: '"good-etag"',
      last_modified: 'Mon, 01 Jan 2026 00:00:00 GMT',
    };

    const challengeOutcome = await processFeed(
      cached.feed_url,
      cached,
      async (): Promise<FetchResult> => ({
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          etag: '"bad-etag"',
          'last-modified': null,
        },
        body: '<html><body>Just a moment...</body></html>',
      }),
      noopLog,
    );
    assert.equal(challengeOutcome.posts, null);
    assert.equal(challengeOutcome.feed.status, 'error');
    assert.equal(challengeOutcome.feed.title, 'Example Blog');
    assert.equal(challengeOutcome.feed.etag, '"good-etag"');

    const notModifiedOutcome = await processFeed(
      cached.feed_url,
      cached,
      async (_url, headers): Promise<FetchResult> => {
        assert.equal(headers['If-None-Match'], '"good-etag"');
        assert.equal(headers['If-Modified-Since'], 'Mon, 01 Jan 2026 00:00:00 GMT');
        return {
          status: 304,
          headers: { 'content-type': null, etag: null, 'last-modified': null },
          body: '',
        };
      },
      noopLog,
    );
    assert.equal(notModifiedOutcome.posts, null);
    assert.equal(notModifiedOutcome.feed.status, 'ok');
    assert.equal(notModifiedOutcome.feed.error, null);
    assert.equal(notModifiedOutcome.feed.etag, '"good-etag"');
  });
});

describe('runBlogrollUpdate', () => {
  it('merges cached posts, drops removed feeds, caps per feed, and skips no-op writes', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skygazer-blogroll-'));
    try {
      const feedsFile = path.join(tmp, 'feeds.txt');
      const dataFile = path.join(tmp, 'blogroll.json');

      fs.writeFileSync(
        feedsFile,
        '# comment\nhttps://a.dev/feed.xml\nhttps://b.dev/feed.xml\n',
        'utf8',
      );
      fs.writeFileSync(
        dataFile,
        JSON.stringify({
          updated_at: '2026-05-01 00:00 UTC',
          feeds: [
            {
              title: 'A',
              feed_url: 'https://a.dev/feed.xml',
              site_url: 'https://a.dev/',
              status: 'ok',
              error: null,
              etag: '"a1"',
              last_modified: null,
            },
            {
              title: 'Removed',
              feed_url: 'https://old.dev/feed.xml',
              site_url: 'https://old.dev/',
              status: 'ok',
              error: null,
              etag: null,
              last_modified: null,
            },
          ],
          posts: [
            {
              title: 'Cached A',
              url: 'https://a.dev/1',
              published: '2026-04-01',
              feed_url: 'https://a.dev/feed.xml',
              feed_title: 'A',
              site_url: 'https://a.dev/',
            },
            {
              title: 'Old Post',
              url: 'https://old.dev/1',
              published: '2026-04-15',
              feed_url: 'https://old.dev/feed.xml',
              feed_title: 'Removed',
              site_url: 'https://old.dev/',
            },
          ],
        }),
        'utf8',
      );

      const fakeProcess = async (url: string, cached: BlogrollFeed | undefined) => {
        if (url === 'https://a.dev/feed.xml' && cached) {
          return { feed: { ...cached, status: 'ok' as const, error: null }, posts: null };
        }
        const posts: BlogrollPost[] = [0, 1, 2].map((i) => ({
          title: `Fresh B ${i}`,
          url: `https://b.dev/${i}`,
          published: `2026-05-0${3 - i}`,
          feed_url: url,
          feed_title: 'B',
          site_url: 'https://b.dev/',
        }));
        return {
          feed: {
            title: 'B',
            feed_url: url,
            site_url: 'https://b.dev/',
            status: 'ok' as const,
            error: null,
            etag: '"b1"',
            last_modified: null,
          },
          posts,
        };
      };

      const code1 = await runBlogrollUpdate({
        feedsFile,
        dataFile,
        maxPostsPerFeed: 2,
        processFeedFn: fakeProcess,
        now: () => new Date('2026-05-10T12:00:00Z'),
        log: noopLog,
      });
      assert.equal(code1, 0);

      const written = JSON.parse(fs.readFileSync(dataFile, 'utf8')) as {
        updated_at: string;
        feeds: BlogrollFeed[];
        posts: BlogrollPost[];
      };
      assert.equal(written.updated_at, '2026-05-10 12:00 UTC');
      assert.deepEqual(
        written.feeds.map((f) => f.feed_url),
        ['https://a.dev/feed.xml', 'https://b.dev/feed.xml'],
      );
      assert.deepEqual(
        written.posts.map((p) => p.title),
        ['Fresh B 0', 'Fresh B 1', 'Cached A'],
      );

      // Identical second run must not rewrite the file or advance updated_at.
      const mtimeBefore = fs.statSync(dataFile).mtimeMs;
      const code2 = await runBlogrollUpdate({
        feedsFile,
        dataFile,
        maxPostsPerFeed: 2,
        processFeedFn: fakeProcess,
        now: () => new Date('2026-05-11T12:00:00Z'),
        log: noopLog,
      });
      assert.equal(code2, 0);
      assert.equal(fs.statSync(dataFile).mtimeMs, mtimeBefore);
      assert.equal(
        (JSON.parse(fs.readFileSync(dataFile, 'utf8')) as { updated_at: string }).updated_at,
        '2026-05-10 12:00 UTC',
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('keeps the posts that did not fit on the page, so they can come back later', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skygazer-blogroll-keep-'));
    try {
      const feedsFile = path.join(tmp, 'feeds.txt');
      const dataFile = path.join(tmp, 'blogroll.json');
      const busy = 'https://busy.dev/feed.xml';
      const quiet = 'https://quiet.dev/feed.xml';
      const dates: Record<string, string[]> = {
        [busy]: Array.from({ length: BLOGROLL_CONFIG.maxPosts }, (_, i) => `${2100 - i}-01-01`),
        [quiet]: ['2025-01-02', '2025-01-01'],
      };
      const seen: Array<string | null> = [];
      const run = (notModified: boolean) =>
        runBlogrollUpdate({
          feedsFile,
          dataFile,
          maxPostsPerFeed: BLOGROLL_CONFIG.maxPosts,
          log: noopLog,
          processFeedFn: async (url, cached) => {
            seen.push(cached?.etag ?? null);
            const feed: BlogrollFeed = {
              title: url,
              feed_url: url,
              site_url: url,
              status: 'ok',
              error: null,
              etag: '"1"',
              last_modified: null,
            };
            const posts = (dates[url] ?? []).map((published) => ({
              title: published,
              url: `${url}#${published}`,
              published,
              feed_url: url,
              feed_title: url,
              site_url: url,
            }));
            return { feed, posts: notModified ? null : posts };
          },
        });
      const read = () => JSON.parse(fs.readFileSync(dataFile, 'utf8')) as BlogrollData;

      fs.writeFileSync(feedsFile, `${busy}\n${quiet}\n`, 'utf8');
      await run(false);
      const onPage = () => read().posts.slice(0, BLOGROLL_CONFIG.maxPosts);
      assert.ok(onPage().every((post) => post.feed_url === busy));

      // The busy blog is dropped, and the quiet one answers "not modified".
      fs.writeFileSync(feedsFile, `${quiet}\n`, 'utf8');
      seen.length = 0;
      await run(true);
      assert.deepEqual(
        onPage().map((post) => post.published),
        ['2025-01-02', '2025-01-01'],
      );
      // Fewer posts are saved than a feed may show, so ask for the whole feed, not only for changes.
      assert.deepEqual(seen, [null]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('returns 1 and preserves existing data when all feeds fail', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skygazer-blogroll-fail-'));
    try {
      const feedsFile = path.join(tmp, 'feeds.txt');
      const dataFile = path.join(tmp, 'blogroll.json');
      fs.writeFileSync(feedsFile, 'https://a.dev/feed.xml\n', 'utf8');
      fs.writeFileSync(
        dataFile,
        JSON.stringify({ feeds: [], posts: [{ url: 'https://a.dev/keep' }] }),
        'utf8',
      );

      const code = await runBlogrollUpdate({
        feedsFile,
        dataFile,
        processFeedFn: async (url) => ({
          feed: {
            title: 'a.dev',
            feed_url: url,
            site_url: 'https://a.dev/',
            status: 'error',
            error: 'boom',
            etag: null,
            last_modified: null,
          },
          posts: null,
        }),
        log: noopLog,
      });
      assert.equal(code, 1);
      assert.match(fs.readFileSync(dataFile, 'utf8'), /https:\/\/a\.dev\/keep/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
