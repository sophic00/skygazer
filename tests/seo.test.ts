import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { articleJsonLd, serializeJsonLd } from '../src/lib/structured-data.ts';

describe('JSON-LD', () => {
  const article = {
    title: 'A </script> title',
    description: 'About it.',
    url: 'https://sophic.dev/posts/a/',
    published: new Date('2026-07-14'),
  };

  it('uses the updated date when there is one', () => {
    assert.equal(articleJsonLd(article).dateModified, '2026-07-14T00:00:00+00:00');
    const updated = { ...article, updated: new Date('2026-07-20') };
    assert.equal(articleJsonLd(updated).dateModified, '2026-07-20T00:00:00+00:00');
  });

  it('cannot close its script tag early', () => {
    const json = serializeJsonLd(articleJsonLd(article));
    assert.doesNotMatch(json, /</);
    assert.equal(JSON.parse(json).headline, article.title);
  });
});
