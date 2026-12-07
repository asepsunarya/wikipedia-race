import { describe, expect, it } from 'vitest';
import { formatClock, remainingMs } from './clock';

describe('round clock', () => {
  it('remainingMs uses server time, whatever the device clock says', () => {
    const serverNow = 1_700_000_000_000,
      endsAt = serverNow + 134_000;
    for (const skew of [0, 10 * 60_000, -3 * 3_600_000]) {
      const localNow = serverNow + skew;
      expect(remainingMs(endsAt, serverNow - localNow, localNow)).toBe(134_000);
      expect(remainingMs(endsAt, serverNow - localNow, localNow + 200_000)).toBe(0);
    }
  });

  it.each([
    [134_000, '2:14'],
    [133_001, '2:14'],
    [60_000, '1:00'],
    [999, '0:01'],
    [0, '0:00'],
  ])('formatClock(%d) = %s', (ms, out) => expect(formatClock(ms)).toBe(out));
});
