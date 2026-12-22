import { defineMdastPlugin } from 'satteri';
import { renderMermaidSvg } from '../lib/mermaid.ts';

export function createMermaidPlugin(options: { standalone?: boolean } = {}) {
  const standalone = options.standalone ?? false;

  return defineMdastPlugin({
    name: 'pele-mermaid',
    code(node, ctx) {
      if (node.lang?.toLowerCase() !== 'mermaid') return;

      const svg = renderMermaidSvg(node.value, { standalone });
      const frontmatter = (ctx.data.astro as { frontmatter?: Record<string, unknown> } | undefined)
        ?.frontmatter;
      if (frontmatter) {
        frontmatter.hasDiagrams = true;
      }

      return {
        type: 'html',
        value: `<figure class="diagram">${svg}</figure>`,
      };
    },
  });
}
