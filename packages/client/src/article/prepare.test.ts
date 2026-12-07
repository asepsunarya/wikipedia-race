import { describe, expect, it, vi } from 'vitest';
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
      ['https://upload.wikimedia.org/a.png', 'lazy'],
    ]);
    expect(doc.querySelector('a')).toBeNull();
  });

  it('keeps srcset only when every URL is a Wikimedia host', () => {
    const doc = html(
      '<img src="//upload.wikimedia.org/a.png" srcset="//upload.wikimedia.org/a2.png 2x"><img src="//upload.wikimedia.org/b.png" srcset="//upload.wikimedia.org/b2.png 2x, https://evil.example/b3.png 3x"><img src="https://wikimedia.org.evil.example/c.png"><img src="data:image/png;base64,AAAA">',
    );
    const imgs = [...doc.querySelectorAll('img')];
    expect(imgs.map((i) => i.getAttribute('srcset'))).toEqual([
      'https://upload.wikimedia.org/a2.png 2x',
      null,
    ]);
  });

  it('drops content that Wikipedia hides with an inline style, before styles go', () => {
    for (const hidden of [
      'display:none',
      'DISPLAY : none !important',
      'visibility:hidden',
      'color:red; display: none',
    ]) {
      const doc = html(
        `<p>awal <span style="${hidden}">rahasia</span><span style="display:inline">tampak</span></p>`,
      );
      expect(doc.body.textContent, hidden).not.toContain('rahasia');
      expect(doc.body.textContent, hidden).toContain('awal tampak');
    }
  });

  it('keeps content whose style only looks like hiding', () => {
    const doc = html(
      '<p><span style="display:none-ish; content:\'display:none\'">tetap</span></p>',
    );
    expect(doc.body.textContent).toContain('tetap');
  });

  it('removes paragraphs and blocks left empty, but keeps blocks with images', () => {
    const doc = html(
      '<div class="mw-parser-output"><p>\n</p><p><span style="display:none">koordinat</span> </p>' +
        '<div><span></span></div><div><img src="//upload.wikimedia.org/a.png" alt=""></div><p>Isi</p></div>',
    );
    const blocks = [...doc.querySelectorAll('.mw-parser-output > *')].map((el) => el.outerHTML);
    expect(blocks).toEqual([expect.stringContaining('<img'), '<p>Isi</p>']);
  });

  it('removes empty filler before a hatnote and after the first heading, keeping the hatnote', () => {
    const doc = html(
      '<div class="mw-parser-output"><link rel="mw-deduplicated-inline-style">' +
        '<p class="mw-empty-elt">\n</p><div role="note" class="hatnote navigation-not-searchable">' +
        'Untuk kegunaan lain, lihat <a href="/wiki/Beta" title="Beta">Beta</a>.</div>' +
        '<p>Pembuka.</p><div class="mw-heading mw-heading2"><h2 id="Sejarah">Sejarah</h2></div>' +
        '<p class="mw-empty-elt"></p><p> </p><p>Isi sejarah.</p></div>',
    );
    const blocks = [...doc.querySelectorAll('.mw-parser-output > *')].map(
      (el) => el.className || el.tagName.toLowerCase(),
    );
    expect(blocks).toEqual(['hatnote', 'p', 'mw-heading', 'p']);
    expect(doc.querySelector('.hatnote')?.textContent).toBe('Untuk kegunaan lain, lihat Beta.');
    expect(doc.querySelector('.mw-empty-elt')).toBeNull();
  });

  it('keeps only the class names the article stylesheet styles', () => {
    const doc = html(
      '<div class="mw-parser-output"><div class="hatnote hidden">Lihat juga ' +
        '<a href="/wiki/Beta" class="mw-redirect fixed">Beta</a>.</div>' +
        '<p class="btn sr-only label num band">Teks</p>' +
        '<table class="infobox wikitable"><tbody><tr><td class="infobox-image fixed">x</td></tr></tbody></table>' +
        '<a href="/wiki/Omega" class="new">Omega</a>' +
        '<div class="navbox">Kotak</div></div>',
    );
    const classes = [...doc.querySelectorAll('[class]')].map((el) => el.getAttribute('class'));
    expect(classes).toEqual([
      'mw-parser-output',
      'hatnote',
      'wiki-scroll',
      'infobox',
      'infobox-image',
    ]);
    expect(doc.querySelector('p')?.hasAttribute('class')).toBe(false);
    expect(doc.querySelector('[data-wiki-title="Beta"]')).not.toBeNull();
    expect(doc.querySelector('[data-wiki-title="Omega"]')).toBeNull();
    expect(doc.body.textContent).not.toContain('Kotak');
  });

  it('wraps tables in a scroll container', () => {
    const doc = html('<table><tr><td>x</td></tr></table>');
    expect(doc.querySelector('div.wiki-scroll > table')).not.toBeNull();
  });

  it('handles a real article', () => {
    const doc = html(fixture.parse.text, fixture.parse.title);
    expect(
      doc.querySelectorAll(
        'script, style, [style], .navbox, .mw-editsection, .reflist, sup.reference, [href]',
      ).length,
    ).toBe(0);
    const titles = [...doc.querySelectorAll<HTMLElement>('a[data-wiki-title]')].map(
      (a) => a.dataset['wikiTitle']!,
    );
    expect(titles.length).toBeGreaterThan(20);
    expect(titles.every((t) => isArticleTitle(t, namespaces))).toBe(true);
    expect(titles).toContain('Nasi');
    const empty = [...doc.querySelectorAll('p, div')].filter(
      (el) => el.textContent?.trim() === '' && el.querySelector('img, table, hr') === null,
    );
    expect(empty).toEqual([]);
  });

  describe('untrusted markup', () => {
    const NAVIGATING = ['href', 'xlink:href', 'formaction', 'action', 'ping', 'target'];
    const navigating = (doc: Document) =>
      [...doc.querySelectorAll('*')].flatMap((el) =>
        el.getAttributeNames().filter((n) => NAVIGATING.includes(n)),
      );
    const imageUrls = (doc: Document) =>
      [...doc.querySelectorAll('img')].map((i) => [
        i.getAttribute('src'),
        i.getAttribute('srcset'),
      ]);

    it('removes image maps and their areas', () => {
      for (const raw of [
        '<img src="//upload.wikimedia.org/a.png" usemap="#m"><map name="m"><area shape="rect" coords="0,0,999,999" href="https://evil.example/"></map>',
        '<map><area href="/wiki/Beta"></map>',
      ]) {
        const doc = html(raw);
        expect(doc.querySelectorAll('map, area, [usemap]').length).toBe(0);
        expect(navigating(doc)).toEqual([]);
      }
    });

    it('removes background images from tables and cells', () => {
      const doc = html(
        '<table background="https://evil.example/bg.png"><tr><td background="https://evil.example/bg.png">x</td></tr></table>',
      );
      expect(doc.querySelectorAll('[background]').length).toBe(0);
      expect(doc.body.innerHTML).not.toContain('evil.example');
    });

    it('removes inline SVG and MathML', () => {
      const doc = html(
        '<p>t</p><svg><image href="https://evil.example/s.png"></image><filter><feImage href="https://evil.example/f.png"></feImage></filter><a xlink:href="https://evil.example/">x</a></svg><math href="https://evil.example/"><mi>x</mi></math>',
      );
      expect(doc.querySelectorAll('svg, image, feImage, math').length).toBe(0);
      expect(doc.body.innerHTML).not.toContain('evil.example');
      expect(navigating(doc)).toEqual([]);
    });

    it('drops a srcset with a foreign candidate after a bare comma', () => {
      const doc = html(
        '<img src="//upload.wikimedia.org/a.png" srcset="//upload.wikimedia.org/a.png 1x,https://evil.example/b.png 2x">',
      );
      expect(imageUrls(doc)).toEqual([['https://upload.wikimedia.org/a.png', null]]);
    });

    it('keeps a srcset whose URL contains a comma, rewritten to https', () => {
      const doc = html(
        '<img src="//upload.wikimedia.org/a.png" srcset="//upload.wikimedia.org/thumb/a,b.png 1.5x, //upload.wikimedia.org/c.png 2x">',
      );
      expect(imageUrls(doc)).toEqual([
        [
          'https://upload.wikimedia.org/a.png',
          'https://upload.wikimedia.org/thumb/a,b.png 1.5x, https://upload.wikimedia.org/c.png 2x',
        ],
      ]);
    });

    it('removes an image whose src is http, foreign, or a look-alike host', () => {
      for (const src of [
        'http://upload.wikimedia.org/x.png',
        'https://upload.wikimedia.org.evil.example/x.png',
        'https://evil.example/upload.wikimedia.org/x.png',
        '//upload.wikimedia.org.evil.example/x.png',
        '//evil.example/upload.wikimedia.org/x.png',
        'https://evil.example/x.png',
      ]) {
        expect(html(`<img src="${src}">`).querySelectorAll('img').length, src).toBe(0);
      }
    });

    it('keeps a protocol-relative Wikimedia image, rewritten to https', () => {
      expect(imageUrls(html('<img src="//upload.wikimedia.org/x.png">'))).toEqual([
        ['https://upload.wikimedia.org/x.png', null],
      ]);
    });

    it('unwraps picture and drops source', () => {
      const doc = html(
        '<picture><source srcset="https://evil.example/a.png"><img src="//upload.wikimedia.org/a.png"></picture>',
      );
      expect(doc.querySelectorAll('picture, source').length).toBe(0);
      expect(doc.querySelectorAll('img').length).toBe(1);
    });

    it('strips every data-wiki- attribute that arrives with the HTML', () => {
      const doc = html(
        '<span data-wiki-titlex="X" data-wiki-target="Y" data-wiki-title="Z" data-wiki-anchor="A">t</span>',
      );
      const span = doc.querySelector('span');
      expect(span?.getAttributeNames()).toEqual([]);
    });

    it('leaves no classic payload behind', () => {
      const doc = html(
        '<img src=x onerror="alert(1)"><a href="javascript:alert(1)">j</a><iframe src="https://evil.example"></iframe><form action="https://evil.example"><input formaction="https://evil.example"></form><base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=https://evil.example"><object data="x"></object><embed src="x"><link rel="stylesheet" href="https://evil.example/s.css"><style>p{}</style><a href="/wiki/Beta" ping="https://evil.example" target="_blank">b</a><p>ok</p>',
      );
      expect(
        doc.querySelectorAll('iframe, form, input, base, meta, object, embed, link, style, img')
          .length,
      ).toBe(0);
      expect(navigating(doc)).toEqual([]);
      const attrs = [...doc.querySelectorAll('*')].flatMap((el) => el.getAttributeNames());
      expect(attrs.filter((n) => n.startsWith('on'))).toEqual([]);
      expect(doc.body.innerHTML).not.toMatch(/javascript:|evil\.example/);
      expect(doc.body.textContent).toContain('ok');
    });

    it('works in an inert document and never touches the live one', () => {
      const spies = [
        vi.spyOn(document, 'createElement'),
        vi.spyOn(document, 'adoptNode'),
        vi.spyOn(document, 'importNode'),
        vi.spyOn(document, 'createDocumentFragment'),
      ];
      const before = document.documentElement.outerHTML;
      prepareArticle(
        '<img src="https://evil.example/track.png"><p>x</p><table><tr><td><a href="/wiki/Beta">b</a></td></tr></table>',
        'Alfa',
        namespaces,
      );
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
      expect(document.documentElement.outerHTML).toBe(before);
      vi.restoreAllMocks();
    });
  });

  describe('links to an article the round forbids', () => {
    const LABEL = 'Artikel terlarang di ronde ini';
    const banned = (titles: string[], body: string) =>
      new DOMParser().parseFromString(
        prepareArticle(body, 'Alfa', namespaces, { titles, label: LABEL }),
        'text/html',
      );
    const BODY =
      '<p><a href="/wiki/Jawa_Barat#Sejarah" title="Jawa Barat">provinsi itu</a> <a href="/wiki/Beta" title="Beta">Beta</a> <a href="/wiki/Gama" title="Gama">Gama</a></p>';

    it('stay as text that says why, with no title to follow and no place in the tab order', () => {
      const doc = banned(['jawa_Barat', 'Gama'], BODY);
      const links = [...doc.querySelectorAll('a')];
      expect(links.map((a) => a.dataset['wikiTitle'] ?? null)).toEqual([null, 'Beta', null]);
      for (const link of [links[0]!, links[2]!]) {
        expect(link.hasAttribute('data-wiki-banned')).toBe(true);
        expect(link.getAttribute('aria-disabled')).toBe('true');
        expect(link.getAttribute('role')).toBe('link');
        expect(link.getAttribute('title')).toBe(LABEL);
        expect(link.hasAttribute('tabindex')).toBe(false);
        expect(link.hasAttribute('href')).toBe(false);
      }
      expect(links[0]!.textContent).toBe('provinsi itu');
      expect(links[1]!.hasAttribute('data-wiki-banned')).toBe(false);
      expect(links[1]!.hasAttribute('aria-disabled')).toBe(false);
    });

    it('are ordinary links in a round that forbids nothing, or something else', () => {
      for (const titles of [[], ['Delta']]) {
        const doc = banned(titles, BODY);
        expect(doc.querySelectorAll('[data-wiki-title]')).toHaveLength(3);
        expect(doc.querySelectorAll('[data-wiki-banned]')).toHaveLength(0);
      }
    });

    it('cannot be forged by the article itself', () => {
      const doc = banned([], '<p><a href="/wiki/Beta" data-wiki-banned="">Beta</a></p>');
      expect(doc.querySelectorAll('[data-wiki-banned]')).toHaveLength(0);
      expect(doc.querySelector('a')!.dataset['wikiTitle']).toBe('Beta');
    });
  });
});
