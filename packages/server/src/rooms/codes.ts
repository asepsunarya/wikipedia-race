import { ROOM_CODE_ALPHABET } from '@wiki-sprint/shared';
import type { Rng } from '@wiki-sprint/shared';

const CODE_LENGTH = 4;
const NAME_MAX_CHARS = 16;

export function generateCode(rng: Rng, taken: (code: string) => boolean): string {
  for (;;) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(rng() * ROOM_CODE_ALPHABET.length)];
    }
    if (!taken(code)) return code;
  }
}

export function uniqueName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const base = [...name].slice(0, NAME_MAX_CHARS - suffix.length).join('');
    const candidate = `${base}${suffix}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}
