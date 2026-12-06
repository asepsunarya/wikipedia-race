import { defaultSettings } from './defaults';
import { addPlayer, createSession } from './session';
import type { Rng, SessionSettings, SessionState } from './types';

export const T0 = 1_000_000;

export function seqRng(values: number[] = [0]): Rng {
  let i = 0;
  return () => {
    const value = values[i % values.length] ?? 0;
    i += 1;
    return value;
  };
}

export function lobby(names: string[], settings: Partial<SessionSettings> = {}): SessionState {
  const [first, ...others] = names;
  if (first === undefined) throw new Error('lobby needs at least one name');
  let state = createSession('TEST', { id: first.toLowerCase(), name: first }, T0);
  others.forEach((name, i) => {
    state = ok(addPlayer(state, { id: name.toLowerCase(), name }, T0 + i + 1, seqRng())).state;
  });
  return { ...state, settings: { ...defaultSettings(), ...settings } };
}

export function ok<R extends { ok: boolean }>(result: R): Extract<R, { ok: true }> {
  if (!result.ok) throw new Error(`Expected ok result, got ${JSON.stringify(result)}`);
  return result as Extract<R, { ok: true }>;
}
