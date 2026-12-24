import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import { createSatteriMarkdownProcessor } from '@astrojs/markdown-satteri';
import { markdownToHtml } from 'satteri';

import { createMonoMeasurer, renderMermaidSvg } from '../src/lib/mermaid.ts';
import { createExternalLinksAndImagesPlugin } from '../src/markdown/external-links-plugin.ts';
import { createGithubAlertsPlugin } from '../src/markdown/github-alerts-plugin.ts';
import { createMermaidPlugin } from '../src/markdown/mermaid-plugin.ts';
import { createShikiCompactPlugin } from '../src/markdown/shiki-compact-plugin.ts';
import { createSidenotesPlugin } from '../src/markdown/sidenotes-plugin.ts';
import { createTablesPlugin } from '../src/markdown/tables-plugin.ts';

function compileMarkdown(source: string) {
  const astro = { frontmatter: {} as Record<string, unknown> };
  const result = markdownToHtml(source, {
    features: {
      gfm: { footnotes: { clobberPrefix: '' } },
      smartPunctuation: true,
    },
    data: { astro },
    mdastPlugins: [createMermaidPlugin()],
    hastPlugins: [
      createGithubAlertsPlugin(),
      createExternalLinksAndImagesPlugin(),
      createTablesPlugin(),
      createSidenotesPlugin(),
    ],
  });
  return { html: result.html, frontmatter: astro.frontmatter };
}

