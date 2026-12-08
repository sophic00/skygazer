# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "feedparser",
#   "requests",
# ]
# ///

import json
import os
import sys
import time
import tomllib
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from urllib.parse import urljoin, urlparse, urlunparse

import feedparser
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

# Identify honestly: spoofed browser agents are widely blocked, and the
# contact URL lets site owners reach out instead of banning the fetcher.
HEADERS = {
    'User-Agent': 'skygazer-blogroll/1.0 (+https://sophic.dev/roll)',
    'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
}

MAX_RETRIES = 2
RETRY_BACKOFF = 3  # seconds; doubles after each retry

FETCH_TIMEOUT = 15  # seconds

# Retry only transient failures; 4xx responses like 404 are permanent and
# retrying them just wastes time. Ignore Retry-After so a single large header
# (e.g. 3600s) cannot stall the entire job until timeout.
RETRY = Retry(
    total=MAX_RETRIES,
    backoff_factor=RETRY_BACKOFF,
    status_forcelist=frozenset({429, 500, 502, 503, 504}),
    allowed_methods=frozenset({'GET'}),
    respect_retry_after_header=False,
)

# Shared session so worker threads reuse pooled TCP/TLS connections instead of
# paying a fresh handshake for every feed.
SESSION = requests.Session()
for _scheme in ('https://', 'http://'):
    SESSION.mount(_scheme, HTTPAdapter(max_retries=RETRY))

FEEDS_FILE = 'feeds.txt'
DATA_DIR = 'data'
JSON_FILE = os.path.join(DATA_DIR, 'blogroll.json')
CONFIG_FILE = 'zola.toml'


def fetch_feed(url, headers):
    """GETs a feed URL via the shared session, retrying transient failures.

    Returns the requests.Response; raises after retries are exhausted.
    """
    r = SESSION.get(url, headers=headers, timeout=FETCH_TIMEOUT)
    # 304 Not Modified is a valid, cache-preserving response
    if r.status_code == 304:
        return r
    r.raise_for_status()
    return r


def clean_url(url, base_url=None):
    """Resolves relative URLs when base_url is provided and accepts only HTTP(S) URLs."""
    if not url:
        return ""
    cleaned = url.strip()
    if not cleaned:
        return ""
    if base_url:
        cleaned = urljoin(base_url, cleaned)
    try:
        parsed = urlparse(cleaned)
    except ValueError:
        return ""
    if parsed.scheme.lower() not in {'http', 'https'} or not parsed.netloc:
        return ""
    return cleaned


def clean_feed_url_to_site(url):
    """If the URL looks like a feed path, strip trailing feed segments to get the site URL."""
    if not url:
        return ""
    try:
        parsed = urlparse(url)
        feed_segments = {
            'feed.xml', 'feed.atom', 'atom.xml', 'index.xml', 'rss.xml',
            'feed', 'atom', 'rss',
        }
        segments = [seg for seg in parsed.path.split('/') if seg]
        stripped = False
        while segments and segments[-1].lower() in feed_segments:
            segments.pop()
            stripped = True

        path = ('/' + '/'.join(segments) + ('/' if segments else '')) if stripped else parsed.path
        return urlunparse((parsed.scheme, parsed.netloc, path, parsed.params, parsed.query, parsed.fragment))
    except ValueError:
        return url


def hostname_title(url):
    """Derives a human-readable title from a URL's hostname."""
    try:
        host = urlparse(url).netloc.removeprefix('www.')
        return host or url
    except ValueError:
        return url


def resolve_feed_title(feed_parsed, feed_url, site_url):
    """Returns the feed's title, falling back to the site hostname when missing or a raw URL."""
    title = (feed_parsed.feed.get('title') or '').strip()
    if not title or title.startswith(('http://', 'https://')):
        return hostname_title(site_url or feed_url)
    return title


