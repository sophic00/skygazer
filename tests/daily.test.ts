import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  formatReadingFooterHtml,
  groupDailyByMonth,
  parseDailyDate,
  seasonForDate,
} from '../src/lib/daily-utils.ts';

describe('Daily note helpers', () => {
  it('parses YYYY-MM-DD filenames or valid frontmatter date overrides', () => {
    assert.equal(parseDailyDate('2026-12-14').toISOString(), '2026-12-14T00:00:00.000Z');
    const override = new Date('2026-03-04T00:00:00Z');
    assert.equal(parseDailyDate('special-note', override), override);
    assert.throws(() => parseDailyDate('not-a-date'), /YYYY-MM-DD/);
    assert.throws(() => parseDailyDate('2026-02-30'), /YYYY-MM-DD/);
  });

  it('groups notes by month newest-first and sorts days newest-first within each month', () => {
    const notes = [
      { id: '2026-01-11', date: new Date('2026-01-11T00:00:00Z') },
      { id: '2026-02-01', date: new Date('2026-02-01T00:00:00Z') },
      { id: '2026-02-18', date: new Date('2026-02-18T00:00:00Z') },
      { id: '2026-02-05', date: new Date('2026-02-05T00:00:00Z') },
      { id: '2026-01-31', date: new Date('2026-01-31T00:00:00Z') },
    ];

    const groups = groupDailyByMonth(notes);
    assert.deepEqual(
      groups.map((g) => ({
        key: g.key,
        label: g.label,
        ids: g.entries.map((e) => e.id),
      })),
      [
        { key: '2026-02', label: 'February 2026', ids: ['2026-02-18', '2026-02-05', '2026-02-01'] },
        { key: '2026-01', label: 'January 2026', ids: ['2026-01-31', '2026-01-11'] },
      ],
    );
  });

  it('maps UTC months to Northern Hemisphere river seasons', () => {
    assert.equal(seasonForDate(new Date('2026-12-01T00:00:00Z')), 'winter');
    assert.equal(seasonForDate(new Date('2026-01-15T00:00:00Z')), 'winter');
    assert.equal(seasonForDate(new Date('2026-02-28T00:00:00Z')), 'winter');
    assert.equal(seasonForDate(new Date('2026-03-01T00:00:00Z')), 'spring');
    assert.equal(seasonForDate(new Date('2026-05-31T00:00:00Z')), 'spring');
    assert.equal(seasonForDate(new Date('2026-06-01T00:00:00Z')), 'summer');
    assert.equal(seasonForDate(new Date('2026-08-31T00:00:00Z')), 'summer');
    assert.equal(seasonForDate(new Date('2026-09-01T00:00:00Z')), 'autumn');
    assert.equal(seasonForDate(new Date('2026-11-30T00:00:00Z')), 'autumn');
  });

  it('escapes daily reading footer HTML safely', () => {
    assert.equal(
      formatReadingFooterHtml({
        title: 'A & B <"note">',
        url: 'https://example.com/?a=1&b=2',
      }),
      '<p><strong>Daily reading:</strong> <a href="https://example.com/?a=1&amp;b=2">A &amp; B &lt;&quot;note&quot;&gt;</a></p>',
    );
  });
});
