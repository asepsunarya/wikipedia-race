import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = 'packages/client/src';

function clientSources(dir = ROOT): { path: string; text: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'fixtures' ? [] : clientSources(path);
    if (entry.name.includes('.test.')) return [];
    return [{ path: relative('.', path), text: readFileSync(path, 'utf8') }];
  });
}

/**
 * A shadow is allowed only as a hard shape: a ledge straight below (`0 <y> 0 <colour>`) or a ring
 * (`0 0 0 <width> <colour>`). The blur radius, the third length, is always zero.
 */
const HARD_SHADOW = /^(?:none|0 -?\d*\.?\d+(?:px|em) 0 [^\s,]+|0 0 0 \d*\.?\d+(?:px|em) [^\s,]+)$/;

function shadows(text: string): string[] {
  return [...text.matchAll(/box-shadow\s*:\s*([^;}]+)/g)].flatMap((match) =>
    match[1]!.split(',').map((part) => part.trim().replace(/\s+/g, ' ')),
  );
}

describe('visual direction', () => {
  it('checks the client sources', () => {
    expect(clientSources().map((f) => f.path)).toContain('packages/client/src/styles.css');
  });

  it('keeps the look flat: no gradients, blur, soft shadows or emoji', () => {
    for (const file of clientSources()) {
      expect(file.text, file.path).not.toMatch(
        /gradient\(|backdrop-filter|drop-shadow|blur\(|text-shadow|boxShadow|\bshadow-|\bbg-gradient-|\bblur-/,
      );
      for (const shadow of shadows(file.text)) expect(shadow, file.path).toMatch(HARD_SHADOW);
      expect(file.text, file.path).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it('tells a hard shadow from a soft one', () => {
    for (const hard of ['0 4px 0 var(--ledge)', '0 0 0 2px var(--color-line)', 'none'])
      expect(hard).toMatch(HARD_SHADOW);
    for (const soft of [
      '0 4px 8px var(--ledge)',
      '0 2px 4px 0 #000',
      '2px 2px 0 #000',
      'inset 0 2px 0 #000',
      '0 0 1px 2px #000',
    ])
      expect(soft).not.toMatch(HARD_SHADOW);
  });

  it('defines every colour token from the visual direction', () => {
    const css = readFileSync('packages/client/src/styles.css', 'utf8');
    for (const [token, value] of Object.entries({
      paper: '#FBF8E6',
      surface: '#F1EAD0',
      ink: '#4A3A24',
      muted: '#6E5A3E',
      line: '#D8CFAF',
      signal: '#F6D74A',
      go: '#1F6E63',
      stop: '#B42318',
      link: '#1A4FB5',
      'team-a': '#3F5FC4',
      'team-b': '#C2500A',
      sky: '#A9C4F2',
      cloud: '#C9DAF8',
      grass: '#B5DB7A',
      'grass-dot': '#A3CF66',
      tag: '#F2A541',
      teal: '#58C2B2',
      mint: '#E3F2DC',
      blue: '#4D6FD6',
      ledge: '#D9B92E',
      'ledge-soft': '#D8CFAF',
    })) {
      expect(css.toUpperCase()).toContain(`--COLOR-${token.toUpperCase()}: ${value}`);
    }
  });

  it('sets the rounded face as the sans font', () => {
    const css = readFileSync('packages/client/src/styles.css', 'utf8');
    expect(css).toContain("--font-sans: 'M PLUS Rounded 1c'");
  });
});
