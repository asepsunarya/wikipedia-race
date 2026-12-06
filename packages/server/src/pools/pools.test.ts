import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pairKey } from '@wiki-sprint/shared';
import { seqRng } from '@wiki-sprint/shared/testkit';
import { loadPools, pickPair } from './pools';

describe('pools', () => {
  it('pickPair avoids used pairs and starts over when the pool is exhausted', () => {
    const pools = loadPools('e2e/fixtures/pools.e2e.json');
    const used: string[] = [];
    for (let i = 0; i < 4; i++) used.push(pairKey(pickPair(pools, 'easy', used, seqRng([0]))));
    expect(new Set(used).size).toBe(4);
    expect(pickPair(pools, 'easy', used, seqRng([0]))).toEqual({
      start: 'Alfa',
      target: 'Epsilon',
    });
  });

  it('pickPair uses the rng to choose among unused pairs', () => {
    const pools = loadPools('e2e/fixtures/pools.e2e.json');
    expect(pickPair(pools, 'easy', [], seqRng([0.99]))).toEqual({
      start: 'Gama',
      target: 'Epsilon',
    });
    expect(pickPair(pools, 'hard', ['Delta→Alfa'], seqRng([0]))).toEqual({
      start: 'Epsilon',
      target: 'Gama',
    });
  });

  it('loadPools explains a missing file', () => {
    expect(() => loadPools('tidak-ada.json')).toThrow(/pools:build|tidak-ada\.json/);
  });

  it('loadPools explains a malformed file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pools-'));
    try {
      const file = join(dir, 'bad.json');
      writeFileSync(file, JSON.stringify({ generatedAt: 'x', pairs: { easy: [] } }));
      expect(() => loadPools(file)).toThrow(/bad\.json/);
      writeFileSync(file, '{ not json');
      expect(() => loadPools(file)).toThrow(/bad\.json/);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
