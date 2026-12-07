import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME_ICON,
  THEME_ICONS,
  isUserThemeId,
  mayBeArticleTitle,
  userThemeId,
  userThemeInputSchema,
  userThemeKey,
  userThemeProblem,
  userThemeSummarySchema,
} from './user-themes';

const UUID = '3f2b8c1e-9a4d-4e6f-8b7a-0c1d2e3f4a5b';
const titles = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `Artikel ${index + 1}`);

function problemOf(input: unknown): string | null {
  const parsed = userThemeInputSchema.safeParse(input);
  return parsed.success ? null : userThemeProblem(parsed.error.issues);
}

describe('themes made by people: the shared rules', () => {
  it('tells the id of such a theme from any other, and finds its key', () => {
    expect(userThemeId(UUID)).toBe(`u:${UUID}`);
    expect(userThemeKey(`u:${UUID}`)).toBe(UUID);
    expect(isUserThemeId(`u:${UUID}`)).toBe(true);
    for (const other of ['bawaan:makanan', UUID, `u:${UUID}x`, 'u:', `U:${UUID}`, `u:${UUID}\n`])
      expect(userThemeKey(other)).toBeNull();
    expect(isUserThemeId('bawaan:makanan')).toBe(false);
  });

  it('tidies the text and puts every title in the form the game compares', () => {
    const parsed = userThemeInputSchema.parse({
      name: '  Kuliner \n Nusantara ',
      description: '',
      articles: ['nasi_goreng', ' Soto  ayam ', ...titles(6)],
      extra: 'ignored',
    });
    expect(parsed).toEqual({
      name: 'Kuliner Nusantara',
      description: '',
      articles: ['Nasi goreng', 'Soto ayam', ...titles(6)],
      icon: 'buku',
    });
  });

  it('offers eighteen icons, the book among them as the default', () => {
    expect(THEME_ICONS).toHaveLength(18);
    expect(new Set(THEME_ICONS).size).toBe(18);
    expect(DEFAULT_THEME_ICON).toBe('buku');
    expect(THEME_ICONS).toContain(DEFAULT_THEME_ICON);
  });

  it('takes every icon of the set, gives a theme sent without one the default, and refuses any other', () => {
    const theme = { name: 'Kuliner', description: '', articles: titles(8) };
    for (const icon of THEME_ICONS)
      expect(userThemeInputSchema.parse({ ...theme, icon }).icon).toBe(icon);
    expect(userThemeInputSchema.parse(theme).icon).toBe('buku');
    for (const icon of ['naga', 'Buku', '', ' buku', null, 3, ['buku']])
      expect(problemOf({ ...theme, icon })).toBe('shape');
  });

  it('reads a listed theme whose icon it does not know as one with the default icon', () => {
    const listed = {
      id: `u:${UUID}`,
      name: 'Kuliner',
      description: '',
      articleCount: 8,
      owner: 'Rani',
      mine: false,
    };
    expect(userThemeSummarySchema.parse({ ...listed, icon: 'roket' }).icon).toBe('roket');
    expect(userThemeSummarySchema.parse({ ...listed, icon: 'belum-ada' }).icon).toBe('buku');
    expect(userThemeSummarySchema.parse(listed).icon).toBe('buku');
  });

  it.each([
    ['Pengguna:X/y', 'title-not-article'],
    ['pengguna pembicaraan:X', null],
    ['Istimewa:Keluar', 'title-not-article'],
    ['istimewa : Keluar', 'title-not-article'],
    ['Kategori:Huruf', 'title-not-article'],
    ['wp:Bantuan', 'title-not-article'],
    ['en:Foo', 'title-not-article'],
    ['EN:Foo', 'title-not-article'],
    ['jv:Kopi', 'title-not-article'],
    ['a|b', 'title-invalid'],
    ['Alfa#Sejarah', 'title-invalid'],
    ['<b>Alfa', 'title-invalid'],
    ['Alfa>', 'title-invalid'],
    ['[[Alfa]]', 'title-invalid'],
    ['{{Alfa}}', 'title-invalid'],
    [':Alfa', 'title-invalid'],
    [' :Kategori:Huruf', 'title-invalid'],
    ['/etc/passwd', 'title-invalid'],
    ['../x', 'title-invalid'],
    ['Alfa/../../x', 'title-invalid'],
    ['\u202EaflA', 'title-invalid'],
    ['Al\u200Bfa', 'title-invalid'],
    ['Al\tfa', 'title-invalid'],
  ])('refuses the title %j, which no article of the main namespace has', (title, problem) => {
    const input = { name: 'Tema', description: '', articles: [...titles(8), title] };
    expect(problemOf(input)).toBe(problem);
  });

  it.each([
    'Star Wars: Episode IV',
    'CSI: Miami',
    'AC/DC',
    '2001: A Space Odyssey',
    'Tokyo Ghoul:re',
    'Soto ayam (Lamongan)',
    "Qur'an",
    'Çatalhöyük',
    '東京',
    'A.. B',
  ])('takes the title %j, which an article may have', (title) => {
    const input = { name: 'Tema', description: '', articles: [...titles(8), title] };
    expect(problemOf(input)).toBeNull();
    expect(mayBeArticleTitle(title)).toBe(true);
  });

  it('counts characters, not code units, in a name', () => {
    const base = { description: '', articles: titles(8) };
    expect(problemOf({ ...base, name: '𝔸𝔹ℂ' })).toBeNull();
    expect(problemOf({ ...base, name: '𝔸'.repeat(40) })).toBeNull();
    expect(problemOf({ ...base, name: '𝔸'.repeat(41) })).toBe('name-length');
  });

  it('names the first problem in the order of the form', () => {
    expect(problemOf({ name: 'a', description: 'd'.repeat(121), articles: [] })).toBe(
      'name-length',
    );
    expect(problemOf({ name: 'Tema', description: 'd'.repeat(121), articles: [] })).toBe(
      'description-length',
    );
    expect(problemOf({ name: 'Tema', description: '', articles: ['Alfa', 'alfa'] })).toBe(
      'articles-count',
    );
    expect(
      problemOf({ name: 'Tema', description: '', articles: [...titles(8), 'artikel_1'] }),
    ).toBe('articles-duplicate');
    expect(problemOf({ name: 'Tema', description: '', articles: [...titles(8), '\ud800'] })).toBe(
      'title-invalid',
    );
    expect(problemOf(null)).toBe('shape');
  });
});
