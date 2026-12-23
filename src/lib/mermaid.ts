import { type RenderOptions, render, type TextMeasurer } from 'pele';

const FONT_FAMILY = "'JetBrains Mono', monospace";
const SUB_SUP_SCALE = 1 / 1.2;
const SUB_OR_SUP_MASK = 8 | 16;

// The colours of src/styles/diagrams.css, for standalone SVGs (e.g. Atom feed). A test keeps them the same.
const PELE_THEME_CSS = [
  'svg.pele{',
  '--pele-bg:#f6f1e4;',
  '--pele-fg:#1c2b33;',
  '--pele-muted:#55656a;',
  '--pele-line:#55656a;',
  '--pele-surface:#ebe4d2;',
  '--pele-surface-alt:#dfd6bf;',
  '--pele-border:#b3a78f;',
  '--pele-accent:#175a6c;',
  '--pele-error:#b03220;',
  '--pele-critical:#b03220;',
  '--pele-fg-on-light:#1c2b33;',
  '--pele-fg-on-dark:#fdf4e2;',
  '--pele-series-1:#175a6c;',
  '--pele-series-2:#2f6330;',
  '--pele-series-3:#8a5310;',
  '--pele-series-4:#74406a;',
  '--pele-series-5:#b03220;',
  '--pele-series-6:#47775d;',
  '--pele-series-7:#a03416;',
  '--pele-series-8:#55656a;',
  '}',
  '@media (prefers-color-scheme:dark){svg.pele{',
  '--pele-bg:#0f1c38;',
  '--pele-fg:#e9f2ff;',
  '--pele-muted:#8da1c2;',
  '--pele-line:#8da1c2;',
  '--pele-surface:#1a2947;',
  '--pele-surface-alt:#23375c;',
  '--pele-border:#4a5f80;',
  '--pele-accent:#ffb054;',
  '--pele-error:#ff8a6b;',
  '--pele-critical:#ff8a6b;',
  '--pele-fg-on-light:#0f1c38;',
  '--pele-fg-on-dark:#e9f2ff;',
  '--pele-series-1:#8fc0cc;',
  '--pele-series-2:#a4cf5a;',
  '--pele-series-3:#ffb15a;',
  '--pele-series-4:#c3a5d6;',
  '--pele-series-5:#ff8a6b;',
  '--pele-series-6:#7ba48f;',
  '--pele-series-7:#f3a5b4;',
  '--pele-series-8:#8da1c2;',
  '}}',
].join('');

function isZeroWidthCodePoint(cp: number): boolean {
  return (
    cp === 0x00ad ||
    cp === 0xfeff ||
    (cp >= 0x0300 && cp <= 0x036f) ||
    (cp >= 0x200b && cp <= 0x200f) ||
    (cp >= 0xfe00 && cp <= 0xfe0f)
  );
}

function isWideCodePoint(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    cp >= 0x1f300
  );
}

/**
 * Headless monospace TextMeasurer matching JetBrains Mono proportions so Pele
 * sizes diagram boxes accurately in Node without Canvas.
 */
export function createMonoMeasurer(): TextMeasurer {
  return {
    width(text: string, size: number, style = 0): number {
      const effectiveSize = style & SUB_OR_SUP_MASK ? size * SUB_SUP_SCALE : size;
      let units = 0;
      for (const ch of text) {
        const cp = ch.codePointAt(0);
        if (cp === undefined || cp < 32 || isZeroWidthCodePoint(cp)) {
          continue;
        }
        units += isWideCodePoint(cp) ? 1.2 : 0.6;
      }
      return units * effectiveSize;
    },
  };
}

function injectThemeStyle(svg: string): string {
  const match = /^<svg\b[^>]*>/.exec(svg);
  if (!match) {
    throw new Error('Rendered output did not start with an <svg> element.');
  }
  return `${match[0]}<style>${PELE_THEME_CSS}</style>${svg.slice(match[0].length)}`;
}

export interface MermaidRenderOptions extends Omit<RenderOptions, 'measurer'> {
  /** Embed `<style>` inside the SVG for standalone usage (feeds, `<img>`). Default: `false`. */
  standalone?: boolean;
}

export function renderMermaidSvg(source: string, options: MermaidRenderOptions = {}): string {
  if (source.trim() === '') {
    throw new Error('Mermaid diagram source is empty.');
  }
  const { standalone = false, ...peleOptions } = options;
  const { svg } = render(source, {
    fontFamily: FONT_FAMILY,
    fontFamilyMono: FONT_FAMILY,
    measurer: createMonoMeasurer(),
    ...peleOptions,
  });
  return standalone ? injectThemeStyle(svg) : svg;
}
