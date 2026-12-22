import { defineHastPlugin, type HastNode } from 'satteri';

type HastElement = Extract<HastNode, { type: 'element' }>;
type HastChild = HastElement['children'][number];

function isElement(node: HastChild | undefined): node is HastElement {
  return node?.type === 'element';
}

function cloneWithoutIds(props: HastElement['properties']): HastElement['properties'] {
  if (!props) return {};
  const next: HastElement['properties'] = {};
  for (const [key, value] of Object.entries(props)) {
    if (key === 'id') continue;
    next[key] = Array.isArray(value) ? [...value] : value;
  }
  return next;
}

// Convert block-level footnote children to inline spans so `<span class="sidenote">` stays valid HTML5 inside `<p>`.
function toInlineSidenoteChildren(nodes: readonly HastChild[]): HastChild[] {
  const out: HastChild[] = [];

  for (const child of nodes) {
    if (child.type === 'text') {
      out.push({ type: 'text', value: child.value });
      continue;
    }

    if (child.type !== 'element') continue;
    if (child.tagName === 'a' && child.properties && 'dataFootnoteBackref' in child.properties) {
      const prev = out[out.length - 1];
      if (prev?.type === 'text') {
        const trimmed = prev.value.trimEnd();
        if (trimmed) {
          out[out.length - 1] = { type: 'text', value: trimmed };
        } else {
          out.pop();
        }
      }
      continue;
    }

    const convertedChildren = toInlineSidenoteChildren(child.children);

    switch (child.tagName) {
      case 'p': {
        if (convertedChildren.length > 0) {
          out.push({
            type: 'element',
            tagName: 'span',
            properties: { className: ['sidenote-paragraph'] },
            children: convertedChildren,
          });
        }
        break;
      }
      case 'ul':
      case 'ol': {
        const modifier =
          child.tagName === 'ol' ? 'sidenote-list--ordered' : 'sidenote-list--unordered';
        const listItems = convertedChildren.filter(
          (item) => !(item.type === 'text' && item.value.trim() === ''),
        );
        out.push({
          type: 'element',
          tagName: 'span',
          properties: { className: ['sidenote-list', modifier] },
          children: listItems,
        });
        break;
      }
      case 'li': {
        out.push({
          type: 'element',
          tagName: 'span',
          properties: { className: ['sidenote-list-item'] },
          children: convertedChildren,
        });
        break;
      }
      case 'blockquote': {
        out.push({
          type: 'element',
          tagName: 'span',
          properties: { className: ['sidenote-blockquote'] },
          children: convertedChildren,
        });
        break;
      }
      default: {
        out.push({
          type: 'element',
          tagName: child.tagName,
          properties: cloneWithoutIds(child.properties),
          children: convertedChildren,
        });
        break;
      }
    }
  }

  return out;
}

/**
 * Inserts build-time Tufte margin sidenotes next to each footnote reference while keeping
 * `<section class="footnotes">` intact for narrow viewports and print.
 */
export function createSidenotesPlugin() {
  return () => {
    const refs: Array<{ sup: HastElement; link: HastElement; targetId: string }> = [];
    const definitions = new Map<string, HastElement>();

    return defineHastPlugin({
      name: 'build-time-sidenotes',
      element: [
        {
          filter: ['sup'],
          visit(node) {
            const link = node.children.find(
              (child): child is HastElement =>
                isElement(child) &&
                child.tagName === 'a' &&
                Boolean(child.properties && 'dataFootnoteRef' in child.properties),
            );
            if (!link) return;
            const href = link.properties?.href;
            if (typeof href !== 'string' || !href.startsWith('#')) return;
            refs.push({ sup: node, link, targetId: href.slice(1) });
          },
        },
        {
          filter: ['li'],
          visit(node) {
            const id = node.properties?.id;
            if (typeof id === 'string' && id.startsWith('fn-')) {
              definitions.set(id, node);
            }
          },
        },
      ],
      after(_root, ctx) {
        if (refs.length === 0) return;

        let createdCount = 0;
        for (const { sup, link, targetId } of refs) {
          const def = definitions.get(targetId);
          if (!def) continue;

          createdCount += 1;
          const refNumber = ctx.textContent(link).trim() || String(createdCount);
          const sidenoteId = `sidenote-${createdCount}`;

          ctx.setProperty(sup, 'className', ['footnote-reference']);
          ctx.setProperty(link, 'ariaDescribedBy', [sidenoteId]);

          const contentChildren = toInlineSidenoteChildren(def.children).filter(
            (child) => !(child.type === 'text' && child.value.trim() === ''),
          );
          const numberSpan: HastElement = {
            type: 'element',
            tagName: 'span',
            properties: { className: ['sidenote-number'] },
            children: [{ type: 'text', value: `${refNumber}.` }],
          };

          // Place the number inside the first sidenote paragraph when present so
          // the label stays inline with the first sentence (matching Tufte layout).
          const firstChild = contentChildren[0];
          let sidenoteChildren: HastChild[];
          if (
            isElement(firstChild) &&
            firstChild.tagName === 'span' &&
            Array.isArray(firstChild.properties?.className) &&
            firstChild.properties.className.includes('sidenote-paragraph')
          ) {
            const firstWithNumber: HastElement = {
              ...firstChild,
              children: [numberSpan, { type: 'text', value: ' ' }, ...firstChild.children],
            };
            sidenoteChildren = [firstWithNumber, ...contentChildren.slice(1)];
          } else {
            sidenoteChildren = [numberSpan, { type: 'text', value: ' ' }, ...contentChildren];
          }

          const sidenote: HastElement = {
            type: 'element',
            tagName: 'span',
            properties: {
              className: ['sidenote'],
              role: 'note',
              id: sidenoteId,
              ariaLabel: `Sidenote ${refNumber}`,
            },
            children: sidenoteChildren,
          };

          ctx.insertAfter(sup, sidenote);
        }

        if (createdCount > 0) {
          const frontmatter = (
            ctx.data.astro as { frontmatter?: Record<string, unknown> } | undefined
          )?.frontmatter;
          if (frontmatter) {
            frontmatter.hasFootnotes = true;
          }
        }
      },
    });
  };
}
