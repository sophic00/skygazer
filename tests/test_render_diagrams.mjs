import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  createMonoMeasurer,
  discoverDiagrams,
  outputPathFor,
  parseCliArgs,
  renderMermaidSvg,
  syncDiagrams,
} from '../render_diagrams.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT_PATH = path.join(REPO_ROOT, 'render_diagrams.mjs');

function makeTempSite() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'skygazer-diagrams-'));
}

describe('outputPathFor', () => {
  it('writes sibling .svg for files under content/', () => {
    const out = outputPathFor('content/posts/demo/flow.mmd', '/site');
    assert.equal(out, '/site/content/posts/demo/flow.svg');
  });

  it('writes into static/diagrams/ for files under diagrams/', () => {
    const out = outputPathFor('diagrams/sub/arch.mmd', '/site');
    assert.equal(out, '/site/static/diagrams/sub/arch.svg');
  });
});

describe('createMonoMeasurer', () => {
  it('measures monospace ASCII, combining marks, wide glyphs, and sub/sup', () => {
    const m = createMonoMeasurer();
    assert.equal(m.width('abcd', 10, 0), 24);
    assert.equal(m.width('e\u0301', 10, 0), 6);
    assert.equal(m.width('漢字', 10, 0), 24);
    assert.ok(Math.abs(m.width('ab', 12, 8) - 12) < 1e-9);
  });
});

describe('renderMermaidSvg', () => {
  it('renders Mermaid source into an SVG with embedded light and dark CSS variables', () => {
    const svg = renderMermaidSvg('flowchart LR\n  A[Client] --> B[Server]');
    assert.match(svg, /^<svg\b[^>]*class="pele pele-flowchart"/);
    assert.match(svg, /<style>svg\.pele\{--pele-bg:#fff;.*@media \(prefers-color-scheme:dark\)\{svg\.pele\{--pele-bg:#11131a;/);
    assert.match(svg, /<\/svg>\n$/);
  });

  it('rejects empty or invalid Mermaid syntax', () => {
    assert.throws(() => renderMermaidSvg('   \n'), /empty/i);
    assert.throws(() => renderMermaidSvg('not a valid diagram type ???'));
  });
});

describe('syncDiagrams and CLI', () => {
  it('renders content/ and diagrams/ sources idempotently and enforces --check', () => {
    const tmp = makeTempSite();
    try {
      const postMmd = path.join(tmp, 'content', 'posts', 'hello', 'arch.mmd');
      const sharedMmd = path.join(tmp, 'diagrams', 'shared', 'seq.mmd');
      fs.mkdirSync(path.dirname(postMmd), { recursive: true });
      fs.mkdirSync(path.dirname(sharedMmd), { recursive: true });

      fs.writeFileSync(postMmd, 'flowchart LR\n  A[Start] --> B[Done]\n', 'utf8');
      fs.writeFileSync(sharedMmd, 'sequenceDiagram\n  Alice->>Bob: Ping\n', 'utf8');

      const pairs = discoverDiagrams(tmp);
      assert.equal(pairs.length, 2);

      const first = syncDiagrams({ rootDir: tmp });
      assert.deepEqual(first.errors, []);
      assert.deepEqual(first.rendered, [
        'content/posts/hello/arch.svg',
        'static/diagrams/shared/seq.svg',
      ]);

      const postSvg = path.join(tmp, 'content', 'posts', 'hello', 'arch.svg');
      const sharedSvg = path.join(tmp, 'static', 'diagrams', 'shared', 'seq.svg');
      assert.ok(fs.existsSync(postSvg));
      assert.ok(fs.existsSync(sharedSvg));

      const second = syncDiagrams({ rootDir: tmp });
      assert.deepEqual(second.rendered, []);
      assert.deepEqual(second.unchanged, [
        'content/posts/hello/arch.svg',
        'static/diagrams/shared/seq.svg',
      ]);

      // CLI --check passes when up to date
      const okOut = execFileSync('node', [SCRIPT_PATH, '--check'], { cwd: tmp, encoding: 'utf8' });
      assert.match(okOut, /Checked 2 diagram\(s\): all up to date\./);

      // Modifying .mmd causes --check to fail as stale
      fs.writeFileSync(postMmd, 'flowchart LR\n  A[Start] --> C[Changed]\n', 'utf8');
      assert.throws(
        () => execFileSync('node', [SCRIPT_PATH, '--check'], { cwd: tmp, encoding: 'utf8', stdio: 'pipe' }),
        (err) => err.status === 1 && /stale content\/posts\/hello\/arch\.svg/.test(err.stderr),
      );

      // Removing output causes --check to fail as missing
      fs.rmSync(sharedSvg);
      const checkAfterDelete = syncDiagrams({ rootDir: tmp, check: true });
      assert.deepEqual(checkAfterDelete.stale, ['content/posts/hello/arch.svg']);
      assert.deepEqual(checkAfterDelete.missing, ['static/diagrams/shared/seq.svg']);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('rejects unknown flags and records errors without writing corrupt SVG', () => {
    assert.throws(() => parseCliArgs(['--bogus']), /Unknown option/);

    const tmp = makeTempSite();
    try {
      const badMmd = path.join(tmp, 'content', 'posts', 'bad', 'broken.mmd');
      fs.mkdirSync(path.dirname(badMmd), { recursive: true });
      fs.writeFileSync(badMmd, 'not-a-diagram', 'utf8');

      const res = syncDiagrams({ rootDir: tmp });
      assert.equal(res.errors.length, 1);
      assert.equal(fs.existsSync(path.join(tmp, 'content', 'posts', 'bad', 'broken.svg')), false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
