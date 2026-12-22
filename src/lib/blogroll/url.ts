const FEED_SEGMENTS = new Set([
  'feed.xml',
  'feed.atom',
  'atom.xml',
  'index.xml',
  'rss.xml',
  'feed',
  'atom',
  'rss',
]);

export function cleanUrl(url: string | null | undefined, baseUrl?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  let parsed: URL;
  try {
    parsed = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
  } catch {
    return '';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  return parsed.href;
}

export function cleanFeedUrlToSite(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  let stripped = false;
  while (segments.length > 0) {
    const last = segments[segments.length - 1];
    if (last && FEED_SEGMENTS.has(last.toLowerCase())) {
      segments.pop();
      stripped = true;
    } else {
      break;
    }
  }

  if (stripped) {
    parsed.pathname = segments.length > 0 ? `/${segments.join('/')}/` : '/';
  }

  // Preserve root URLs without adding a trailing slash when nothing was stripped.
  if (
    !stripped &&
    parsed.pathname === '/' &&
    !url.endsWith('/') &&
    !parsed.search &&
    !parsed.hash
  ) {
    return `${parsed.protocol}//${parsed.host}`;
  }
  return parsed.href;
}

export function hostnameTitle(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./i, '');
    return host || url;
  } catch {
    return url;
  }
}

export function cleanTitle(title: string | null | undefined): string {
  const collapsed = (title ?? '').trim().replace(/\s+/g, ' ');
  return collapsed || 'Untitled';
}

export function isSameSiteHost(hostA: string, hostB: string): boolean {
  const normalize = (h: string) => h.toLowerCase().replace(/^www\./, '');
  return normalize(hostA) === normalize(hostB);
}
