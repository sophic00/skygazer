import type { Season } from '../site.config.ts';
import { escapeXml } from './atom.ts';
import { formatMonthYear, parseIsoDate } from './format.ts';

export function parseDailyDate(id: string, frontmatterDate?: Date): Date {
  if (frontmatterDate) return frontmatterDate;
  const parsed = parseIsoDate(id);
  if (!parsed) {
    throw new Error(
      `Daily note "${id}" must use a YYYY-MM-DD filename or specify a valid frontmatter date`,
    );
  }
  return parsed;
}

export function seasonForDate(date: Date): Season {
  const month = date.getUTCMonth();
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  if (month >= 8 && month <= 10) return 'autumn';
  return 'winter';
}

export function groupDailyByMonth<T extends { readonly date: Date; readonly id: string }>(
  entries: readonly T[],
) {
  const sorted = [...entries].sort(
    (a, b) => b.date.getTime() - a.date.getTime() || b.id.localeCompare(a.id),
  );

  const groups = new Map<string, { key: string; label: string; entries: T[] }>();
  for (const entry of sorted) {
    const key = entry.date.toISOString().slice(0, 7);
    let group = groups.get(key);
    if (!group) {
      group = { key, label: formatMonthYear(entry.date), entries: [] };
      groups.set(key, group);
    }
    group.entries.push(entry);
  }

  return [...groups.values()];
}

export function formatReadingFooterHtml(reading: {
  readonly title: string;
  readonly url: string;
}): string {
  return `<p><strong>Daily reading:</strong> <a href="${escapeXml(reading.url)}">${escapeXml(reading.title)}</a></p>`;
}
