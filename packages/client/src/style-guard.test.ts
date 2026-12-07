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

describe('visual direction', () => {
  it('checks the client sources', () => {
    expect(clientSources().map((f) => f.path)).toContain('packages/client/src/styles.css');
  });

  it('keeps the look flat: no gradients, shadows, blur or emoji', () => {
    for (const file of clientSources()) {
      expect(file.text, file.path).not.toMatch(
        /gradient\(|box-shadow|backdrop-filter|drop-shadow|\bshadow-|\bbg-gradient-|\bblur-/,
      );
      expect(file.text, file.path).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it('defines every colour token from the visual direction', () => {
    const css = readFileSync('packages/client/src/styles.css', 'utf8');
    for (const [token, value] of Object.entries({
      paper: '#FFFFFF',
      surface: '#F3F4F6',
      ink: '#14171A',
      muted: '#5B6470',
      line: '#D5D9DF',
      signal: '#FFD60A',
      go: '#1F7A45',
      stop: '#B42318',
      link: '#1A4FB5',
      'team-a': '#1E5BD8',
      'team-b': '#C2500A',
    })) {
      expect(css.toUpperCase()).toContain(`--COLOR-${token.toUpperCase()}: ${value}`);
    }
  });
});
