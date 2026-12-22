import { defineHastPlugin, type HastNode } from 'satteri';

type HastElement = Extract<HastNode, { type: 'element' }>;

interface ThemeStyle {
  color?: string;
  bg?: string;
  fontStyle?: string;
  fontWeight?: string;
  textDecoration?: string;
}

function parseShikiStyle(style: string): { light: ThemeStyle; dark: ThemeStyle } {
  const light: ThemeStyle = {};
  const dark: ThemeStyle = {};
  for (const part of style.split(';')) {
    const sep = part.indexOf(':');
    if (sep === -1) continue;
    const key = part.slice(0, sep).trim();
    const val = part.slice(sep + 1).trim();
    if (!val) continue;

    let target: ThemeStyle;
    let suffix: string;
    if (key.startsWith('--shiki-light')) {
      target = light;
      suffix = key.slice(13);
    } else if (key.startsWith('--shiki-dark')) {
      target = dark;
      suffix = key.slice(12);
    } else {
      continue;
    }

    switch (suffix) {
      case '':
        target.color = val.toLowerCase();
        break;
      case '-bg':
        target.bg = val.toLowerCase();
        break;
      case '-font-style':
        target.fontStyle = val;
        break;
      case '-font-weight':
        target.fontWeight = val;
        break;
      case '-text-decoration':
        target.textDecoration = val;
        break;
    }
  }
  return { light, dark };
}

function buildRuleDeclarations(style: ThemeStyle): string {
  const parts: string[] = [];
  if (style.color) parts.push(`color:${style.color}`);
  if (style.bg) parts.push(`background-color:${style.bg}`);
  if (style.fontStyle) parts.push(`font-style:${style.fontStyle}`);
  if (style.fontWeight) parts.push(`font-weight:${style.fontWeight}`);
  if (style.textDecoration) parts.push(`text-decoration:${style.textDecoration}`);
  return parts.join(';');
}

function isBaseOnly(style: ThemeStyle, baseColor?: string): boolean {
  return (
    style.color === baseColor &&
    !style.bg &&
    !style.fontStyle &&
    !style.fontWeight &&
    !style.textDecoration
  );
}

function hasClass(node: HastElement, name: string): boolean {
  const cls = node.properties?.className ?? node.properties?.class;
  if (Array.isArray(cls)) return cls.includes(name);
  if (typeof cls === 'string') return cls.split(/\s+/).includes(name);
  return false;
}

/**
 * Deduplicates Shiki's per-token inline `--shiki-*` styles into compact `.s0`, `.s1`, ... classes
 * emitted on `frontmatter.codeCss`, cutting HTML size and eliminating inline `style` attributes.
 */
export function createShikiCompactPlugin() {
  return () => {
    const baseLight: ThemeStyle = {};
    const baseDark: ThemeStyle = {};
    let hasCodeBlock = false;
    const tokenClasses = new Map<string, { cls: string; lightDecls: string; darkDecls: string }>();

    function getOrCreateTokenClass(light: ThemeStyle, dark: ThemeStyle): string | null {
      if (isBaseOnly(light, baseLight.color) && isBaseOnly(dark, baseDark.color)) {
        return null;
      }

      const lightDecls = buildRuleDeclarations(light);
      const darkDecls = buildRuleDeclarations(dark);
      if (!lightDecls && !darkDecls) return null;

      const key = `${lightDecls}|${darkDecls}`;
      const existing = tokenClasses.get(key);
      if (existing) return existing.cls;

      const cls = `s${tokenClasses.size}`;
      tokenClasses.set(key, { cls, lightDecls, darkDecls });
      return cls;
    }

    return defineHastPlugin({
      name: 'shiki-compact-classes',
      element: [
        {
          filter: ['pre'],
          visit(node, ctx) {
            if (!hasClass(node, 'astro-code')) return;
            hasCodeBlock = true;
            const style = node.properties?.style;
            if (typeof style === 'string' && style.includes('--shiki-')) {
              const { light, dark } = parseShikiStyle(style);
              baseLight.color ??= light.color;
              baseLight.bg ??= light.bg;
              baseDark.color ??= dark.color;
              baseDark.bg ??= dark.bg;
              ctx.setProperty(node, 'style', null);
            }
          },
        },
        {
          filter: ['span'],
          visit(node, ctx) {
            const style = node.properties?.style;
            if (typeof style !== 'string' || !style.includes('--shiki-')) return;

            const { light, dark } = parseShikiStyle(style);
            const cls = getOrCreateTokenClass(light, dark);
            ctx.setProperty(node, 'style', null);
            if (!cls) return;

            const existing = node.properties?.className;
            const classes = Array.isArray(existing) ? [...existing.map(String), cls] : [cls];
            ctx.setProperty(node, 'className', classes);
          },
        },
      ],
      after(_root, ctx) {
        if (!hasCodeBlock) return;

        const lightRules: string[] = [];
        const darkRules: string[] = [];

        const baseLightDecls = buildRuleDeclarations(baseLight);
        const baseDarkDecls = buildRuleDeclarations(baseDark);
        if (baseLightDecls) {
          lightRules.push(
            `pre.astro-code{${baseLightDecls};padding:20px;font-size:.875rem;line-height:1.5;overflow-x:auto;border-radius:6px;margin-block:1.25rem}`,
          );
        }
        if (baseDarkDecls) {
          darkRules.push(`pre.astro-code{${baseDarkDecls}}`);
        }

        for (const { cls, lightDecls, darkDecls } of tokenClasses.values()) {
          if (lightDecls) lightRules.push(`.astro-code .${cls}{${lightDecls}}`);
          if (darkDecls) darkRules.push(`.astro-code .${cls}{${darkDecls}}`);
        }

        const css =
          lightRules.join('') +
          (darkRules.length > 0 ? `@media (prefers-color-scheme:dark){${darkRules.join('')}}` : '');

        const frontmatter = (
          ctx.data.astro as { frontmatter?: Record<string, unknown> } | undefined
        )?.frontmatter;
        if (frontmatter) {
          frontmatter.codeCss = css;
        }
      },
    });
  };
}
