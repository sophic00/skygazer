import { defineHastPlugin, markdownToHtml } from 'satteri';
import { createExternalLinksAndImagesPlugin } from '../markdown/external-links-plugin.ts';
import { createGithubAlertsPlugin } from '../markdown/github-alerts-plugin.ts';
import { createMermaidPlugin } from '../markdown/mermaid-plugin.ts';
import { SITE } from '../site.config.ts';
import { formatRfc3339 } from './format.ts';

export interface AtomFeedMeta {
  readonly title?: string;
  readonly subtitle?: string;
  readonly feedPath?: string;
  readonly alternatePath?: string;
}

export interface AtomEntryInput {
  readonly title: string;
  readonly description?: string;
  readonly url: string;
  readonly date: Date;
  readonly updated?: Date;
  readonly markdownBody: string;
  /** Where the body's own images are on the site, by the path the Markdown uses (`./photo.png`). */
  readonly images: ReadonlyMap<string, string>;
  readonly footerHtml?: string;
}

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function createBuiltImagesPlugin(images: ReadonlyMap<string, string>) {
  return defineHastPlugin({
    name: 'built-images',
    element: {
      filter: ['img'],
      visit(node, ctx) {
        const src = node.properties?.src;
        const built = typeof src === 'string' ? images.get(decodeURI(src)) : undefined;
        if (built) ctx.setProperty(node, 'src', built);
      },
    },
  });
}

// Omit desktop inline sidenotes and inline Pele's theme CSS because feed readers lack page CSS.
function renderMarkdownForFeed({ markdownBody, images }: AtomEntryInput): string {
  return markdownToHtml(markdownBody, {
    features: {
      gfm: { footnotes: { clobberPrefix: '' } },
      smartPunctuation: true,
    },
    mdastPlugins: [createMermaidPlugin({ standalone: true })],
    hastPlugins: [
      createGithubAlertsPlugin(),
      createExternalLinksAndImagesPlugin(),
      createBuiltImagesPlugin(images),
    ],
  }).html;
}

export function buildAtomXml(entries: readonly AtomEntryInput[], meta?: AtomFeedMeta): string {
  const feedTitle = meta?.title ?? SITE.title;
  const feedSubtitle = meta?.subtitle ?? SITE.description;
  const feedUrl = new URL(meta?.feedPath ?? SITE.feed, SITE.url).href;
  const siteUrl = new URL(meta?.alternatePath ?? '/', SITE.url).href;

  const latestTimestamp = entries.reduce<Date | null>((latest, entry) => {
    const candidate = entry.updated ?? entry.date;
    if (!latest || candidate.getTime() > latest.getTime()) return candidate;
    return latest;
  }, null);

  const updatedStr = latestTimestamp ? formatRfc3339(latestTimestamp) : '1970-01-01T00:00:00+00:00';

  const renderedEntries = entries
    .map((entry) => {
      const published = formatRfc3339(entry.date);
      const updated = formatRfc3339(entry.updated ?? entry.date);
      const bodyHtml = renderMarkdownForFeed(entry);
      const htmlContent = entry.footerHtml ? `${bodyHtml}\n${entry.footerHtml}` : bodyHtml;
      const lines = [
        `  <entry xml:lang="${escapeXml(SITE.language)}">`,
        `    <title>${escapeXml(entry.title)}</title>`,
        `    <link href="${escapeXml(entry.url)}" rel="alternate" type="text/html"/>`,
        `    <id>${escapeXml(entry.url)}</id>`,
        `    <published>${published}</published>`,
        `    <updated>${updated}</updated>`,
      ];
      if (entry.description) {
        lines.push(`    <summary>${escapeXml(entry.description)}</summary>`);
      }
      lines.push(
        `    <content type="html" xml:base="${escapeXml(entry.url)}">${escapeXml(htmlContent)}</content>`,
        '  </entry>',
      );
      return lines.join('\n');
    })
    .join('\n');

  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${escapeXml(SITE.language)}">`,
    `  <title>${escapeXml(feedTitle)}</title>`,
    `  <subtitle>${escapeXml(feedSubtitle)}</subtitle>`,
    `  <link href="${escapeXml(feedUrl)}" rel="self" type="application/atom+xml"/>`,
    `  <link href="${escapeXml(siteUrl)}" rel="alternate" type="text/html"/>`,
    '  <generator uri="https://astro.build/">Astro</generator>',
    `  <author><name>${escapeXml(SITE.author)}</name></author>`,
    `  <updated>${updatedStr}</updated>`,
    `  <id>${escapeXml(feedUrl)}</id>`,
  ];
  if (renderedEntries) {
    lines.push(renderedEntries);
  }
  lines.push('</feed>', '');
  return lines.join('\n');
}
