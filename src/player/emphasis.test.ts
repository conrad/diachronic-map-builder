import { describe, expect, it } from 'vitest';
import { DIM, emphasis, FADE } from './emphasis.ts';

describe('emphasis', () => {
  it('fades and dims, and multiplies the two', () => {
    expect(emphasis(false, false)).toBe(1);
    expect(emphasis(true, false)).toBe(FADE);
    expect(emphasis(false, true)).toBe(DIM);
    expect(emphasis(true, true)).toBeCloseTo(FADE * DIM);
  });
});
