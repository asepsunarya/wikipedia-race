export const LINKS: Record<string, string[]> = {
  Alfa: ['Beta', 'Gama'],
  Beta: ['Delta', 'Alfa'],
  Gama: ['Delta', 'Zeta'],
  Delta: ['Epsilon', 'Beta'],
  Epsilon: ['Alfa'],
  Zeta: ['Epsilon'],
  // Two articles nothing links to: no route of another test passes through them.
  Omikron: ['Alfa'],
  Sigma: ['Omikron'],
};

export const REDIRECTS: Record<string, string> = { 'Beta lama': 'Beta' };

export type ParseAnswer =
  | {
      parse: {
        title: string;
        pageid: number;
        displaytitle: string;
        text: string;
        redirects: { from: string; to: string }[];
      };
    }
  | { error: { code: 'missingtitle'; info: string } };

function href(title: string): string {
  return `/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

function link(title: string, text = title): string {
  return `<a href="${href(title)}" title="${title}">${text}</a>`;
}

function heading(id: string, text: string): string {
  return (
    `<div class="mw-heading mw-heading2"><h2 id="${id}">${text}</h2>` +
    `<span class="mw-editsection"><span class="mw-editsection-bracket">[</span>` +
    `<a href="/w/index.php?title=X&amp;action=edit&amp;section=1" title="Sunting bagian">sunting</a>` +
    `<span class="mw-editsection-bracket">]</span></span></div>`
  );
}

function alfaExtras(): string {
  return [
    '<p>Huruf berikutnya belum punya artikel: ',
    '<a href="/w/index.php?title=Omega&amp;action=edit&amp;redlink=1" class="new" title="Omega (halaman belum tersedia)">Omega</a>. ',
    'Bacaan lain ada di <a rel="nofollow" class="external text" href="https://contoh.example/alfa">Situs luar</a>. ',
    'Pindah <a href="#Sejarah">ke bawah</a> untuk sejarahnya, atau buka ',
    '<a href="/wiki/Beta_lama" class="mw-redirect" title="Beta lama">Beta lama</a>.</p>',
    '<p onclick="window.__xss = 2">Paragraf ini membawa atribut onclick.</p>',
    '<script>window.__xss = 1</script>',
    '<figure typeof="mw:File/Thumb"><a href="/wiki/Berkas:X.png" class="mw-file-description">',
    '<img src="//upload.wikimedia.org/x.png" width="1" height="1" alt="Gambar uji"></a>',
    '<figcaption>Gambar uji</figcaption></figure>',
    '<table class="wikitable" width="1200" style="width:1200px"><tbody><tr>',
    '<th>Kolom pertama</th><th>Kolom kedua</th><th>Kolom ketiga</th></tr>',
    '<tr><td>Isi tabel yang sangat lebar</td><td>untuk menguji</td><td>gulir ke samping</td></tr>',
    '</tbody></table>',
    heading('Sejarah', 'Sejarah'),
    '<p>Bagian sejarah huruf Alfa.</p>',
    '<div class="navbox" role="navigation"><table><tbody><tr><td>',
    `Kotak navigasi: ${link('Epsilon')}</td></tr></tbody></table></div>`,
    `<p>${link('Kategori:Huruf')}</p>`,
  ].join('');
}

/** How many numbered paragraphs make Beta long enough to scroll on any screen. */
export const BETA_PARAGRAPHS = 40;

/** Beta is the one long article: numbered paragraphs, so a test can tell where a page is scrolled. */
function betaExtras(): string {
  return Array.from(
    { length: BETA_PARAGRAPHS },
    (_, index) =>
      `<p>Paragraf panjang ${index + 1}. Huruf Beta dipakai di banyak bidang, ` +
      'dari matematika sampai fisika, dan paragraf ini hanya mengisi halaman.</p>',
  ).join('');
}

function articleHtml(title: string, links: string[]): string {
  const prose = links.map((target) => link(target)).join(' dan ');
  const body = [
    `<p><b>${title}</b> adalah artikel uji Wiki Sprint. Artikel ini menautkan ke ${prose}.</p>`,
    title === 'Alfa' ? alfaExtras() : '',
    title === 'Beta' ? betaExtras() : '',
  ].join('');
  return `<div class="mw-content-ltr mw-parser-output" lang="id" dir="ltr">${body}</div>`;
}

export function canonicalTitle(title: string): string | null {
  const spaced = title.replace(/_/g, ' ').trim();
  const resolved = REDIRECTS[spaced] ?? spaced;
  return resolved in LINKS ? resolved : null;
}

export function parseResponse(title: string): ParseAnswer {
  const canonical = canonicalTitle(title);
  if (canonical === null)
    return { error: { code: 'missingtitle', info: "The page you specified doesn't exist." } };
  const spaced = title.replace(/_/g, ' ').trim();
  return {
    parse: {
      title: canonical,
      pageid: Object.keys(LINKS).indexOf(canonical) + 1,
      displaytitle: `<span class="mw-page-title-main">${canonical}</span>`,
      text: articleHtml(canonical, LINKS[canonical] ?? []),
      redirects: spaced === canonical ? [] : [{ from: spaced, to: canonical }],
    },
  };
}

/** The titles to click, in order, to get from `from` to `to` (excludes `from`). */
export function pathBetween(from: string, to: string): string[] {
  const previous = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  while (queue.length > 0) {
    const title = queue.shift()!;
    if (title === to) break;
    for (const next of LINKS[title] ?? []) {
      if (previous.has(next)) continue;
      previous.set(next, title);
      queue.push(next);
    }
  }
  if (!previous.has(to)) throw new Error(`No path from ${from} to ${to}`);
  const path: string[] = [];
  for (let at: string | null = to; at !== null && at !== from; at = previous.get(at) ?? null)
    path.unshift(at);
  return path;
}
