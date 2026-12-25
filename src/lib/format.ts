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

const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDate(input: string): Date | null {
  const match = ISO_DATE_RE.exec(input.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) {
    return null;
  }
  return date;
}

function parseUtcDate(input: Date | string): Date | null {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (ISO_DATE_RE.test(trimmed)) return parseIsoDate(trimmed);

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

export function formatMonthYear(input: Date | string): string {
  const date = parseUtcDate(input);
  if (!date) return '';
  const month = MONTHS_LONG[date.getUTCMonth()] ?? '';
  return `${month} ${date.getUTCFullYear()}`;
}
