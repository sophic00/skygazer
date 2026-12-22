import { satteri } from '@astrojs/markdown-satteri';
import { defineConfig, fontProviders } from 'astro/config';
import { createExternalLinksAndImagesPlugin } from './src/markdown/external-links-plugin.ts';
import { createGithubAlertsPlugin } from './src/markdown/github-alerts-plugin.ts';
import { createMermaidPlugin } from './src/markdown/mermaid-plugin.ts';
import { createShikiCompactPlugin } from './src/markdown/shiki-compact-plugin.ts';
import { createSidenotesPlugin } from './src/markdown/sidenotes-plugin.ts';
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
  fonts: [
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
        light: 'catppuccin-latte',
        dark: 'catppuccin-mocha',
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
        createSidenotesPlugin(),
      ],
    }),
  },
});
