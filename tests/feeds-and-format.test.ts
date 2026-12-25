import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseAtomFeed } from 'feedsmith';

import { buildAtomXml } from '../src/lib/atom.ts';
import {
  formatDisplayDate,
  formatIsoDate,
  formatMonthYear,
  formatRfc3339,
  parseIsoDate,
} from '../src/lib/format.ts';
import { buildSitemapXml } from '../src/lib/sitemap.ts';

describe('Date formatting helpers', () => {
  it('formats dates deterministically in UTC', () => {
    assert.equal(formatDisplayDate('2026-07-14'), '14 Jul, 2026');
    assert.equal(formatDisplayDate(new Date('2026-01-05T23:59:00Z')), '05 Jan, 2026');
    assert.equal(formatIsoDate('2026-07-14'), '2026-07-14');
    assert.equal(formatRfc3339('2026-07-14'), '2026-07-14T00:00:00+00:00');
    assert.equal(formatDisplayDate('invalid'), '');
    assert.equal(formatDisplayDate('2026-02-30'), '');
    assert.equal(parseIsoDate('2026-12-14')?.toISOString(), '2026-12-14T00:00:00.000Z');
    assert.equal(parseIsoDate('2026-02-30'), null);
    assert.equal(parseIsoDate('2026-12-14T00:00:00Z'), null);
    assert.equal(formatMonthYear('2026-12-14'), 'December 2026');
    assert.equal(formatMonthYear('invalid'), '');
  });
});

describe('Atom feed builder', () => {
  it('produces valid Atom 1.0 XML with standalone diagrams and no inline desktop sidenotes', () => {
    const xml = buildAtomXml([
      {
        title: 'Systems & Compilers <101>',
        description: 'A deep dive into "systems".',
        url: 'https://sophic.dev/posts/systems/',
        date: new Date('2026-07-14T00:00:00Z'),
        markdownBody: [
          'Hello[^1].',
          '',
          '![A river](pictures/spring%20river.png)',
          '',
          '```mermaid',
          'flowchart LR',
          '  A[In] --> B[Out]',
          '```',
          '',
          '[^1]: Standard bottom footnote.',
        ].join('\n'),
        images: new Map([
          ['pictures/spring river.png', 'https://sophic.dev/_astro/spring-river.abc.webp'],
        ]),
      },
    ]);

    const parsed = parseAtomFeed(xml);
    assert.equal(parsed.title?.value, 'sophic00');
    assert.equal(parsed.entries?.length, 1);
    const entry = parsed.entries?.[0];
    assert.equal(entry?.title?.value, 'Systems & Compilers <101>');
    assert.equal(entry?.id, 'https://sophic.dev/posts/systems/');

    const content = entry?.content?.value ?? '';
    assert.match(content, /<svg\b[^>]*class="pele pele-flowchart"/);
    assert.match(content, /<style>svg\.pele\{/);
    assert.match(content, /Standard bottom footnote\./);
    assert.match(
      content,
      /<img src="https:\/\/sophic\.dev\/_astro\/spring-river\.abc\.webp" alt="A river"/,
    );
    assert.doesNotMatch(content, /class="sidenote"/);
  });
});

describe('Sitemap builder', () => {
  it('generates clean Sitemap XML with optional lastmod dates', () => {
    const xml = buildSitemapXml([
      { url: 'https://sophic.dev/' },
      { url: 'https://sophic.dev/posts/a/', lastmod: new Date('2026-07-14T00:00:00Z') },
    ]);
    assert.match(xml, /<loc>https:\/\/sophic\.dev\/<\/loc>/);
    assert.match(
      xml,
      /<loc>https:\/\/sophic\.dev\/posts\/a\/<\/loc>\s*<lastmod>2026-07-14<\/lastmod>/,
    );
  });
});