def resolve_site_url(feed_parsed, feed_url):
    """Finds a valid HTTP/HTTPS URL for the website from parsed feed by filtering by rel, type, and origin."""
    feed_info = feed_parsed.feed
    links = feed_info.get('links', [])

    feed_parsed_url = urlparse(feed_url)
    feed_host = feed_parsed_url.netloc.lower()

    # Fallback to feed URL's site origin
    fallback_url = clean_feed_url_to_site(f"{feed_parsed_url.scheme}://{feed_parsed_url.netloc}")

    is_feedburner = 'feedburner' in feed_host

    candidates = []
    for link in links:
        href = link.get('href')
        if not href:
            continue

        # Resolve relative URLs and reject non-HTTP(S) schemes
        href = clean_url(href, base_url=feed_url)
        if not href:
            continue

        rel = link.get('rel', 'alternate')
        rel = rel.strip().lower() if rel else 'alternate'

        type_val = link.get('type', '')
        type_val = type_val.strip().lower() if type_val else ''

        # 1. Filter by rel (must be alternate)
        if rel != 'alternate':
            continue

        # 2. Filter by type (must not be a feed MIME type, stylesheet, etc.)
        feed_types = {
            'application/rss+xml', 'application/atom+xml', 'application/xml',
            'text/xml', 'application/rdf+xml'
        }
        if type_val in feed_types:
            continue
        if type_val and type_val != 'text/html' and type_val != 'text/plain':
            continue

        # 3. Filter by origin (allowing scheme and www subdomain differences)
        if not is_feedburner:
            href_parsed = urlparse(href)
            href_host_val = href_parsed.netloc.lower()

            h1 = feed_host.removeprefix('www.')
            h2 = href_host_val.removeprefix('www.')
            if h1 != h2:
                continue

        candidates.append(href)

    if candidates:
        return clean_feed_url_to_site(candidates[0])

    return fallback_url


def clean_title(title):
    """Collapses internal whitespace in a title, falling back to 'Untitled'."""
    return " ".join((title or "").split()) or "Untitled"


def _load_extra_config(key, default_val):
    """Loads a setting from zola.toml [extra] block, falling back to default."""
    try:
        with open(CONFIG_FILE, 'rb') as f:
            return tomllib.load(f).get('extra', {}).get(key, default_val)
    except (OSError, ValueError) as e:
        print(f"Warning: Error reading {key} from {CONFIG_FILE}: {e}")
        return default_val


def load_max_posts_config(default_val=100):
    """Loads the max post limit from zola.toml [extra] block, falling back to default."""
    return _load_extra_config('blogroll_max_posts', default_val)


def load_max_posts_per_feed_config(default_val=3):
    """Loads the per-feed post limit from zola.toml [extra] block, falling back to default."""
    return _load_extra_config('blogroll_max_posts_per_feed', default_val)


def _parse_date_string(date_str):
    """Parses an ISO 8601 or RFC 822 date string into YYYY-MM-DD, or None."""
    try:
        # Naive by design: only the date part is kept, so a missing timezone
        # cannot shift it.
        return time.strftime('%Y-%m-%d', time.strptime(date_str[:19], "%Y-%m-%dT%H:%M:%S"))
    except ValueError:
        pass
    try:
        return parsedate_to_datetime(date_str).strftime('%Y-%m-%d')
    except (TypeError, ValueError):
        pass
    return None


def parse_entry_date(entry):
    """Extracts a YYYY-MM-DD publication date from a feed entry.

    Returns an empty string when no date can be parsed. The fallback must be
    deterministic across runs: stamping unparseable dates with today's date
    would churn the JSON (and the CI commit) every day. Empty dates sort last.
    """
    published_parsed = entry.get('published_parsed') or entry.get('updated_parsed')
    if published_parsed:
        return time.strftime('%Y-%m-%d', published_parsed)

    date_str = entry.get('published') or entry.get('updated')
    if date_str:
        return _parse_date_string(date_str) or ""
    return ""


