import { describe, expect, it } from 'vitest';
import { createRng, nextFloat, nextInt, nextU32 } from './rng';

describe('rng', () => {
  it('mesma seed gera a mesma sequência', () => {
    const a = createRng('abc');
    const b = createRng('abc');
    for (let i = 0; i < 100; i++) expect(nextU32(a)).toBe(nextU32(b));
  });

  it('seeds diferentes geram sequências diferentes', () => {
    const a = createRng('abc');
    const b = createRng('abd');
    const sa = Array.from({ length: 5 }, () => nextU32(a));
    const sb = Array.from({ length: 5 }, () => nextU32(b));
    expect(sa).not.toEqual(sb);
  });

  it('floats ficam em [0,1) e inteiros no intervalo', () => {
    const r = createRng('x');
    let sum = 0;
    for (let i = 0; i < 10000; i++) {
      const f = nextFloat(r);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      sum += f;
      const n = nextInt(r, 3, 7);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(7);
    }
    expect(sum / 10000).toBeCloseTo(0.5, 1);
  });
});
