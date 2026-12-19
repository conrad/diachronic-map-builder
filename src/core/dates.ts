/**
 * Historical dates with mixed precision, and their position on the time axis.
 *
 * Written years follow historical convention: 300 = 300 CE, -300 = 300 BCE, and 0 is invalid.
 * Axis values are astronomical (1 BCE = 0, 2 BCE = -1) plus the elapsed fraction of the year,
 * so arithmetic works across the BCE/CE boundary. Always convert; never mix the two.
 */
export interface HistoricalDate {
  year: number;
  month?: number;
  day?: number;
  approx?: boolean;
}

const MONTHS = [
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
];

const toAstronomical = (year: number) => (year < 0 ? year + 1 : year);
const fromAstronomical = (year: number) => (year <= 0 ? year - 1 : year);

function monthLengths(astroYear: number): number[] {
  const leap = astroYear % 4 === 0 && (astroYear % 100 !== 0 || astroYear % 400 === 0);
  return [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function axisValue(astroYear: number, month: number, dayOffset: number): number {
  const lengths = monthLengths(astroYear);
  return astroYear + (sum(lengths.slice(0, month - 1)) + dayOffset) / sum(lengths);
}

/** Returns a problem description, or null if the date exists. */
export function dateProblem(date: HistoricalDate): string | null {
  const { year, month, day } = date;
  if (!Number.isInteger(year) || year === 0) {
    return 'year must be a non-zero integer (1 BCE is -1, 1 CE is 1; there is no year 0)';
  }
  if (month === undefined) return day === undefined ? null : 'day requires month';
  if (!Number.isInteger(month) || month < 1 || month > 12) return 'month must be 1-12';
  if (day === undefined) return null;
  const max = monthLengths(toAstronomical(year))[month - 1] as number;
  if (!Number.isInteger(day) || day < 1 || day > max) {
    return `day must be 1-${max} for ${MONTHS[month - 1]}`;
  }
  return null;
}

/** Axis position where the date begins. */
export function startOf({ year, month = 1, day = 1 }: HistoricalDate): number {
  return axisValue(toAstronomical(year), month, day - 1);
}

/** Axis position where the date is over: "1453" ends when 1454 begins. */
export function endOf({ year, month, day }: HistoricalDate): number {
  const astro = toAstronomical(year);
  if (month === undefined) return astro + 1;
  return axisValue(astro, month, day ?? (monthLengths(astro)[month - 1] as number));
}

const DATE_PATTERN =
  /^(?<approx>c\.|ca\.|c|ca|circa|~)?\s*(?:(?:(?<day>\d{1,2})\s+)?(?<month>[a-z]{3,9})\s+)?(?<year>\d{1,6})(?:\s*(?<era>bce|bc|ce|ad))?$/i;
const ISO_PATTERN = /^(?<year>\d{4})-(?<month>\d{2})(?:-(?<day>\d{2}))?$/;

export const DATE_HELP =
  'use "1453", "May 1453", "29 May 1453", "1453-05-29", "44 BCE", "15 March 44 BCE" or "c. 300 BCE"';

/** Parses the string shorthand. Returns null when it is not a date that exists. */
export function parseDate(text: string): HistoricalDate | null {
  const trimmed = text.trim();
  const iso = ISO_PATTERN.exec(trimmed)?.groups;
  const groups = iso ?? DATE_PATTERN.exec(trimmed)?.groups;
  if (!groups) return null;
  const date: HistoricalDate = {
    year: Number(groups.year) * (/^b/i.test(groups.era ?? '') ? -1 : 1),
  };
  if (groups.month) {
    const name = groups.month.toLowerCase();
    date.month = iso ? Number(name) : MONTHS.findIndex((m) => m.toLowerCase().startsWith(name)) + 1;
  }
  if (groups.day) date.day = Number(groups.day);
  if (groups.approx) date.approx = true;
  return dateProblem(date) ? null : date;
}

const formatYear = (year: number) => (year < 0 ? `${-year} BCE` : year < 1000 ? `${year} CE` : `${year}`);

export function formatDate({ year, month, day, approx }: HistoricalDate): string {
  const parts = [day, month && MONTHS[month - 1], formatYear(year)].filter(Boolean);
  return (approx ? 'c. ' : '') + parts.join(' ');
}

/** "264 BCE – 241 BCE"; a missing end means open-ended. */
export function formatSpan(start: HistoricalDate, end?: HistoricalDate): string {
  const from = formatDate(start);
  if (!end) return `From ${from}`;
  const to = formatDate(end);
  return from === to ? from : `${from} – ${to}`;
}

/** Labels an axis position, with precision suited to the length of the timeline. */
export function formatTime(time: number, spanYears: number): string {
  const astro = Math.floor(time);
  const year = fromAstronomical(astro);
  if (spanYears > 30) return formatYear(year);
  const lengths = monthLengths(astro);
  // The epsilon absorbs rounding in the fraction, which could otherwise land on the previous day.
  let dayOfYear = Math.floor((time - astro) * sum(lengths) + 1e-6);
  let month = 0;
  while (month < 11 && dayOfYear >= (lengths[month] as number)) {
    dayOfYear -= lengths[month] as number;
    month++;
  }
  return formatDate({ year, month: month + 1, day: spanYears > 3 ? undefined : dayOfYear + 1 });
}
