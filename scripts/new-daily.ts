import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { parseIsoDate } from '../src/lib/format.ts';

function localTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function main(): void {
  const { values, positionals } = parseArgs({
    options: { date: { type: 'string' } },
    allowPositionals: true,
  });

  const title = positionals.join(' ').trim();
  const date = values.date ?? localTodayIso();
  if (!title) {
    throw new Error('Usage: pnpm daily "Title" [--date YYYY-MM-DD]');
  }
  if (!parseIsoDate(date)) {
    throw new Error(`Invalid date "${date}" (expected YYYY-MM-DD)`);
  }

  const dailyDir = path.resolve('src/content/daily');
  const filePath = path.join(dailyDir, `${date}.md`);
  const bundlePath = path.join(dailyDir, date, 'index.md');
  const existing = [filePath, bundlePath].find((p) => fs.existsSync(p));
  if (existing) {
    throw new Error(`Daily note already exists: ${path.relative(process.cwd(), existing)}`);
  }

  fs.mkdirSync(dailyDir, { recursive: true });
  fs.writeFileSync(filePath, `---\ntitle: ${JSON.stringify(title)}\n---\n\n`, {
    encoding: 'utf8',
    flag: 'wx',
  });
  console.log(path.relative(process.cwd(), filePath));
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
