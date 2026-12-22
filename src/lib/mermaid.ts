import { type RenderOptions, render, type TextMeasurer } from 'pele';

const FONT_FAMILY = "'JetBrains Mono', monospace";
const SUB_SUP_SCALE = 1 / 1.2;
const SUB_OR_SUP_MASK = 8 | 16;

// Keep in sync with src/styles/diagrams.css for standalone SVGs (e.g. Atom feed).
const PELE_THEME_CSS = [
  'svg.pele{',
  '--pele-bg:#fff;',
  '--pele-fg:#444;',
  '--pele-muted:#595959;',
  '--pele-line:#595959;',
  '--pele-surface:#f2f2f2;',
  '--pele-surface-alt:#e6e6e6;',
  '--pele-border:#b8b8b8;',
  '--pele-accent:#3273dc;',
  '--pele-error:#c62828;',
  '--pele-critical:#c62828;',
  '--pele-fg-on-light:#222;',
  '--pele-fg-on-dark:#fff;',
  '--pele-series-1:#3273dc;',
  '--pele-series-2:#2f855a;',
  '--pele-series-3:#b7791f;',
  '--pele-series-4:#8b6fcb;',
  '--pele-series-5:#c62828;',
  '--pele-series-6:#0e7490;',
  '--pele-series-7:#be185d;',
  '--pele-series-8:#595959;',
  '}',
  '@media (prefers-color-scheme:dark){svg.pele{',
  '--pele-bg:#11131a;',
  '--pele-fg:#ddd;',
  '--pele-muted:#a0a8b8;',
  '--pele-line:#a0a8b8;',
  '--pele-surface:#1b1e29;',
  '--pele-surface-alt:#252938;',
  '--pele-border:#3d4357;',
  '--pele-accent:#8cc2dd;',
  '--pele-error:#f87171;',
  '--pele-critical:#f87171;',
  '--pele-fg-on-light:#11131a;',
  '--pele-fg-on-dark:#eee;',
  '--pele-series-1:#8cc2dd;',
  '--pele-series-2:#68d391;',
  '--pele-series-3:#f6ad55;',
  '--pele-series-4:#b794f4;',
  '--pele-series-5:#f87171;',
  '--pele-series-6:#4fd1c5;',
  '--pele-series-7:#f687b3;',
  '--pele-series-8:#a0a8b8;',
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
