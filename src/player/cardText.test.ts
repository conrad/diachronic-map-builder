import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearWidths, ellipsize, measure, wrap } from './cardText.ts';

// A canvas that draws every character 7 px wide.
const measureText = vi.fn((text: string) => ({ width: text.length * 7 }));
vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ font: '', measureText }) }) });
afterAll(() => {
  vi.unstubAllGlobals();
});
beforeEach(() => {
  clearWidths();
  measureText.mockClear();
});

const FONT = '11px sans-serif';

describe('card text', () => {
  it('leaves text that fits alone', () => {
    expect(ellipsize('aaaa', 70, FONT)).toBe('aaaa');
    expect(wrap('aaaa bbbb', 70, FONT, 2)).toEqual(['aaaa bbbb']);
  });

  it('wraps at a space', () => {
    expect(wrap('aaaa bbbb cccc', 70, FONT, 2)).toEqual(['aaaa bbbb', 'cccc']);
  });

  it('cuts what does not fit the last line, or one word too long for any', () => {
    expect(wrap('aaaa bbbb cccc dddd eeee', 70, FONT, 2)).toEqual(['aaaa bbbb', 'cccc dddd…']);
    expect(wrap('abcdefghijklmnop', 70, FONT, 2)).toEqual(['abcdefghi…']);
  });

  it('measures the same text once, until the widths are cleared', () => {
    expect(measure('aaaa', FONT)).toBe(28);
    measure('aaaa', FONT);
    expect(measureText).toHaveBeenCalledTimes(1);
    clearWidths();
    measure('aaaa', FONT);
    expect(measureText).toHaveBeenCalledTimes(2);
  });
});
