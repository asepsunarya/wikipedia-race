import { describe, expect, it } from 'vitest';
import { classifyLink } from './links';
import namespaces from './namespaces.json';

describe('classifyLink', () => {
  it.each([
    [
      { href: '/wiki/Beta', className: '' },
      { kind: 'article', title: 'Beta' },
    ],
    [
      { href: '/wiki/Beta_lama', className: 'mw-redirect' },
      { kind: 'article', title: 'Beta lama' },
    ],
    [
      { href: '/wiki/C%2B%2B', className: '' },
      { kind: 'article', title: 'C++' },
    ],
    [
      { href: '/wiki/Star_Wars:_Episode_IV', className: '' },
      { kind: 'article', title: 'Star Wars: Episode IV' },
    ],
    [
      { href: '#Sejarah', className: '' },
      { kind: 'anchor', fragment: 'Sejarah' },
    ],
    [
      { href: '/wiki/Alfa#Sejarah', className: '' },
      { kind: 'anchor', fragment: 'Sejarah' },
    ],
    [{ href: '/wiki/Alfa', className: 'mw-selflink' }, { kind: 'off' }],
    [{ href: '/wiki/Alfa', className: '' }, { kind: 'off' }],
    [{ href: '/w/index.php?title=Omega&action=edit&redlink=1', className: 'new' }, { kind: 'off' }],
    [{ href: 'https://example.com/', className: 'external text' }, { kind: 'off' }],
    [{ href: '//en.wikipedia.org/wiki/Beta', className: 'extiw' }, { kind: 'off' }],
    [{ href: '/wiki/Kategori:Huruf', className: '' }, { kind: 'off' }],
    [{ href: '/wiki/Berkas:A.svg', className: 'mw-file-description' }, { kind: 'off' }],
    [{ href: null, className: '' }, { kind: 'off' }],
  ])('classifyLink(%j) -> %j', (link, out) => {
    expect(classifyLink(link, 'Alfa', namespaces)).toEqual(out);
  });
});
