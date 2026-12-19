import { describe, expect, it } from 'vitest';
import { endOf, formatDate, formatSpan, formatTime, parseDate, startOf } from './dates.ts';

describe('parseDate', () => {
  it.each([
    ['1453', { year: 1453 }],
    ['May 1453', { year: 1453, month: 5 }],
    ['29 May 1453', { year: 1453, month: 5, day: 29 }],
    ['1453-05-29', { year: 1453, month: 5, day: 29 }],
    ['1453-05', { year: 1453, month: 5 }],
    ['c. 300 BCE', { year: -300, approx: true }],
    ['15 Mar 44 BC', { year: -44, month: 3, day: 15 }],
    ['79 CE', { year: 79 }],
  ])('reads %s', (text, expected) => {
    expect(parseDate(text)).toEqual(expected);
  });

  it.each(['', 'soon', '0', '31 June 1900', 'Foo 1453', '1453-13', '-300', '29 February 1900'])(
    'rejects "%s"',
    (text) => {
      expect(parseDate(text)).toBeNull();
    },
  );
});

describe('time axis', () => {
  it('has no gap between 1 BCE and 1 CE', () => {
    expect(endOf({ year: -1 })).toBe(startOf({ year: 1 }));
    expect(startOf({ year: 1 }) - startOf({ year: -1 })).toBe(1);
  });

  it('spans a date for as long as its precision implies', () => {
    expect(endOf({ year: 1453 })).toBe(startOf({ year: 1454 }));
    expect(endOf({ year: 1453, month: 12 })).toBe(startOf({ year: 1454 }));
    expect(endOf({ year: 1453, month: 5, day: 31 })).toBe(startOf({ year: 1453, month: 6 }));
  });
});

describe('formatting', () => {
  it('shows the precision it was given', () => {
    expect(formatDate({ year: -300, approx: true })).toBe('c. 300 BCE');
    expect(formatDate({ year: 1453, month: 5, day: 29 })).toBe('29 May 1453');
    expect(formatSpan({ year: -264 }, { year: -241 })).toBe('264 BCE – 241 BCE');
    expect(formatSpan({ year: 79 }, { year: 79 })).toBe('79 CE');
  });

  it('labels every day of a year as itself', () => {
    for (const year of [-44, 1900, 2000]) {
      for (let month = 1; month <= 12; month++) {
        for (const day of [1, 15, 28]) {
          expect(formatTime(startOf({ year, month, day }), 1)).toBe(formatDate({ year, month, day }));
        }
      }
    }
  });

  it('drops precision on long timelines', () => {
    expect(formatTime(startOf({ year: -44, month: 3 }), 500)).toBe('44 BCE');
    expect(formatTime(startOf({ year: 1453, month: 5 }), 10)).toBe('May 1453');
  });
});
