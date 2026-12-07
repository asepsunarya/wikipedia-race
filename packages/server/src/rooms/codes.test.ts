import { describe, expect, it } from 'vitest';
import { seqRng } from '@wiki-sprint/shared/testkit';
import { CODE_TRIES, generateCode, uniqueName } from './codes';

describe('generateCode', () => {
  it('returns 4 characters from the safe alphabet and skips taken codes', () => {
    const code = generateCode(seqRng([0.1, 0.5, 0.9, 0.3]), () => false);
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
    let calls = 0;
    generateCode(Math.random, () => calls++ < 2);
    expect(calls).toBe(3);
  });
});

describe('generateCode when codes run out', () => {
  it('gives up after a bounded number of tries instead of looping', () => {
    let tries = 0;
    expect(
      generateCode(Math.random, () => {
        tries += 1;
        return true;
      }),
    ).toBeNull();
    expect(tries).toBe(CODE_TRIES);
  });
});

describe('uniqueName', () => {
  it('numbers duplicates', () => {
    expect(uniqueName('Rani', ['Bimo'])).toBe('Rani');
    expect(uniqueName('Rani', ['Rani'])).toBe('Rani 2');
    expect(uniqueName('rani', ['Rani', 'Rani 2'])).toBe('rani 3');
    expect([...uniqueName('x'.repeat(16), ['x'.repeat(16)])]).toHaveLength(16);
  });

  it('counts characters rather than bytes when trimming the base name', () => {
    const name = '😀'.repeat(16);
    const result = uniqueName(name, [name]);
    expect(result).toBe(`${'😀'.repeat(14)} 2`);
  });
});
