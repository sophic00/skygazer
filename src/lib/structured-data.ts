import { SITE, SOCIAL_LINKS } from '../site.config.ts';
import { formatRfc3339 } from './format.ts';

export type JsonLd = Readonly<Record<string, unknown>>;

const CONTEXT = 'https://schema.org';
const absolute = (path: string) => new URL(path, SITE.url).href;

/** The same `@id` on every page, so search engines see one person and not one per page. */
const PERSON: JsonLd = {
  '@type': 'Person',
  '@id': absolute('/#person'),
  name: SITE.author,
  alternateName: SITE.title,
  url: absolute('/about/'),
  sameAs: SOCIAL_LINKS.map((link) => link.href),
};

/** Home page. Google takes the site name it shows in results from here. */
export function websiteJsonLd(): JsonLd {
  return {
    '@context': CONTEXT,
    '@type': 'WebSite',
    '@id': absolute('/#website'),
    name: SITE.title,
    alternateName: [SITE.author, new URL(SITE.url).hostname],
    url: absolute('/'),
    inLanguage: SITE.language,
    publisher: PERSON,
  };
}

/** About page. */
export function profileJsonLd(): JsonLd {
  return {
    '@context': CONTEXT,
    '@type': 'ProfilePage',
    url: absolute('/about/'),
    mainEntity: PERSON,
  };
}

/** Posts and daily notes. */
export function articleJsonLd(article: {
  readonly title: string;
  readonly description: string;
  readonly url: string;
  readonly published: Date;
  readonly updated?: Date;
}): JsonLd {
  return {
    '@context': CONTEXT,
    '@type': 'BlogPosting',
    headline: article.title,
    description: article.description,
    url: article.url,
    mainEntityOfPage: article.url,
    datePublished: formatRfc3339(article.published),
    dateModified: formatRfc3339(article.updated ?? article.published),
    image: absolute(SITE.ogImage),
    inLanguage: SITE.language,
    author: PERSON,
  };
}

/** `<` is escaped so that no text can close the script tag early. */
export function serializeJsonLd(data: JsonLd): string {
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}