describe('Pele Mermaid renderer', () => {
  it('measures monospace ASCII, combining marks, wide glyphs, and sub/sup', () => {
    const measurer = createMonoMeasurer();
    assert.equal(measurer.width('abcd', 10, 0), 24);
    assert.equal(measurer.width('e\u0301', 10, 0), 6);
    assert.equal(measurer.width('漢字', 10, 0), 24);
    assert.ok(Math.abs(measurer.width('ab', 12, 8) - 12) < 1e-9);
  });

  it('renders inline and standalone themed SVGs and rejects invalid Mermaid syntax', () => {
    const inlineSvg = renderMermaidSvg('flowchart LR\n  A[Client] --> B[Server]');
    assert.match(inlineSvg, /^<svg\b[^>]*class="pele pele-flowchart"/);
    assert.doesNotMatch(inlineSvg, /<style>svg\.pele\{/);

    const standaloneSvg = renderMermaidSvg('flowchart LR\n  A[Client] --> B[Server]', {
      standalone: true,
    });
    assert.match(
      standaloneSvg,
      /<style>svg\.pele\{--pele-bg:#.*@media \(prefers-color-scheme:dark\)\{svg\.pele\{--pele-bg:#/,
    );

    assert.throws(() => renderMermaidSvg('   \n'), /empty/i);
    assert.throws(() => renderMermaidSvg('not a valid diagram type ???'));
  });

  it('uses the same diagram colours in the feed as on the page', () => {
    const colours = (css: string) =>
      css
        .split('@media')
        .map((theme) =>
          Object.fromEntries(
            [...theme.matchAll(/(--pele-[\w-]+):\s*(#[0-9a-f]+)/g)].map((m) => [m[1], m[2]]),
          ),
        );
    const page = fs.readFileSync(new URL('../src/styles/diagrams.css', import.meta.url), 'utf8');
    const feed = renderMermaidSvg('flowchart LR\n  A --> B', { standalone: true });
    const style = /<style>(svg\.pele\{--pele-bg.*?)<\/style>/s.exec(feed)?.[1] ?? '';
    assert.equal(Object.keys(colours(page)[0] ?? {}).length, 20);
    assert.deepEqual(colours(style), colours(page));
  });

  it('compiles fenced mermaid blocks at build time and flags frontmatter.hasDiagrams', () => {
    const { html, frontmatter } = compileMarkdown(
      '```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```',
    );
    assert.equal(frontmatter.hasDiagrams, true);
    assert.match(html, /<figure class="diagram"><svg\b[^>]*class="pele pele-flowchart"/);
  });
});

describe('Build-time sidenotes plugin', () => {
  it('generates valid inline sidenotes at build time while preserving bottom footnotes', () => {
    const md = [
      'First note[^1] and multi-paragraph[^2] and list[^3].',
      '',
      '[^1]: Simple [external](https://example.com) note.',
      '',
      '[^2]: First paragraph.',
      '',
      '    Second paragraph.',
      '',
      '[^3]: Intro line.',
      '',
      '    - Item A',
      '    - Item B',
    ].join('\n');

    const { html, frontmatter } = compileMarkdown(md);
    assert.equal(frontmatter.hasFootnotes, true);

    assert.match(
      html,
      /<sup class="footnote-reference"><a href="#fn-1" id="fnref-1" data-footnote-ref aria-describedby="sidenote-1">1<\/a><\/sup><span class="sidenote" role="note" id="sidenote-1" aria-label="Sidenote 1">/,
    );

    const sidenote1 =
      /<span class="sidenote"[^>]*id="sidenote-1"[^>]*>.*?<\/span>(?=\s+and)/.exec(html)?.[0] ?? '';
    assert.match(sidenote1, /target="_blank"/);
    assert.doesNotMatch(sidenote1, /data-footnote-backref/);

    assert.match(
      html,
      /<span class="sidenote-paragraph"><span class="sidenote-number">2\.<\/span> First paragraph\.<\/span><span class="sidenote-paragraph">Second paragraph\.<\/span>/,
    );
    assert.match(
      html,
      /<span class="sidenote-list sidenote-list--unordered"><span class="sidenote-list-item">Item A<\/span>/,
    );

    assert.match(html, /<section data-footnotes class="footnotes">/);
    assert.match(html, /<li id="fn-1">/);
  });

  it('does not set hasFootnotes on documents without footnotes', () => {
    const { frontmatter } = compileMarkdown('Just a normal paragraph.');
    assert.equal(frontmatter.hasFootnotes, undefined);
  });
});

describe('External links, images, and GitHub alerts plugins', () => {
  it('adds target=_blank only to external links and lazy/async to images', () => {
    const md = [
      '[External](https://example.com/page)',
      '[Same Origin](https://sophic.dev/posts/)',
      '[Relative](/privacy/)',
      '![Diagram](/diagram.svg)',
    ].join('\n\n');

    const { html } = compileMarkdown(md);
    assert.match(
      html,
      /<a href="https:\/\/example\.com\/page" target="_blank" rel="noopener noreferrer external">External<\/a>/,
    );
    assert.match(html, /<a href="https:\/\/sophic\.dev\/posts\/">Same Origin<\/a>/);
    assert.match(html, /<a href="\/privacy\/">Relative<\/a>/);
    assert.match(html, /<img src="\/diagram\.svg" alt="Diagram" loading="lazy" decoding="async"/);
  });

  it('lets the keyboard scroll a wide table and keeps its column alignment', () => {
    const { html } = compileMarkdown('| Name | ns/op |\n| --- | ---: |\n| std | 0.94 |');
    assert.match(html, /<table tabindex="0">/);
    assert.match(html, /<td style="text-align: right">0\.94<\/td>/);
  });

  it('transforms GitHub alerts and leaves normal blockquotes untouched', () => {
    const md = ['> [!WARNING]', '> Watch out for integer overflow.', '', '> Regular quote.'].join(
      '\n',
    );

    const { html, frontmatter } = compileMarkdown(md);
    assert.equal(frontmatter.hasAlerts, true);
    assert.match(
      html,
      /<blockquote class="markdown-alert markdown-alert-warning" role="note"><p class="markdown-alert-title">Warning<\/p><p>Watch out for integer overflow\.<\/p><\/blockquote>/,
    );
    assert.match(html, /<blockquote>\s*<p>Regular quote\.<\/p>\s*<\/blockquote>/);
  });
});

describe('Shiki compact class compressor', () => {
  it('deduplicates repeated inline Shiki styles into compact classes and page CSS', async () => {
    const processor = await createSatteriMarkdownProcessor({
      syntaxHighlight: { type: 'shiki', excludeLangs: ['mermaid'] },
      shikiConfig: {
        themes: { light: 'catppuccin-latte', dark: 'catppuccin-mocha' },
        defaultColor: false,
      },
      hastPlugins: [createShikiCompactPlugin()],
    });

    const rendered = await processor.render(
      '```go\nfunc add(a int, b int) int { return a + b }\n```',
    );

    assert.doesNotMatch(rendered.code, /--shiki-/);
    assert.match(rendered.code, /<pre class="astro-code/);
    assert.match(rendered.code, /class="s0"/);
    const css = String(rendered.metadata.frontmatter.codeCss ?? '');
    assert.match(css, /pre\.astro-code\{color:#4c4f69;background-color:#eff1f5;/);
    assert.match(css, /\.astro-code \.s0\{/);
    assert.match(
      css,
      /@media \(prefers-color-scheme:dark\)\{pre\.astro-code\{color:#cdd6f4;background-color:#1e1e2e\}/,
    );
  });
});