def _validate_feed_response(response, parsed):
    """Raises ValueError if an HTTP 200 response does not contain a valid feed."""
    content_type = (response.headers.get('Content-Type') or '').split(';', 1)[0].strip().lower()
    if content_type in {'text/html', 'application/xhtml+xml'} and not parsed.entries:
        raise ValueError(f"Expected feed, got {content_type}")
    if not parsed.version and not parsed.entries:
        raise ValueError("Response is not a recognized RSS/Atom feed")
    if parsed.bozo and not parsed.entries:
        raise ValueError(f"Feed parse error: {parsed.bozo_exception}")


def process_feed(url, cached_feed):
    """Fetch and parse a single feed.

    Returns (feed_result, posts). posts is None when cached posts must be
    preserved (feed not modified, or fetch failed).
    """
    print(f"Fetching: {url}")
    cached_feed = cached_feed or {}

    headers = dict(HEADERS)
    etag = cached_feed.get('etag')
    last_modified = cached_feed.get('last_modified')
    if etag:
        headers['If-None-Match'] = etag
    if last_modified:
        headers['If-Modified-Since'] = last_modified

    try:
        r = fetch_feed(url, headers)

        if r.status_code == 304:
            print("  = not modified, using cache")
            feed_result = dict(cached_feed)
            feed_result['status'] = 'ok'
            feed_result['error'] = None
            return feed_result, None

        parsed = feedparser.parse(r.content)
        _validate_feed_response(r, parsed)

        site_url = resolve_site_url(parsed, url)
        feed_title = resolve_feed_title(parsed, url, site_url)

        feed_result = {
            'title': feed_title,
            'feed_url': url,
            'site_url': site_url,
            'status': 'ok',
            'error': None,
            'etag': r.headers.get('ETag'),
            'last_modified': r.headers.get('Last-Modified'),
        }

        print(f"  ✓ '{feed_title}' — {len(parsed.entries)} entries")

        posts = []
        for entry in parsed.entries:
            post_url = clean_url(entry.get('link'), base_url=url)
            if not post_url:
                continue

            posts.append({
                'title': clean_title(entry.get('title')),
                'url': post_url,
                'published': parse_entry_date(entry),
                'feed_url': url,
                'feed_title': feed_title,
                'site_url': site_url
            })

        return feed_result, posts

    except Exception as e:  # noqa: BLE001 — per-feed error boundary; one bad feed must not abort the whole run
        print(f"  ✗ {url}: {e}")
        # Preserve metadata from cache when available
        feed_result = {
            'title': cached_feed.get('title') or hostname_title(url),
            'feed_url': url,
            'site_url': cached_feed.get('site_url') or clean_feed_url_to_site(url),
            'status': 'error',
            'error': str(e),
            'etag': etag,
            'last_modified': last_modified,
        }
        return feed_result, None


def load_existing_data(json_file):
    """Loads the existing blogroll JSON, returning an empty dict on any failure."""
    if not os.path.exists(json_file):
        return {}
    try:
        with open(json_file, encoding='utf-8') as f:
            data = json.load(f)
        print(f"Loaded existing data with {len(data.get('posts', []))} posts.")
        return data
    except (OSError, ValueError) as e:
        print(f"Warning: Could not read existing JSON file: {e}")
        return {}


