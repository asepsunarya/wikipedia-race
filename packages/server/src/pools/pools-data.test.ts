import { describe, expect, it } from 'vitest';
import { difficultyBand, pairKey, sameTitle } from '@wiki-sprint/shared';
import { loadConfig } from '../config';
import { loadPools } from './pools';

describe('committed pools.json', () => {
  it.each(['easy', 'medium', 'hard', 'professional'] as const)(
    '%s has at least 30 valid pairs',
    (d) => {
      const pairs = loadPools(loadConfig({}).poolsFile).pairs[d];
      expect(pairs.length).toBeGreaterThanOrEqual(30);
      expect(new Set(pairs.map(pairKey)).size).toBe(pairs.length);
      for (const p of pairs) {
        expect(difficultyBand(p.inbound)).toBe(d === 'professional' ? 'hard' : d);
        expect(sameTitle(p.start, p.target)).toBe(false);
        if (d === 'professional') expect(p.startGroup).not.toBe(p.targetGroup);
      }
    },
  );
});
