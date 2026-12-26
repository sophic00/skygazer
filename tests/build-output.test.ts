import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { parseAtomFeed } from 'feedsmith';

const DIST_DIR = path.resolve(process.cwd(), 'dist');

function walkHtmlFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkHtmlFiles(fullPath, acc);
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      acc.push(fullPath);
    }
  }
  return acc;
}

function resolveDistTarget(urlPath: string): boolean {
  const clean = decodeURI(urlPath.split(/[?#]/, 1)[0] ?? '');
  if (!clean || clean === '/') {
    return fs.existsSync(path.join(DIST_DIR, 'index.html'));
  }
  const rel = clean.replace(/^\/+/, '');
  const exact = path.join(DIST_DIR, rel);
  if (fs.existsSync(exact) && fs.statSync(exact).isFile()) return true;
  const dirIndex = path.join(DIST_DIR, rel, 'index.html');
  return fs.existsSync(dirIndex);
}

describe('Built site output (dist/)', () => {
  it('contains all required routes, feeds, headers, and static assets', () => {
    assert.ok(fs.existsSync(DIST_DIR), 'dist/ directory missing — run `pnpm build` first');

    const expectedFiles = [
      'index.html',
      'about/index.html',
      'posts/index.html',
      'posts/learning-go-optimizations/index.html',
      'daily/index.html',
      'daily/atom.xml',
      'roll/index.html',
      'privacy/index.html',
      '404.html',
      'atom.xml',
      'sitemap.xml',
      'robots.txt',
      '_headers',
      'favicon.svg',
      'favicon.png',
      'og-image.png',
      'public.asc',
      'resume.pdf',
    ];
    for (const rel of expectedFiles) {
      assert.ok(fs.existsSync(path.join(DIST_DIR, rel)), `Missing built file: ${rel}`);
    }
  });

  it('excludes draft posts from production routes, feeds, and sitemap', () => {
    assert.equal(fs.existsSync(path.join(DIST_DIR, 'posts/test-footnotes/index.html')), false);
    assert.doesNotMatch(
      fs.readFileSync(path.join(DIST_DIR, 'posts/index.html'), 'utf8'),
      /test-footnotes/,
    );
    assert.doesNotMatch(fs.readFileSync(path.join(DIST_DIR, 'atom.xml'), 'utf8'), /test-footnotes/);
    assert.doesNotMatch(
      fs.readFileSync(path.join(DIST_DIR, 'sitemap.xml'), 'utf8'),
      /test-footnotes/,
    );

    assert.equal(fs.existsSync(path.join(DIST_DIR, 'daily/2026-01-01/index.html')), false);
    assert.doesNotMatch(
      fs.readFileSync(path.join(DIST_DIR, 'daily/index.html'), 'utf8'),
      /2026-01-01/,
    );
    assert.doesNotMatch(
      fs.readFileSync(path.join(DIST_DIR, 'daily/atom.xml'), 'utf8'),
      /2026-01-01/,
    );
    assert.doesNotMatch(fs.readFileSync(path.join(DIST_DIR, 'sitemap.xml'), 'utf8'), /2026-01-01/);
  });

  it('ships JavaScript only on the river and pages with sidenotes, and zero broken internal links', () => {
    const htmlFiles = walkHtmlFiles(DIST_DIR);
    assert.ok(htmlFiles.length >= 6);

    const attrRe = /\b(?:href|src)="(\/[^"]*)"/g;
    for (const file of htmlFiles) {
      const html = fs.readFileSync(file, 'utf8');
      const rel = path.relative(DIST_DIR, file);
      // JSON-LD is data for search engines. Browsers never run it, so CSP does not apply to it.
      const scripts = html.replace(/<script type="application\/ld\+json">.*?<\/script>/gs, '');

      if (rel !== 'index.html' && !html.includes('has-sidenotes')) {
        assert.doesNotMatch(
          scripts,
          /<script\b/i,
          `Unexpected <script> tag on zero-JS page: ${rel}`,
        );
      }

      // The Content-Security-Policy allows scripts from our own files only.
      assert.doesNotMatch(
        scripts,
        /<script(?![^>]*\bsrc=)/i,
        `Inline <script> blocked by CSP: ${rel}`,
      );

      for (const match of html.matchAll(attrRe)) {
        const target = match[1];
        if (!target || target.startsWith('//')) continue;
        assert.ok(resolveDistTarget(target), `Broken internal reference "${target}" in ${rel}`);
      }
    }
  });

  it('has the name and links in the HTML, and a still picture for home without JavaScript', () => {
    const home = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
    assert.match(home, /<h1[^>]*>Vaibhav<\/h1>/);
    assert.match(home, /<title>Vaibhav Sijaria \| sophic00<\/title>/);
    const profiles = [
      'https://github.com/sophic00',
      'https://www.linkedin.com/in/vaibhav-sijaria',
      '/resume.pdf',
    ];
    for (const href of ['/about/', '/posts/', '/daily/']) {
      assert.ok(home.includes(`href="${href}"`), `Home page does not link to ${href}`);
    }
    for (const href of profiles) {
      assert.equal(home.includes(`href="${href}"`), false, `Home page still links to ${href}`);
    }
    const about = fs.readFileSync(path.join(DIST_DIR, 'about/index.html'), 'utf8');
    const more = /<nav class="more".*?<\/nav>/s.exec(about)?.[0] ?? '';
    for (const href of ['/roll/', '/atom.xml', '/daily/atom.xml', ...profiles]) {
      assert.ok(more.includes(`href="${href}"`), `About page does not link to ${href}`);
    }
    assert.match(about, /<a href="mailto:vaibhav@sophic\.dev"[^>]*>vaibhav@sophic\.dev<\/a>/);
    const still = /<noscript id="still"><style>(.*?)<\/style><\/noscript>/s.exec(home)?.[1] ?? '';
    const pictures = [...still.matchAll(/url\("([^"]+)"\)/g)].map((match) => match[1] ?? '');
    assert.equal(pictures.length, 2);
    for (const picture of pictures) {
      assert.ok(resolveDistTarget(picture), `Missing still picture: ${picture}`);
    }
  });

  it('gives every indexable page a title, a description, a canonical URL, and a sitemap entry', () => {
    const sitemap = fs.readFileSync(path.join(DIST_DIR, 'sitemap.xml'), 'utf8');
    const pages = walkHtmlFiles(DIST_DIR).filter((file) => !file.endsWith('404.html'));
    for (const file of pages) {
      const html = fs.readFileSync(file, 'utf8');
      const urlPath = path.relative(DIST_DIR, file).replace(/index\.html$/, '');
      const url = `https://sophic.dev/${urlPath}`;
      assert.ok(html.includes(`<link rel="canonical" href="${url}">`), `Wrong canonical: ${url}`);
      assert.ok(sitemap.includes(`<loc>${url}</loc>`), `Not in the sitemap: ${url}`);
      assert.match(html, /<meta name="robots" content="max-image-preview:large">/);
      assert.match(html, /<title>[^<]+<\/title>/, `No title: ${url}`);
      assert.match(html, /<meta name="description" content="[^"]+">/, `No description: ${url}`);
    }
  });

  it('describes the site, its author, and every article as JSON-LD', () => {
    const jsonLd = (rel: string) => {
      const html = fs.readFileSync(path.join(DIST_DIR, rel), 'utf8');
      const json = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)?.[1];
      assert.ok(json, `No JSON-LD: ${rel}`);
      return JSON.parse(json);
    };

    const site = jsonLd('index.html');
    assert.equal(site['@type'], 'WebSite');
    assert.equal(site.name, 'sophic00');

    const profile = jsonLd('about/index.html');
    assert.equal(profile['@type'], 'ProfilePage');
    assert.equal(profile.mainEntity.name, 'Vaibhav Sijaria');
    assert.ok(profile.mainEntity.sameAs.includes('https://github.com/sophic00'));

    const post = jsonLd('posts/learning-go-optimizations/index.html');
    assert.equal(post['@type'], 'BlogPosting');
    assert.equal(post.url, 'https://sophic.dev/posts/learning-go-optimizations/');
    assert.equal(post.datePublished, '2026-07-14T00:00:00+00:00');
    assert.equal(post.author['@id'], profile.mainEntity['@id']);
    assert.equal(jsonLd('daily/2026-12-25/index.html')['@type'], 'BlogPosting');
  });

  it('links to the feed from the post list and from every post', () => {
    const pages = walkHtmlFiles(path.join(DIST_DIR, 'posts'));
    assert.ok(pages.length >= 2);
    for (const page of pages) {
      const html = fs.readFileSync(page, 'utf8');
      assert.match(html, /<a href="\/atom\.xml"/, `No feed link: ${page}`);
      assert.match(
        html,
        /<link rel="alternate" type="application\/atom\+xml"[^>]*href="https:\/\/sophic\.dev\/atom\.xml"/,
        `Wrong feed autodiscovery: ${page}`,
      );
    }

    const dailyIndex = fs.readFileSync(path.join(DIST_DIR, 'daily/index.html'), 'utf8');
    assert.match(dailyIndex, /<a href="\/daily\/atom\.xml"/, 'No daily feed link on /daily/');
    assert.match(
      dailyIndex,
      /<link rel="alternate" type="application\/atom\+xml"[^>]*href="https:\/\/sophic\.dev\/daily\/atom\.xml"/,
      'Missing daily feed autodiscovery on /daily/',
    );
  });

  it('points every image and link in the feeds at something that was built', () => {
    const targetRe = /<(?:a|img)\b[^>]*?\s(?:href|src)="([^"]*)"/g;
    for (const feedFile of ['atom.xml', 'daily/atom.xml']) {
      const feed = parseAtomFeed(fs.readFileSync(path.join(DIST_DIR, feedFile), 'utf8'));
      for (const entry of feed.entries ?? []) {
        for (const [, target = ''] of (entry.content?.value ?? '').matchAll(targetRe)) {
          const url = new URL(target, entry.id);
          if (url.origin !== 'https://sophic.dev') continue;
          assert.ok(
            resolveDistTarget(url.pathname),
            `Broken "${target}" in ${feedFile} entry ${entry.id}`,
          );
        }
      }
    }
  });

  it('emits valid Atom feed, sitemap, robots.txt, and strict security headers', () => {
    const atomXml = fs.readFileSync(path.join(DIST_DIR, 'atom.xml'), 'utf8');
    const feed = parseAtomFeed(atomXml);
    assert.equal(feed.title?.value, 'sophic00');
    assert.ok((feed.entries?.length ?? 0) >= 1);

    const dailyAtomXml = fs.readFileSync(path.join(DIST_DIR, 'daily/atom.xml'), 'utf8');
    const dailyFeed = parseAtomFeed(dailyAtomXml);
    assert.equal(dailyFeed.title?.value, 'sophic00 — Daily');

    const sitemapXml = fs.readFileSync(path.join(DIST_DIR, 'sitemap.xml'), 'utf8');
    assert.match(sitemapXml, /<loc>https:\/\/sophic\.dev\/about\/<\/loc>/);
    assert.match(sitemapXml, /<loc>https:\/\/sophic\.dev\/daily\/<\/loc>/);
    assert.match(
      sitemapXml,
      /<loc>https:\/\/sophic\.dev\/posts\/learning-go-optimizations\/<\/loc>/,
    );

    const robots = fs.readFileSync(path.join(DIST_DIR, 'robots.txt'), 'utf8');
    assert.match(robots, /Sitemap: https:\/\/sophic\.dev\/sitemap\.xml/);

    const headers = fs.readFileSync(path.join(DIST_DIR, '_headers'), 'utf8');
    assert.match(headers, /Content-Security-Policy:/);
    assert.match(headers, /Strict-Transport-Security:/);
    assert.match(headers, /\/_astro\/\*/);

    const notFound = fs.readFileSync(path.join(DIST_DIR, '404.html'), 'utf8');
    assert.match(notFound, /<meta name="robots" content="noindex">/);
    assert.match(notFound, /ʕノ•ᴥ•ʔノ ︵ ┻━┻/);

    const goPost = fs.readFileSync(
      path.join(DIST_DIR, 'posts/learning-go-optimizations/index.html'),
      'utf8',
    );
    assert.doesNotMatch(goPost, /--shiki-/);
    assert.match(goPost, /pre\.astro-code\{color:#1c2b33;background-color:#ebe4d2;/);
    assert.match(
      goPost,
      /@media \(prefers-color-scheme:dark\)\{pre\.astro-code\{color:#dbe6f5;background-color:#0a1430\}/,
    );
  });
});
