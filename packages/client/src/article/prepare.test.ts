import { describe, expect, it } from 'vitest';
import { isArticleTitle } from '@wiki-sprint/shared';
import { prepareArticle } from './prepare';
import namespaces from './namespaces.json';
import fixture from './fixtures/nasi-goreng.parse.json';

const html = (s: string, current = 'Alfa') =>
  new DOMParser().parseFromString(prepareArticle(s, current, namespaces), 'text/html');

describe('prepareArticle', () => {
  it('removes scripts, event handlers, style tags and inline styles', () => {
    const out = prepareArticle(
      '<p onclick="x()" style="color:red">Halo<script>alert(1)</script><style>p{}</style><img src="x" onerror="y()"></p>',
      'Alfa',
      namespaces,
    );
    expect(out).not.toMatch(/<script|<style|onclick|onerror|style=/);
    expect(out).toContain('Halo');
  });

  it('removes frames, objects, embeds, forms and javascript URLs', () => {
    const doc = html(
      '<p>teks</p><iframe src="https://x.id"></iframe><object data="x"></object><embed src="x"><form action="x"><input><button>b</button></form><a href="javascript:alert(1)">js</a><svg onload="x()"><a href="javascript:alert(2)">s</a></svg>',
    );
    expect(doc.querySelectorAll('iframe, object, embed, form, input, button').length).toBe(0);
    expect(doc.body.innerHTML).not.toMatch(/javascript:|onload/);
    expect(doc.body.textContent).toContain('js');
  });

  it('turns article links into in-game links and everything else into plain text', () => {
    const doc = html(
      '<p><a href="/wiki/Beta" title="Beta">Beta</a> <a href="/w/index.php?title=Omega&action=edit&redlink=1" class="new">Omega</a> <a class="external text" href="https://x.id">luar</a> <a href="#Sejarah">ke bawah</a></p><h2 id="Sejarah">Sejarah</h2>',
    );
    const links = [...doc.querySelectorAll('a')];
    expect(
      links.map((a) => [
        a.textContent,
        a.dataset['wikiTitle'] ?? null,
        a.dataset['wikiAnchor'] ?? null,
        a.getAttribute('href'),
        a.getAttribute('role'),
        a.getAttribute('tabindex'),
      ]),
    ).toEqual([
      ['Beta', 'Beta', null, null, 'link', '0'],
      ['ke bawah', null, 'Sejarah', null, 'link', '0'],
    ]);
    expect(doc.body.textContent).toContain('Omega');
    expect(doc.body.textContent).toContain('luar');
  });

  it.each([
    ['AC/DC', '/wiki/AC/DC'],
    ['Apa Itu?', '/wiki/Apa_Itu%3F'],
    ['100%', '/wiki/100%25'],
    ['Tom & Jerry', '/wiki/Tom_%26_Jerry'],
    ['Python (bahasa pemrograman)', '/wiki/Python_(bahasa_pemrograman)'],
    ['"Weird" Al', '/wiki/%22Weird%22_Al'],
    ['Bahasa Jepang 日本語', '/wiki/Bahasa_Jepang_%E6%97%A5%E6%9C%AC%E8%AA%9E'],
  ])('round-trips the title %s into data-wiki-title', (title, href) => {
    const out = prepareArticle(`<a href="${href}">x</a>`, 'Alfa', namespaces);
    expect(out).toMatch(/data-wiki-title="/);
    const link = new DOMParser().parseFromString(out, 'text/html').querySelector('a');
    expect(link?.dataset['wikiTitle']).toBe(title);
  });

  it('hides edit links, references, navigation boxes, categories and the contents box', () => {
    const doc = html(
      '<span class="mw-editsection">[sunting]</span><sup class="reference"><a href="#cite_note-1">[1]</a></sup><div class="reflist">r</div><div class="navbox"><a href="/wiki/Epsilon">Epsilon</a></div><div class="catlinks">k</div><div id="toc" class="toc">isi</div><table class="ambox"><tr><td>x</td></tr></table><p>teks</p>',
    );
    expect(doc.body.textContent?.trim()).toBe('teks');
  });

  it('keeps Wikimedia images and drops others', () => {
    const doc = html(
      '<a href="/wiki/Berkas:A.png" class="mw-file-description"><img src="//upload.wikimedia.org/a.png" srcset="//upload.wikimedia.org/a2.png 2x"></a><img src="https://evil.example/x.png">',
    );
    const imgs = [...doc.querySelectorAll('img')];
    expect(imgs.map((i) => [i.getAttribute('src'), i.getAttribute('loading')])).toEqual([
      ['//upload.wikimedia.org/a.png', 'lazy'],
    ]);
    expect(doc.querySelector('a')).toBeNull();
  });

  it('keeps srcset only when every URL is a Wikimedia host', () => {
    const doc = html(
      '<img src="//upload.wikimedia.org/a.png" srcset="//upload.wikimedia.org/a2.png 2x"><img src="//upload.wikimedia.org/b.png" srcset="//upload.wikimedia.org/b2.png 2x, https://evil.example/b3.png 3x"><img src="https://wikimedia.org.evil.example/c.png"><img src="data:image/png;base64,AAAA">',
    );
    const imgs = [...doc.querySelectorAll('img')];
    expect(imgs.map((i) => i.getAttribute('srcset'))).toEqual([
      '//upload.wikimedia.org/a2.png 2x',
      null,
    ]);
  });

  it('wraps tables in a scroll container', () => {
    const doc = html('<table><tr><td>x</td></tr></table>');
    expect(doc.querySelector('div.wiki-scroll > table')).not.toBeNull();
  });

  it('handles a real article', () => {
    const doc = html(fixture.parse.text, fixture.parse.title);
    expect(
      doc.querySelectorAll(
        'script, style, [style], .navbox, .mw-editsection, .reflist, sup.reference, a[href]',
      ).length,
    ).toBe(0);
    const titles = [...doc.querySelectorAll<HTMLElement>('a[data-wiki-title]')].map(
      (a) => a.dataset['wikiTitle']!,
    );
    expect(titles.length).toBeGreaterThan(20);
    expect(titles.every((t) => isArticleTitle(t, namespaces))).toBe(true);
    expect(titles).toContain('Nasi');
  });
});
