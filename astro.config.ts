import { satteri } from '@astrojs/markdown-satteri';
import { defineConfig, fontProviders } from 'astro/config';
import { createExternalLinksAndImagesPlugin } from './src/markdown/external-links-plugin.ts';
import { createGithubAlertsPlugin } from './src/markdown/github-alerts-plugin.ts';
import { createMermaidPlugin } from './src/markdown/mermaid-plugin.ts';
import { RIVER_DAY, RIVER_NIGHT } from './src/markdown/river-code-themes.ts';
import { createShikiCompactPlugin } from './src/markdown/shiki-compact-plugin.ts';
import { createSidenotesPlugin } from './src/markdown/sidenotes-plugin.ts';
import { createTablesPlugin } from './src/markdown/tables-plugin.ts';
import { SITE } from './src/site.config.ts';

export default defineConfig({
  site: SITE.url,
  output: 'static',
  trailingSlash: 'always',
  compressHTML: true,
  build: {
    format: 'directory',
    inlineStylesheets: 'always',
  },
  // The Content-Security-Policy in public/_headers only allows scripts from files, never inline.
  vite: { build: { assetsInlineLimit: 0 } },
  server: {
    allowedHosts: ['bob.shrimp-fujita.ts.net'],
  },
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Alegreya',
      cssVariable: '--font-serif',
      fallbacks: ['serif'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/alegreya-latin.woff2'],
            weight: '400 900',
            style: 'normal',
            display: 'swap',
          },
          {
            src: ['./src/assets/fonts/alegreya-latin-italic.woff2'],
            weight: '400 900',
            style: 'italic',
            display: 'swap',
          },
        ],
      },
    },
    {
      // The characters the river is painted with.
      provider: fontProviders.local(),
      name: 'Overpass Mono',
      cssVariable: '--font-glyph',
      fallbacks: ['monospace'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/overpass-mono-latin.woff2'],
            weight: '300 700',
            style: 'normal',
            display: 'swap',
          },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: 'JetBrains Mono',
      cssVariable: '--font-mono',
      fallbacks: ['monospace'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/jetbrains-mono-regular.woff2'],
            weight: '400',
            style: 'normal',
            display: 'swap',
          },
          {
            src: ['./src/assets/fonts/jetbrains-mono-italic.woff2'],
            weight: '400',
            style: 'italic',
            display: 'swap',
          },
          {
            src: ['./src/assets/fonts/jetbrains-mono-bold.woff2'],
            weight: '700',
            style: 'normal',
            display: 'swap',
          },
          {
            src: ['./src/assets/fonts/jetbrains-mono-bold-italic.woff2'],
            weight: '700',
            style: 'italic',
            display: 'swap',
          },
        ],
      },
    },
  ],
  markdown: {
    syntaxHighlight: {
      type: 'shiki',
      excludeLangs: ['mermaid'],
    },
    shikiConfig: {
      themes: {
        light: RIVER_DAY,
        dark: RIVER_NIGHT,
      },
      defaultColor: false,
    },
    processor: satteri({
      features: {
        gfm: {
          footnotes: {
            clobberPrefix: '',
          },
        },
        smartPunctuation: true,
      },
      mdastPlugins: [createMermaidPlugin()],
      hastPlugins: [
        createShikiCompactPlugin(),
        createGithubAlertsPlugin(),
        createExternalLinksAndImagesPlugin(),
        createTablesPlugin(),
        createSidenotesPlugin(),
      ],
    }),
  },
});
