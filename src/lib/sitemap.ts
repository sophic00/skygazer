import { escapeXml } from './atom.ts';
import { formatIsoDate } from './format.ts';

export interface SitemapEntry {
  readonly url: string;
  readonly lastmod?: Date | string;
}

export function buildSitemapXml(entries: readonly SitemapEntry[]): string {
  const urls = entries
    .map((entry) => {
      const lastmod = entry.lastmod ? formatIsoDate(entry.lastmod) : '';
      const lines = ['  <url>', `    <loc>${escapeXml(entry.url)}</loc>`];
      if (lastmod) {
        lines.push(`    <lastmod>${lastmod}</lastmod>`);
      }
      lines.push('  </url>');
      return lines.join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    '</urlset>',
    '',
  ].join('\n');
}
