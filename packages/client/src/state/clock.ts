import { useEffect, useState } from 'react';
import { useSession } from './store';

/** Milliseconds left until `endsAt` (server time), read through the server clock offset. */
export function remainingMs(endsAt: number, clockOffsetMs: number, localNow: number): number {
  return Math.max(0, endsAt - (localNow + clockOffsetMs));
}

/** `m:ss`, with seconds rounded up so the clock reads 0:00 only when time is up. */
export function formatClock(ms: number): string {
  const totalSec = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, '0')}`;
}

const TICK_MS = 250;

/** From here on the round timer shows in the stop colour. */
export const LAST_SECONDS_MS = 10_000;

/** This device's clock, refreshed four times a second. */
export function useLocalNow(): number {
  const [localNow, setLocalNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setLocalNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return localNow;
}

/** Time left until `endsAt` (server time), refreshed four times a second. */
export function useRemainingMs(endsAt: number): number {
  const clockOffsetMs = useSession((s) => s.clockOffsetMs);
  return remainingMs(endsAt, clockOffsetMs, useLocalNow());
}
