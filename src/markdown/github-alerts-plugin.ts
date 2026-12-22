import { defineHastPlugin, type HastNode } from 'satteri';

type HastElement = Extract<HastNode, { type: 'element' }>;
type HastChild = HastElement['children'][number];

const ALERT_LABELS: Readonly<Record<string, string>> = {
  NOTE: 'Note',
  TIP: 'Tip',
  IMPORTANT: 'Important',
  WARNING: 'Warning',
  CAUTION: 'Caution',
};

const ALERT_MARKER_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\r?\n|$)/i;

export function createGithubAlertsPlugin() {
  return defineHastPlugin({
    name: 'github-alerts',
    element: {
      filter: ['blockquote'],
      visit(node, ctx) {
        const firstElement = node.children.find(
          (child): child is HastElement => child.type === 'element',
        );
        if (firstElement?.tagName !== 'p') return;

        const firstChild = firstElement.children[0];
        if (firstChild?.type !== 'text') return;

        const match = ALERT_MARKER_RE.exec(firstChild.value);
        if (!match?.[1]) return;

        const key = match[1].toUpperCase();
        const label = ALERT_LABELS[key];
        if (!label) return;

        const kind = key.toLowerCase();
        const remainder = firstChild.value.slice(match[0].length);
        const nextParagraphChildren: HastChild[] = remainder
          ? [{ type: 'text', value: remainder }, ...firstElement.children.slice(1)]
          : firstElement.children.slice(1);

        const titleNode: HastElement = {
          type: 'element',
          tagName: 'p',
          properties: { className: ['markdown-alert-title'] },
          children: [{ type: 'text', value: label }],
        };

        const bodyNodes: HastChild[] = [titleNode];
        if (nextParagraphChildren.length > 0) {
          bodyNodes.push({
            type: 'element',
            tagName: 'p',
            properties: {},
            children: nextParagraphChildren,
          });
        }

        for (const child of node.children) {
          if (child === firstElement || (child.type === 'text' && child.value.trim() === '')) {
            continue;
          }
          bodyNodes.push(child);
        }

        const frontmatter = (
          ctx.data.astro as { frontmatter?: Record<string, unknown> } | undefined
        )?.frontmatter;
        if (frontmatter) {
          frontmatter.hasAlerts = true;
        }

        return {
          type: 'element',
          tagName: 'blockquote',
          properties: {
            className: ['markdown-alert', `markdown-alert-${kind}`],
            role: 'note',
          },
          children: bodyNodes,
        };
      },
    },
  });
}
