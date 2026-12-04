import { describe, expect, it } from 'vitest';
import { dotDuration, FASTEST_S, SLOWEST_S } from '../src/animation';

describe('dotDuration', () => {
  it('stops the dot when nothing flows', () => {
    expect(dotDuration(0, 1000)).toBe(0);
    expect(dotDuration(null, 1000)).toBe(0);
    expect(dotDuration(-50, 1000)).toBe(0);
    expect(dotDuration(100, 0)).toBe(0);
  });

  it('goes from 6 s to 0.5 s as the value reaches the max', () => {
    expect(dotDuration(1, 10_000)).toBeCloseTo(SLOWEST_S, 0);
    expect(dotDuration(5000, 10_000)).toBeCloseTo(3.3, 1);
    expect(dotDuration(10_000, 10_000)).toBe(FASTEST_S);
    expect(dotDuration(20_000, 10_000)).toBe(FASTEST_S);
  });

  it('is faster for a bigger value', () => {
    expect(dotDuration(7400, 7400)).toBeLessThan(dotDuration(110, 7400));
  });
});
