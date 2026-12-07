import { describe, expect, it } from 'vitest';
import { qrMatrix } from './qr';

describe('qrMatrix', () => {
  it('qrMatrix builds a square matrix that depends on the text', () => {
    const a = qrMatrix('https://games.booster.id/play/sprint-wiki/?room=K7QM');
    expect(a.length).toBeGreaterThanOrEqual(21);
    expect(a.every((row) => row.length === a.length)).toBe(true);
    expect(a).not.toEqual(qrMatrix('https://games.booster.id/play/sprint-wiki/?room=K7QN'));
    expect([a[0]![0], a[0]![6], a[6]![0], a[3]![3], a[1]![1]]).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]); // finder pattern in the top-left corner
  });
});
