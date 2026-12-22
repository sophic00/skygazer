import { defineHastPlugin } from 'satteri';
import { SITE } from '../site.config.ts';

const SITE_HOST = new URL(SITE.url).host.toLowerCase();

function isExternalHttpUrl(href: string): boolean {
  if (!href.startsWith('http://') && !href.startsWith('https://')) {
    return false;
  }
  try {
    return new URL(href).host.toLowerCase() !== SITE_HOST;
  } catch {
    return false;
  }
}

export function createExternalLinksAndImagesPlugin() {
  return defineHastPlugin({
    name: 'external-links-and-images',
    element: [
      {
        filter: ['a'],
        visit(node, ctx) {
          const href = node.properties?.href;
          if (typeof href !== 'string' || !isExternalHttpUrl(href)) return;

          ctx.setProperty(node, 'target', '_blank');
          const existingRel = node.properties?.rel;
          const relTokens = new Set(Array.isArray(existingRel) ? existingRel.map(String) : []);
          relTokens.add('noopener');
          relTokens.add('noreferrer');
          relTokens.add('external');
          ctx.setProperty(node, 'rel', Array.from(relTokens));
        },
      },
      {
        filter: ['img'],
        visit(node, ctx) {
          if (node.properties?.loading === undefined) {
            ctx.setProperty(node, 'loading', 'lazy');
          }
          if (node.properties?.decoding === undefined) {
            ctx.setProperty(node, 'decoding', 'async');
          }
        },
      },
    ],
  });
}
