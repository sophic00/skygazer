import { type AnyFeed, parseFeed } from 'feedsmith';
import type { BlogrollPost } from './types.ts';
import { cleanFeedUrlToSite, cleanTitle, cleanUrl, hostnameTitle, isSameSiteHost } from './url.ts';

const HTML_MIME_TYPES = new Set(['text/html', 'application/xhtml+xml']);

interface LinkCandidate {
  readonly href?: string;
  readonly rel?: string;
  readonly type?: string;
}

// Return "" instead of stamping today's date when missing/unparseable so CI commits stay deterministic.
export function parseEntryDate(rawDate: string | Date | string[] | null | undefined): string {
  if (!rawDate) return '';
  if (Array.isArray(rawDate)) {
    return parseEntryDate(rawDate[0]);
  }
  if (rawDate instanceof Date) {
    return Number.isNaN(rawDate.getTime()) ? '' : rawDate.toISOString().slice(0, 10);
  }

  const trimmed = rawDate.trim();
  if (!trimmed) return '';

  // Keep the calendar date from ISO 8601 directly so a missing or non-UTC offset does not shift the day.
  const isoPrefix = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(trimmed);
  if (isoPrefix) {
    const year = Number(isoPrefix[1]);
    const month = Number(isoPrefix[2]);
    const day = Number(isoPrefix[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() === year &&
      check.getUTCMonth() === month - 1 &&
      check.getUTCDate() === day
    ) {
      return `${isoPrefix[1]}-${isoPrefix[2]}-${isoPrefix[3]}`;
    }
    return '';
  }

  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return '';
  return new Date(parsed).toISOString().slice(0, 10);
}

export function resolveSiteUrlFromLinks(links: readonly LinkCandidate[], feedUrl: string): string {
  const parsedFeed = new URL(feedUrl);
  const feedHost = parsedFeed.hostname.toLowerCase();
  const isFeedBurner = feedHost.includes('feedburner');
  const fallback = cleanFeedUrlToSite(`${parsedFeed.protocol}//${parsedFeed.host}`);

  for (const link of links) {
    const href = cleanUrl(link.href, feedUrl);
    if (!href) continue;

    const rel = link.rel?.trim().toLowerCase() || 'alternate';
    if (rel !== 'alternate') continue;

    const mime = (link.type ?? '').trim().toLowerCase();
    if (mime && mime !== 'text/html' && mime !== 'text/plain') continue;

    if (!isFeedBurner) {
      const hrefHost = new URL(href).hostname;
      if (!isSameSiteHost(feedHost, hrefHost)) continue;
    }

    return cleanFeedUrlToSite(href);
  }

  return fallback;
}

export function resolveFeedTitle(
  rawTitle: string | null | undefined,
  feedUrl: string,
  siteUrl: string,
): string {
  const trimmed = (rawTitle ?? '').trim();
  if (!trimmed || /^https?:\/\//i.test(trimmed)) {
    return hostnameTitle(siteUrl || feedUrl);
  }
  return cleanTitle(trimmed);
}

function resolveAtomEntryLink(
  links: readonly LinkCandidate[] | undefined,
  feedUrl: string,
): string {
  if (!links || links.length === 0) return '';
  for (const link of links) {
    const rel = link.rel?.trim().toLowerCase() || 'alternate';
    if (rel !== 'alternate') continue;
    const cleaned = cleanUrl(link.href, feedUrl);
    if (cleaned) return cleaned;
  }
  for (const link of links) {
    const cleaned = cleanUrl(link.href, feedUrl);
    if (cleaned) return cleaned;
  }
  return '';
}

export interface ParsedFeedResult {
  readonly title: string;
  readonly siteUrl: string;
  readonly posts: BlogrollPost[];
}

function normalizeParsedFeed(parsed: AnyFeed<string>, feedUrl: string): ParsedFeedResult {
  switch (parsed.format) {
    case 'atom': {
      const siteUrl = resolveSiteUrlFromLinks(parsed.feed.links ?? [], feedUrl);
      const title = resolveFeedTitle(parsed.feed.title?.value, feedUrl, siteUrl);
      const posts: BlogrollPost[] = [];
      for (const entry of parsed.feed.entries ?? []) {
        const postUrl = resolveAtomEntryLink(entry.links, feedUrl);
        if (!postUrl) continue;
        posts.push({
          title: cleanTitle(entry.title?.value),
          url: postUrl,
          published: parseEntryDate(
            entry.published ?? entry.updated ?? entry.dc?.dates?.[0] ?? entry.dcterms?.created,
          ),
          feed_url: feedUrl,
          feed_title: title,
          site_url: siteUrl,
        });
      }
      return { title, siteUrl, posts };
    }

    case 'rss': {
      const linkCandidates: LinkCandidate[] = [];
      if (parsed.feed.link) {
        linkCandidates.push({ href: parsed.feed.link, rel: 'alternate', type: 'text/html' });
      }
      if (parsed.feed.atom?.links) {
        linkCandidates.push(...parsed.feed.atom.links);
      }
      const siteUrl = resolveSiteUrlFromLinks(linkCandidates, feedUrl);
      const title = resolveFeedTitle(parsed.feed.title, feedUrl, siteUrl);
      const posts: BlogrollPost[] = [];
      for (const item of parsed.feed.items ?? []) {
        const postUrl =
          cleanUrl(item.link, feedUrl) || resolveAtomEntryLink(item.atom?.links, feedUrl);
        if (!postUrl) continue;
        posts.push({
          title: cleanTitle(item.title),
          url: postUrl,
          published: parseEntryDate(
            item.pubDate ??
              item.dc?.dates?.[0] ??
              item.atom?.published ??
              item.atom?.updated ??
              item.dcterms?.created,
          ),
          feed_url: feedUrl,
          feed_title: title,
          site_url: siteUrl,
        });
      }
      return { title, siteUrl, posts };
    }

    case 'rdf': {
      const linkCandidates: LinkCandidate[] = [];
      if (parsed.feed.link) {
        linkCandidates.push({ href: parsed.feed.link, rel: 'alternate', type: 'text/html' });
      }
      if (parsed.feed.atom?.links) {
        linkCandidates.push(...parsed.feed.atom.links);
      }
      const siteUrl = resolveSiteUrlFromLinks(linkCandidates, feedUrl);
      const title = resolveFeedTitle(parsed.feed.title, feedUrl, siteUrl);
      const posts: BlogrollPost[] = [];
      for (const item of parsed.feed.items ?? []) {
        const postUrl = cleanUrl(item.link, feedUrl);
        if (!postUrl) continue;
        posts.push({
          title: cleanTitle(item.title),
          url: postUrl,
          published: parseEntryDate(
            item.dc?.dates?.[0] ??
              item.dcterms?.created ??
              item.atom?.published ??
              item.atom?.updated,
          ),
          feed_url: feedUrl,
          feed_title: title,
          site_url: siteUrl,
        });
      }
      return { title, siteUrl, posts };
    }

    case 'json': {
      const linkCandidates: LinkCandidate[] = parsed.feed.home_page_url
        ? [{ href: parsed.feed.home_page_url, rel: 'alternate', type: 'text/html' }]
        : [];
      const siteUrl = resolveSiteUrlFromLinks(linkCandidates, feedUrl);
      const title = resolveFeedTitle(parsed.feed.title, feedUrl, siteUrl);
      const posts: BlogrollPost[] = [];
      for (const item of parsed.feed.items ?? []) {
        const postUrl = cleanUrl(item.url ?? item.external_url, feedUrl);
        if (!postUrl) continue;
        posts.push({
          title: cleanTitle(item.title),
          url: postUrl,
          published: parseEntryDate(item.date_published ?? item.date_modified),
          feed_url: feedUrl,
          feed_title: title,
          site_url: siteUrl,
        });
      }
      return { title, siteUrl, posts };
    }
  }
}

export function parseFeedDocument(
  body: string,
  contentType: string | null | undefined,
  feedUrl: string,
): ParsedFeedResult {
  const mime = (contentType ?? '').split(';', 1)[0]?.trim().toLowerCase() ?? '';
  let parsed: AnyFeed<string>;
  try {
    parsed = parseFeed(body);
  } catch (err) {
    if (HTML_MIME_TYPES.has(mime)) {
      throw new Error(`Expected feed, got ${mime}`);
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Response is not a recognized RSS/Atom/JSON feed (${detail})`);
  }

  const normalized = normalizeParsedFeed(parsed, feedUrl);
  if (HTML_MIME_TYPES.has(mime) && normalized.posts.length === 0) {
    throw new Error(`Expected feed, got ${mime}`);
  }
  return normalized;
}
