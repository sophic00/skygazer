const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function parseUtcDate(input: Date | string): Date | null {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  const trimmed = input.trim();
  if (!trimmed) return null;

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]) - 1;
    const day = Number(dateOnly[3]);
    const date = new Date(Date.UTC(year, month, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month ||
      date.getUTCDate() !== day
    ) {
      return null;
    }
    return date;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Formats a Date or YYYY-MM-DD string as `DD Mon, YYYY` in UTC (e.g. `14 Jul, 2026`). */
export function formatDisplayDate(input: Date | string): string {
  const date = parseUtcDate(input);
  if (!date) return '';
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = MONTHS_SHORT[date.getUTCMonth()] ?? '';
  const year = date.getUTCFullYear();
  return `${day} ${month}, ${year}`;
}

export function formatIsoDate(input: Date | string): string {
  const date = parseUtcDate(input);
  return date ? date.toISOString().slice(0, 10) : '';
}

export function formatRfc3339(input: Date | string): string {
  const date = parseUtcDate(input);
  return date ? `${date.toISOString().slice(0, 19)}+00:00` : '';
}