def write_json_atomic(path, data):
    """Writes JSON to a temp file then atomically renames it into place."""
    tmp_path = path + '.tmp'
    with open(tmp_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    os.replace(tmp_path, path)


def main():
    # Ensure the data directory exists
    os.makedirs(DATA_DIR, exist_ok=True)

    # Load existing data to merge and preserve history in case a feed goes offline temporarily
    existing_data = load_existing_data(JSON_FILE)

    # Index existing state by feed_url — the stable identity of a feed
    cached_feeds = {f['feed_url']: f for f in existing_data.get('feeds', [])}

    # Backfill feed_url on legacy posts (written before per-post feed_url existed)
    title_to_feed = {f['title']: f['feed_url'] for f in existing_data.get('feeds', [])}
    cached_posts_by_feed = {}
    for p in existing_data.get('posts', []):
        if not p.get('feed_url'):
            p['feed_url'] = title_to_feed.get(p.get('feed_title'), '')
        if p['feed_url']:
            cached_posts_by_feed.setdefault(p['feed_url'], []).append(p)

    if not os.path.exists(FEEDS_FILE):
        print(f"Error: {FEEDS_FILE} not found. Please create it.")
        return 1

    # Read feeds from feeds.txt
    with open(FEEDS_FILE, encoding='utf-8') as f:
        feed_urls = [line.strip() for line in f if line.strip() and not line.strip().startswith('#')]

    new_feeds = []
    posts_by_feed = {}  # feed_url -> list of posts, or None to preserve cache

    # Fetch all feeds concurrently
    with ThreadPoolExecutor(max_workers=8) as executor:
        futures = {
            executor.submit(process_feed, url, cached_feeds.get(url)): url
            for url in feed_urls
        }
        for future in as_completed(futures):
            feed_result, posts = future.result()
            new_feeds.append(feed_result)
            posts_by_feed[feed_result['feed_url']] = posts

    # Preserve feed ordering from feeds.txt
    feed_order = {url: i for i, url in enumerate(feed_urls)}
    new_feeds.sort(key=lambda f: feed_order.get(f['feed_url'], len(feed_urls)))

    # Merge fresh posts with cached posts for unmodified/failed feeds,
    # keeping only posts from feeds currently listed in feeds.txt
    all_posts = []
    for url in feed_urls:
        posts = posts_by_feed.get(url)
        if posts is None:
            posts = cached_posts_by_feed.get(url, [])
        all_posts.extend(posts)

    # Deduplicate by post URL
    posts_by_url = {p['url']: p for p in all_posts}

    # Sort posts by date (descending)
    filtered_posts = sorted(posts_by_url.values(), key=lambda x: x['published'], reverse=True)

    # Cap posts per feed so one prolific blog cannot crowd out the rest
    max_per_feed = load_max_posts_per_feed_config()
    if max_per_feed and max_per_feed > 0:
        feed_counts = {}
        capped_posts = []
        for post in filtered_posts:
            feed_key = post.get('feed_url') or post.get('feed_title') or ''
            count = feed_counts.get(feed_key, 0)
            if count < max_per_feed:
                capped_posts.append(post)
                feed_counts[feed_key] = count + 1
        filtered_posts = capped_posts

    # Cap list to top N posts configured in zola.toml
    max_posts = load_max_posts_config()
    final_posts = filtered_posts[:max_posts]

    # Report failures so CI logs show exactly which feeds are unhealthy
    failed_feeds = [f for f in new_feeds if f['status'] == 'error']
    if failed_feeds:
        print(f"\n{len(failed_feeds)} of {len(new_feeds)} feeds failed:")
        for f in failed_feeds:
            print(f"  ✗ {f['feed_url']}: {f['error']}")

    # A total outage should fail the run (and CI) instead of silently doing
    # nothing; the last good blogroll.json is left untouched in that case.
    if new_feeds and len(failed_feeds) == len(new_feeds):
        print("\nAll feeds failed — keeping the last good blogroll data.")
        return 1

    # Compile the final dictionary
    output_data = {
        'updated_at': datetime.now(UTC).strftime('%Y-%m-%d %H:%M UTC'),
        'feeds': new_feeds,
        'posts': final_posts
    }

    # Skip the write (and the CI commit) entirely when nothing changed
    if (existing_data.get('feeds') == output_data['feeds']
            and existing_data.get('posts') == output_data['posts']):
        print(f"\nNo changes — {len(final_posts)} posts from {len(new_feeds)} feeds are up to date.")
        return 0

    # Write back to JSON file
    write_json_atomic(JSON_FILE, output_data)

    print(f"\nUpdated blogroll JSON file with {len(final_posts)} posts from {len(new_feeds)} feeds.")
    return 0


if __name__ == '__main__':
    sys.exit(main())
