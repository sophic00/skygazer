import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { render } from 'pele';

const FONT_FAMILY = "'JetBrains Mono', monospace";
const SUB_SUP_SCALE = 1 / 1.2;
const SUB_OR_SUP_MASK = 8 | 16;

// Matches templates/styles/variables.css.html for light and dark schemes so
// standalone SVGs loaded via <img> adapt automatically to prefers-color-scheme.
const THEME_STYLE = [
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

function isZeroWidthCodePoint(cp) {
  return (
    cp === 0x00ad ||
    cp === 0xfeff ||
    (cp >= 0x0300 && cp <= 0x036f) ||
    (cp >= 0x200b && cp <= 0x200f) ||
    (cp >= 0xfe00 && cp <= 0xfe0f)
  );
}

function isWideCodePoint(cp) {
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
 * Creates a monospace TextMeasurer so Pele sizes diagram boxes accurately in
 * headless Node without Canvas, matching JetBrains Mono / monospace glyphs.
 */
export function createMonoMeasurer() {
  return {
    width(text, size, style = 0) {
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

/**
 * Injects the site's light and dark theme variables right after the opening
 * <svg> tag so standalone SVGs in <img> tags adapt to prefers-color-scheme.
 */
export function injectThemeStyle(svg) {
  const match = /^<svg\b[^>]*>/.exec(svg);
  if (!match) {
    throw new Error('Rendered output did not start with an <svg> element.');
  }
  return `${match[0]}<style>${THEME_STYLE}</style>${svg.slice(match[0].length)}`;
}

/**
 * Renders Mermaid diagram source via Pele into a standalone themed SVG string.
 */
export function renderMermaidSvg(source, options = {}) {
  if (typeof source !== 'string' || source.trim() === '') {
    throw new Error('Diagram source is empty.');
  }
  const { svg } = render(source, {
    fontFamily: FONT_FAMILY,
    fontFamilyMono: FONT_FAMILY,
    measurer: createMonoMeasurer(),
    ...options,
  });
  return `${injectThemeStyle(svg)}\n`;
}

function collectMmdFiles(dirPath, results) {
  if (!fs.existsSync(dirPath)) {
    return;
  }
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectMmdFiles(fullPath, results);
    } else if (entry.isFile() && entry.name.endsWith('.mmd')) {
      results.push(fullPath);
    }
  }
}

/**
 * Maps a .mmd source path to its generated .svg destination:
 * - diagrams/<rel>.mmd -> static/diagrams/<rel>.svg
 * - anywhere else (e.g. content/posts/<slug>/<name>.mmd) -> sibling .svg
 */
export function outputPathFor(inputPath, rootDir) {
  const absInput = path.resolve(rootDir, inputPath);
  const diagramsDir = path.resolve(rootDir, 'diagrams');
  const relToDiagrams = path.relative(diagramsDir, absInput);
  const isUnderDiagrams =
    relToDiagrams !== '' &&
    !relToDiagrams.startsWith('..') &&
    !path.isAbsolute(relToDiagrams);

  const targetBase = isUnderDiagrams
    ? path.join(rootDir, 'static', 'diagrams', relToDiagrams)
    : absInput;
  return targetBase.replace(/\.mmd$/, '.svg');
}

/**
 * Discovers all .mmd diagram inputs under content/ and diagrams/, or resolves
 * explicit CLI input paths relative to rootDir.
 */
export function discoverDiagrams(rootDir, explicitPaths = []) {
  const inputs = [];
  if (explicitPaths.length > 0) {
    for (const p of explicitPaths) {
      const resolved = path.resolve(rootDir, p);
      if (!fs.existsSync(resolved)) {
        throw new Error(`Input file not found: ${p}`);
      }
      if (!resolved.endsWith('.mmd')) {
        throw new Error(`Expected a .mmd file, got: ${p}`);
      }
      inputs.push(resolved);
    }
  } else {
    collectMmdFiles(path.join(rootDir, 'content'), inputs);
    collectMmdFiles(path.join(rootDir, 'diagrams'), inputs);
  }

  return inputs.map((inputPath) => ({
    inputPath,
    outputPath: outputPathFor(inputPath, rootDir),
  }));
}

function writeAtomic(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    fs.rmSync(tmpPath, { force: true });
    throw err;
  }
}

/**
 * Renders discovered .mmd files to .svg, or verifies existing .svg files match
 * rendered output byte-for-byte when check=true.
 */
export function syncDiagrams({ rootDir, paths = [], check = false } = {}) {
  const resolvedRoot = path.resolve(rootDir ?? process.cwd());
  const pairs = discoverDiagrams(resolvedRoot, paths);
  const summary = {
    total: pairs.length,
    rendered: [],
    unchanged: [],
    missing: [],
    stale: [],
    errors: [],
  };

  for (const { inputPath, outputPath } of pairs) {
    const relIn = path.relative(resolvedRoot, inputPath);
    const relOut = path.relative(resolvedRoot, outputPath);
    let svg;
    try {
      const source = fs.readFileSync(inputPath, 'utf8');
      svg = renderMermaidSvg(source);
    } catch (err) {
      summary.errors.push({ file: relIn, message: err instanceof Error ? err.message : String(err) });
      continue;
    }

    const exists = fs.existsSync(outputPath);
    const current = exists ? fs.readFileSync(outputPath, 'utf8') : null;

    if (current === svg) {
      summary.unchanged.push(relOut);
      continue;
    }

    if (check) {
      if (!exists) {
        summary.missing.push(relOut);
      } else {
        summary.stale.push(relOut);
      }
      continue;
    }

    writeAtomic(outputPath, svg);
    summary.rendered.push(relOut);
  }

  return summary;
}

export function parseCliArgs(argv) {
  let check = false;
  const paths = [];
  for (const arg of argv) {
    if (arg === '--check') {
      check = true;
    } else if (arg === '--help' || arg === '-h') {
      return { help: true, check: false, paths: [] };
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      paths.push(arg);
    }
  }
  return { help: false, check, paths };
}

function main() {
  let args;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }

  if (args.help) {
    console.log('Usage: node render_diagrams.mjs [--check] [file.mmd ...]');
    return;
  }

  let summary;
  try {
    summary = syncDiagrams({ rootDir: process.cwd(), paths: args.paths, check: args.check });
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }

  for (const file of summary.rendered) {
    console.log(`rendered ${file}`);
  }
  for (const file of summary.missing) {
    console.error(`missing ${file} (run make diagrams)`);
  }
  for (const file of summary.stale) {
    console.error(`stale ${file} (run make diagrams)`);
  }
  for (const { file, message } of summary.errors) {
    console.error(`error in ${file}: ${message}`);
  }

  if (summary.total === 0) {
    console.log('No .mmd diagrams found.');
  } else if (args.check && summary.missing.length === 0 && summary.stale.length === 0 && summary.errors.length === 0) {
    console.log(`Checked ${summary.total} diagram(s): all up to date.`);
  } else if (!args.check && summary.errors.length === 0) {
    console.log(
      `Processed ${summary.total} diagram(s): ${summary.rendered.length} updated, ${summary.unchanged.length} unchanged.`
    );
  }

  const hasFailures =
    summary.errors.length > 0 || (args.check && (summary.missing.length > 0 || summary.stale.length > 0));
  if (hasFailures) {
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
