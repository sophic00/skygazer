"""Unit tests for the helper functions in update_blogroll.py."""

import importlib.util
import json
import time
from pathlib import Path

SCRIPT_PATH = Path(__file__).resolve().parent.parent / "update_blogroll.py"


def _load_script():
    spec = importlib.util.spec_from_file_location("update_blogroll", SCRIPT_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


blogroll = _load_script()


class FakeFeed:
    """Minimal stand-in for a feedparser result: only .feed is used."""

    def __init__(self, feed_info):
        self.feed = feed_info


def test_clean_url_strips_whitespace():
    assert blogroll.clean_url(" https://a.dev/post ") == "https://a.dev/post"
    assert blogroll.clean_url(None) == ""
    assert blogroll.clean_url("") == ""


def test_clean_url_resolves_relative_and_rejects_unsafe_schemes():
    assert blogroll.clean_url("/posts/hello", base_url="https://a.dev/feed.xml") == "https://a.dev/posts/hello"
    assert blogroll.clean_url("hello.html", base_url="https://a.dev/blog/feed.xml") == "https://a.dev/blog/hello.html"
    assert blogroll.clean_url("/posts/hello") == ""
    assert blogroll.clean_url("javascript:alert(1)", base_url="https://a.dev/feed.xml") == ""
    assert blogroll.clean_url("data:text/html,hi", base_url="https://a.dev/feed.xml") == ""
    assert blogroll.clean_url("ftp://a.dev/file") == ""


def test_clean_feed_url_to_site_strips_feed_suffixes():
    cases = {
        "https://example.com/feed.xml": "https://example.com/",
        "https://example.com/blog/feed/": "https://example.com/blog/",
        "https://example.com/atom.xml": "https://example.com/",
        "https://example.com/index.xml": "https://example.com/",
        "https://example.com/posts/rss": "https://example.com/posts/",
        "https://example.com/blog/": "https://example.com/blog/",
        "https://example.com/feed": "https://example.com/",
    }
    for url, expected in cases.items():
        assert blogroll.clean_feed_url_to_site(url) == expected, url


def test_clean_feed_url_to_site_preserves_query_and_fragment():
    assert (
        blogroll.clean_feed_url_to_site("https://example.com/feed.xml?utm=1#top")
        == "https://example.com/?utm=1#top"
    )


def test_clean_feed_url_to_site_respects_segment_boundaries():
    assert blogroll.clean_feed_url_to_site("https://example.com/newsfeed") == "https://example.com/newsfeed"
    assert blogroll.clean_feed_url_to_site("https://example.com/phantom") == "https://example.com/phantom"
    assert blogroll.clean_feed_url_to_site("https://example.com/blog/rss/feed") == "https://example.com/blog/"


def test_hostname_title():
    assert blogroll.hostname_title("https://www.example.com/post") == "example.com"
    assert blogroll.hostname_title("https://example.com") == "example.com"
    assert blogroll.hostname_title("not a url") == "not a url"


def test_resolve_feed_title_uses_feed_title():
    assert blogroll.resolve_feed_title(FakeFeed({"title": "Dot Blog"}), "", "") == "Dot Blog"


def test_resolve_feed_title_falls_back_to_hostname():
    feed = FakeFeed({})
    assert (
        blogroll.resolve_feed_title(feed, "https://example.com/feed.xml", "https://www.example.com/x")
        == "example.com"
    )


def test_resolve_feed_title_rejects_url_as_title():
    feed = FakeFeed({"title": "https://spam.dev"})
    assert (
        blogroll.resolve_feed_title(feed, "https://example.com/feed.xml", "https://example.com")
        == "example.com"
    )


def test_resolve_site_url_prefers_alternate_link():
    feed = FakeFeed({"links": [{"href": "https://example.com/", "rel": "alternate", "type": "text/html"}]})
    assert (
        blogroll.resolve_site_url(feed, "https://example.com/feed.xml")
        == "https://example.com/"
    )


def test_resolve_site_url_resolves_relative_links():
    feed = FakeFeed({"links": [{"href": "/about", "rel": "alternate"}]})
    assert (
        blogroll.resolve_site_url(feed, "https://example.com/feed.xml")
        == "https://example.com/about"
    )


def test_resolve_site_url_ignores_self_and_foreign_links():
    feed = FakeFeed({"links": [
        {"href": "https://example.com/feed.xml", "rel": "self"},
        {"href": "https://other.dev/", "rel": "alternate"},
    ]})
    assert blogroll.resolve_site_url(feed, "https://example.com/feed.xml") == "https://example.com"


def test_resolve_site_url_ignores_feed_type_links():
    feed = FakeFeed({"links": [
        {"href": "https://example.com/rss.xml", "rel": "alternate", "type": "application/rss+xml"},
    ]})
    assert blogroll.resolve_site_url(feed, "https://example.com/feed.xml") == "https://example.com"


def test_resolve_site_url_allows_feedburner_cross_host():
    feed = FakeFeed({"links": [{"href": "https://martinkl.blogspot.com/", "rel": "alternate"}]})
    assert (
        blogroll.resolve_site_url(feed, "https://feeds.feedburner.com/martinkl")
        == "https://martinkl.blogspot.com/"
    )


def test_parse_entry_date_from_struct():
    entry = {"published_parsed": time.struct_time((2026, 1, 2, 3, 4, 5, 4, 2, 0))}
    assert blogroll.parse_entry_date(entry) == "2026-01-02"


def test_parse_entry_date_from_updated_struct():
    entry = {"updated_parsed": time.struct_time((2026, 1, 2, 3, 4, 5, 4, 2, 0))}
    assert blogroll.parse_entry_date(entry) == "2026-01-02"


def test_parse_entry_date_from_iso_string():
    assert blogroll.parse_entry_date({"published": "2026-01-02T03:04:05Z"}) == "2026-01-02"


def test_parse_entry_date_from_rfc822_string():
    assert blogroll.parse_entry_date({"published": "Mon, 02 Jan 2006 03:04:05 GMT"}) == "2006-01-02"


def test_parse_entry_date_unparseable_is_stable():
    assert blogroll.parse_entry_date({"published": "not a date"}) == ""
    assert blogroll.parse_entry_date({}) == ""


def test_load_max_posts_config_reads_zola_toml(tmp_path, monkeypatch):
    config = tmp_path / "zola.toml"
    config.write_text("[extra]\nblogroll_max_posts = 7\n", encoding="utf-8")
    monkeypatch.setattr(blogroll, "CONFIG_FILE", str(config))
    assert blogroll.load_max_posts_config() == 7


def test_load_max_posts_config_falls_back_to_default(tmp_path, monkeypatch):
    config = tmp_path / "zola.toml"
    config.write_text("[extra]\nother_key = 7\n", encoding="utf-8")
    monkeypatch.setattr(blogroll, "CONFIG_FILE", str(config))
    assert blogroll.load_max_posts_config() == 100
    assert blogroll.load_max_posts_config(default_val=5) == 5


def test_load_max_posts_config_missing_file(tmp_path, monkeypatch):
    monkeypatch.setattr(blogroll, "CONFIG_FILE", str(tmp_path / "absent.toml"))
    assert blogroll.load_max_posts_config() == 100


class FakeResponse:
    """Minimal stand-in for a requests.Response."""

    def __init__(self, status_code=200, content=b"", headers=None):
        self.status_code = status_code
        self.content = content
        self.headers = headers or {}


def test_process_feed_rejects_html_challenge_and_preserves_cache(monkeypatch):
    cached = {
        "title": "Example Blog",
        "feed_url": "https://example.com/feed.xml",
        "site_url": "https://example.com/",
        "etag": '"good-etag"',
        "last_modified": "Mon, 01 Jan 2026 00:00:00 GMT",
    }
    resp = FakeResponse(
        status_code=200,
        content=b"<html><body>Just a moment...</body></html>",
        headers={"Content-Type": "text/html; charset=utf-8", "ETag": '"bad-etag"'},
    )
    monkeypatch.setattr(blogroll, "fetch_feed", lambda url, headers: resp)

    feed_result, posts = blogroll.process_feed("https://example.com/feed.xml", cached)

    assert posts is None
    assert feed_result["status"] == "error"
    assert feed_result["title"] == "Example Blog"
    assert feed_result["etag"] == '"good-etag"'
    assert feed_result["last_modified"] == "Mon, 01 Jan 2026 00:00:00 GMT"


def test_process_feed_rejects_non_feed_xml_and_preserves_cache(monkeypatch):
    resp = FakeResponse(
        status_code=200,
        content=b"<error>rate limited</error>",
        headers={"Content-Type": "application/xml"},
    )
    monkeypatch.setattr(blogroll, "fetch_feed", lambda url, headers: resp)

    feed_result, posts = blogroll.process_feed("https://example.com/feed.xml", {})

    assert posts is None
    assert feed_result["status"] == "error"


def test_retry_ignores_unbounded_retry_after_header():
    assert blogroll.RETRY.respect_retry_after_header is False


def test_process_feed_304_preserves_cache_and_clears_error(monkeypatch):
    cached = {
        "title": "Example Blog",
        "feed_url": "https://example.com/feed.xml",
        "site_url": "https://example.com/",
        "status": "error",
        "error": "previous timeout",
        "etag": '"abc"',
        "last_modified": "Mon, 01 Jan 2026 00:00:00 GMT",
    }
    monkeypatch.setattr(blogroll, "fetch_feed", lambda url, headers: FakeResponse(status_code=304))

    feed_result, posts = blogroll.process_feed("https://example.com/feed.xml", cached)

    assert posts is None
    assert feed_result["status"] == "ok"
    assert feed_result["error"] is None
    assert feed_result["etag"] == '"abc"'


def test_process_feed_parses_valid_atom_feed(monkeypatch):
    atom_xml = b"""<?xml version="1.0" encoding="utf-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>Dot Blog</title>
      <link href="https://example.com/" rel="alternate" type="text/html"/>
      <entry>
        <title>First Post</title>
        <link href="/posts/first"/>
        <published>2026-05-01T00:00:00Z</published>
      </entry>
    </feed>"""
    resp = FakeResponse(
        status_code=200,
        content=atom_xml,
        headers={
            "Content-Type": "application/atom+xml",
            "ETag": '"v1"',
            "Last-Modified": "Fri, 01 May 2026 00:00:00 GMT",
        },
    )
    monkeypatch.setattr(blogroll, "fetch_feed", lambda url, headers: resp)

    feed_result, posts = blogroll.process_feed("https://example.com/feed.xml", {})

    assert feed_result["status"] == "ok"
    assert feed_result["title"] == "Dot Blog"
    assert feed_result["site_url"] == "https://example.com/"
    assert feed_result["etag"] == '"v1"'
    assert len(posts) == 1
    assert posts[0]["url"] == "https://example.com/posts/first"
    assert posts[0]["published"] == "2026-05-01"


def test_main_merges_cached_posts_drops_removed_feeds_and_skips_noop(tmp_path, monkeypatch):
    feeds_file = tmp_path / "feeds.txt"
    data_dir = tmp_path / "data"
    json_file = data_dir / "blogroll.json"
    config_file = tmp_path / "zola.toml"
    data_dir.mkdir()
    config_file.write_text("[extra]\nblogroll_max_posts = 10\n", encoding="utf-8")
    feeds_file.write_text("https://a.dev/feed.xml\nhttps://b.dev/feed.xml\n", encoding="utf-8")

    existing = {
        "updated_at": "2026-05-01 00:00 UTC",
        "feeds": [
            {
                "title": "A",
                "feed_url": "https://a.dev/feed.xml",
                "site_url": "https://a.dev/",
                "status": "ok",
                "error": None,
                "etag": '"a1"',
                "last_modified": None,
            },
            {
                "title": "Removed",
                "feed_url": "https://old.dev/feed.xml",
                "site_url": "https://old.dev/",
                "status": "ok",
                "error": None,
                "etag": None,
                "last_modified": None,
            },
        ],
        "posts": [
            {
                "title": "Cached A",
                "url": "https://a.dev/1",
                "published": "2026-04-01",
                "feed_url": "https://a.dev/feed.xml",
                "feed_title": "A",
                "site_url": "https://a.dev/",
            },
            {
                "title": "Old Post",
                "url": "https://old.dev/1",
                "published": "2026-04-15",
                "feed_url": "https://old.dev/feed.xml",
                "feed_title": "Removed",
                "site_url": "https://old.dev/",
            },
        ],
    }
    json_file.write_text(json.dumps(existing), encoding="utf-8")

    monkeypatch.setattr(blogroll, "FEEDS_FILE", str(feeds_file))
    monkeypatch.setattr(blogroll, "DATA_DIR", str(data_dir))
    monkeypatch.setattr(blogroll, "JSON_FILE", str(json_file))
    monkeypatch.setattr(blogroll, "CONFIG_FILE", str(config_file))

    def fake_process(url, cached):
        if url == "https://a.dev/feed.xml":
            return dict(cached, status="ok", error=None), None
        feed = {
            "title": "B",
            "feed_url": url,
            "site_url": "https://b.dev/",
            "status": "ok",
            "error": None,
            "etag": '"b1"',
            "last_modified": None,
        }
        posts = [
            {
                "title": "Fresh B",
                "url": "https://b.dev/1",
                "published": "2026-05-02",
                "feed_url": url,
                "feed_title": "B",
                "site_url": "https://b.dev/",
            }
        ]
        return feed, posts

    monkeypatch.setattr(blogroll, "process_feed", fake_process)

    assert blogroll.main() == 0
    written = json.loads(json_file.read_text(encoding="utf-8"))
    assert [p["title"] for p in written["posts"]] == ["Fresh B", "Cached A"]
    assert [f["feed_url"] for f in written["feeds"]] == ["https://a.dev/feed.xml", "https://b.dev/feed.xml"]

    # Second identical run must preserve updated_at and skip writing
    written_mtime = json_file.stat().st_mtime_ns
    assert blogroll.main() == 0
    assert json_file.stat().st_mtime_ns == written_mtime


def test_main_returns_1_when_all_feeds_fail(tmp_path, monkeypatch):
    feeds_file = tmp_path / "feeds.txt"
    data_dir = tmp_path / "data"
    json_file = data_dir / "blogroll.json"
    config_file = tmp_path / "zola.toml"
    data_dir.mkdir()
    feeds_file.write_text("https://a.dev/feed.xml\n", encoding="utf-8")
    json_file.write_text('{"feeds": [], "posts": [{"url": "https://a.dev/keep"}]}', encoding="utf-8")
    config_file.write_text("[extra]\nblogroll_max_posts = 10\n", encoding="utf-8")

    monkeypatch.setattr(blogroll, "FEEDS_FILE", str(feeds_file))
    monkeypatch.setattr(blogroll, "DATA_DIR", str(data_dir))
    monkeypatch.setattr(blogroll, "JSON_FILE", str(json_file))
    monkeypatch.setattr(blogroll, "CONFIG_FILE", str(config_file))
    monkeypatch.setattr(
        blogroll,
        "process_feed",
        lambda url, cached: ({"feed_url": url, "status": "error", "error": "boom"}, None),
    )

    assert blogroll.main() == 1
    assert "keep" in json_file.read_text(encoding="utf-8")


def test_clean_title_normalizes_whitespace_and_blank_fallback():
    assert blogroll.clean_title("  Hello\n\t World  ") == "Hello World"
    assert blogroll.clean_title("   ") == "Untitled"
    assert blogroll.clean_title(None) == "Untitled"


def test_main_caps_posts_per_feed(tmp_path, monkeypatch):
    feeds_file = tmp_path / "feeds.txt"
    data_dir = tmp_path / "data"
    json_file = data_dir / "blogroll.json"
    config_file = tmp_path / "zola.toml"
    data_dir.mkdir()
    feeds_file.write_text("https://a.dev/feed.xml\nhttps://b.dev/feed.xml\n", encoding="utf-8")
    config_file.write_text(
        "[extra]\nblogroll_max_posts = 10\nblogroll_max_posts_per_feed = 2\n",
        encoding="utf-8",
    )

    monkeypatch.setattr(blogroll, "FEEDS_FILE", str(feeds_file))
    monkeypatch.setattr(blogroll, "DATA_DIR", str(data_dir))
    monkeypatch.setattr(blogroll, "JSON_FILE", str(json_file))
    monkeypatch.setattr(blogroll, "CONFIG_FILE", str(config_file))

    def fake_process(url, cached):
        posts = [
            {
                "title": f"Post {i}",
                "url": f"{url}/{i}",
                "published": f"2026-05-0{5 - i}",
                "feed_url": url,
                "feed_title": url,
                "site_url": url,
            }
            for i in range(4)
        ]
        return {
            "title": url,
            "feed_url": url,
            "site_url": url,
            "status": "ok",
            "error": None,
            "etag": None,
            "last_modified": None,
        }, posts

    monkeypatch.setattr(blogroll, "process_feed", fake_process)
    assert blogroll.main() == 0
    written = json.loads(json_file.read_text(encoding="utf-8"))
    assert len(written["posts"]) == 4
    assert sum(1 for p in written["posts"] if p["feed_url"] == "https://a.dev/feed.xml") == 2
    assert sum(1 for p in written["posts"] if p["feed_url"] == "https://b.dev/feed.xml") == 2
