import { describe, expect, it } from 'vitest';
import { articleUrl, isArticleTitle, normalizeTitle, sameTitle, titleFromHref } from './titles';

const NS = [
  'Kategori',
  'Berkas',
  'Templat',
  'Wikipedia',
  'WP',
  'Bantuan',
  'Portal',
  'Istimewa',
  'Pembicaraan',
  'Pembicaraan Pengguna',
];

describe('normalizeTitle', () => {
  it.each([
    ['nasi_goreng', 'Nasi goreng'],
    ['  Albert   Einstein ', 'Albert Einstein'],
    ['Teorema_Pythagoras#Bukti', 'Teorema Pythagoras'],
    ['élan', 'Élan'],
    ['iPhone', 'IPhone'],
  ])('normalizeTitle(%s) → %s', (raw, out) => expect(normalizeTitle(raw)).toBe(out));
});

describe('sameTitle', () => {
  it('ignores underscores and first-letter case', () => {
    expect(sameTitle('Nasi_goreng', 'nasi goreng')).toBe(true);
    expect(sameTitle('Jawa', 'Jawa (pulau)')).toBe(false);
  });
});

describe('titleFromHref', () => {
  it.each([
    ['/wiki/Nasi_goreng_(Indonesia)', 'Nasi goreng (Indonesia)'],
    ['/wiki/AC/DC', 'AC/DC'],
    ['/wiki/Apa_Itu%3F', 'Apa Itu?'],
    ['/wiki/C%2B%2B#Sejarah', 'C++'],
    ['/wiki/100%25', '100%'],
    ['/wiki/X?action=edit', 'X'],
    ['/wiki/', null],
    ['/w/index.php?title=X&action=edit&redlink=1', null],
    ['https://example.com/wiki/X', null],
    ['/wiki/%E0%A4%A', null],
    ['#cite_note-1', null],
  ])('titleFromHref(%s) → %s', (href, out) => expect(titleFromHref(href)).toBe(out));
});

describe('isArticleTitle', () => {
  it.each([
    ['Kategori:Makanan', false],
    ['kategori:Makanan', false],
    ['Pembicaraan_Pengguna:X', false],
    ['WP:Pemastian', false],
    ['Berkas:A.svg', false],
    ['Star Wars: Episode IV', true],
    ['Nasi goreng', true],
  ])('isArticleTitle(%s) → %s', (title, out) => expect(isArticleTitle(title, NS)).toBe(out));
});

describe('articleUrl', () => {
  it('never throws, even for a title that is not well-formed Unicode', () => {
    expect(() => articleUrl('A\uD800')).not.toThrow();
    expect(articleUrl('A\uD800')).toBe('https://id.wikipedia.org/wiki/A%EF%BF%BD');
  });

  it('encodes the title for id.wikipedia.org', () => {
    expect(articleUrl('Nasi goreng (Indonesia)')).toBe(
      'https://id.wikipedia.org/wiki/Nasi_goreng_(Indonesia)',
    );
    expect(articleUrl('Apa Itu?')).toBe('https://id.wikipedia.org/wiki/Apa_Itu%3F');
  });
});
