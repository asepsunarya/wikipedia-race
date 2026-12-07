import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { THEME_ICONS } from '@wiki-sprint/shared';
import type { ThemeIcon as ThemeIconId } from '@wiki-sprint/shared';
import { THEME_GLYPHS, ThemeTile, builtInThemeLook, userThemeLook } from './ThemeIcon';

const BUILT_INS = [
  'geografi',
  'tokoh',
  'makanan',
  'sains',
  'sejarah',
  'olahraga',
  'budaya',
  'teknologi',
  'alam',
] as const;
const TILE_COLOURS = 10;

function render(icon: ThemeIconId): HTMLElement {
  const container = document.createElement('div');
  act(() => createRoot(container).render(<ThemeTile look={{ icon, tone: 0 }} />));
  return container;
}

describe('theme icons', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  it('has a glyph for every icon a theme may carry, and for nothing else', () => {
    expect(Object.keys(THEME_GLYPHS).sort()).toEqual([...THEME_ICONS].sort());
  });

  it('draws each glyph as its own strokes on a 24px grid in the text colour, as decoration', () => {
    const drawings = new Set<string>();
    for (const icon of THEME_ICONS) {
      const svg = render(icon).querySelector('svg')!;
      expect(svg.getAttribute('viewBox'), icon).toBe('0 0 24 24');
      expect(svg.getAttribute('stroke'), icon).toBe('currentColor');
      expect(svg.getAttribute('stroke-width'), icon).toBe('2');
      expect(svg.getAttribute('fill'), icon).toBe('none');
      expect(svg.getAttribute('aria-hidden'), icon).toBe('true');
      expect(svg.children.length, icon).toBeGreaterThan(0);
      for (const shape of svg.querySelectorAll('*')) {
        expect(shape.hasAttribute('fill'), icon).toBe(false);
        expect(shape.hasAttribute('stroke'), icon).toBe(false);
        expect(shape.hasAttribute('stroke-width'), icon).toBe(false);
      }
      drawings.add(svg.innerHTML);
    }
    expect(drawings.size).toBe(THEME_ICONS.length);
  });

  it('gives Campuran and each built-in theme its own icon and its own tile colour', () => {
    const looks = [
      builtInThemeLook(null),
      ...BUILT_INS.map((group) => builtInThemeLook(`bawaan:${group}`)),
    ];
    expect(looks.map((look) => look.icon)).toEqual(['campuran', ...BUILT_INS]);
    expect(new Set(looks.map((look) => look.tone)).size).toBe(looks.length);
    for (const look of looks) expect(look.tone).toBeLessThan(TILE_COLOURS);
  });

  it('shows a built-in theme it does not know with the book', () => {
    expect(builtInThemeLook('bawaan:uji-akhir').icon).toBe('buku');
    expect(builtInThemeLook('bawaan:uji-akhir')).toEqual(builtInThemeLook('bawaan:uji-akhir'));
  });

  it('gives a theme someone made the icon they chose on a colour that follows from its id', () => {
    const ids = Array.from(
      { length: 40 },
      (_, index) => `u:00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    );
    for (const id of ids) {
      expect(userThemeLook(id, 'roket')).toEqual(userThemeLook(id, 'roket'));
      expect(userThemeLook(id, 'roket').icon).toBe('roket');
      expect(userThemeLook(id).icon).toBe('buku');
      expect(userThemeLook(id).tone).toBe(userThemeLook(id, 'hati').tone);
    }
    const tones = new Set(ids.map((id) => userThemeLook(id).tone));
    expect(tones.size).toBeGreaterThan(4);
    for (const tone of tones) expect(tone).toBeLessThan(TILE_COLOURS);
  });
});
