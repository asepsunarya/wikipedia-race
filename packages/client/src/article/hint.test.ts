import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Article } from './api';
import {
  HINT_MAX_LINKS,
  HINT_MAX_LOADS,
  HINT_TIMEOUT_MS,
  createHintFinder,
  followableTitles,
} from './hint';
import type { LinkingTo } from './hint';

const wiki = (title: string, text = title): string =>
  `<a href="/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}" title="${title}">${text}</a>`;

function article(title: string, body: string): Article {
  return { title, displayTitle: title, html: `<div class="mw-parser-output">${body}</div>` };
}

/** A wiki where each listed article links to the listed targets. */
function graph(links: Record<string, string[]>) {
  return vi.fn<LinkingTo>(async (titles, target) =>
    titles.filter((title) => (links[title] ?? []).includes(target)),
  );
}

/** Loads the articles of the same wiki: each one's text links to its targets, followably. */
function pages(links: Record<string, string[]>, bodies: Record<string, string> = {}) {
  return vi.fn(async (title: string) =>
    article(
      title,
      bodies[title] ?? `<p>${(links[title] ?? []).map((to) => wiki(to)).join(' ')}</p>`,
    ),
  );
}

/** A finder over one wiki, with the calls it made to it. */
function finderOver(links: Record<string, string[]>, bodies: Record<string, string> = {}) {
  const linkingTo = graph(links);
  const load = pages(links, bodies);
  return { linkingTo, load, finder: createHintFinder({ linkingTo, load }) };
}

afterEach(() => vi.useRealTimers());

describe('followableTitles', () => {
  it('lists the links the reader renders as followable, in order, each once', () => {
    const page = article(
      'Alfa',
      [
        `<p>${wiki('Beta')}, ${wiki('Gama', 'huruf gama')}, lagi ${wiki('Beta', 'beta')}.</p>`,
        '<p><a href="/w/index.php?title=Omega&amp;redlink=1" class="new">Omega</a>',
        '<a class="external" href="https://contoh.example/">luar</a>',
        `${wiki('Kategori:Huruf')} ${wiki('Alfa')} <a href="#Sejarah">ke bawah</a></p>`,
        `<div class="navbox">${wiki('Epsilon')}</div>`,
        `<sup class="reference">${wiki('Zeta')}</sup>`,
      ].join(''),
    );
    expect(followableTitles(page)).toEqual(['Beta', 'Gama']);
  });
});

describe('createHintFinder', () => {
  it('gives the target itself when the article links to it, without asking the wiki', async () => {
    const { finder, linkingTo, load } = finderOver({});
    const page = article('Gama', `<p>${wiki('Delta')} ${wiki('Zeta')}</p>`);
    expect(await finder.find(page, 'Zeta', 'Alfa')).toEqual({ kind: 'found', title: 'Zeta' });
    expect(linkingTo).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
  });

  it('one hop: gives the earliest link whose article links to the target', async () => {
    const { finder, linkingTo } = finderOver({ Gama: ['Zeta'], Delta: ['Zeta'], Beta: ['Delta'] });
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Delta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Delta' });
    expect(linkingTo.mock.calls[0]!.slice(0, 2)).toEqual([['Beta', 'Delta', 'Gama'], 'Zeta']);
  });

  it('none: no link of the article leads to the target', async () => {
    const { finder } = finderOver({ Beta: ['Delta'] });
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'none' });
    expect(await finder.find(article('Kosong', '<p>Tanpa tautan.</p>'), 'Zeta', undefined)).toEqual(
      { kind: 'none' },
    );
  });

  it('never a link the reader does not render as followable, even if it leads to the target', async () => {
    const { finder, linkingTo } = finderOver({ Epsilon: ['Zeta'], Omega: ['Zeta'] });
    const page = article(
      'Alfa',
      `<p>${wiki('Beta')} <a href="/wiki/Omega" class="new">Omega</a></p>` +
        `<div class="navbox">${wiki('Epsilon')} ${wiki('Zeta')}</div>`,
    );
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'none' });
    expect(linkingTo.mock.calls[0]![0]).toEqual(['Beta']);
  });

  it('skips the article the player came from, unless it is the only link that leads on', async () => {
    const { finder } = finderOver({ Beta: ['Zeta'], Gama: ['Zeta'] });
    const two = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(two, 'Zeta', 'Beta')).toEqual({ kind: 'found', title: 'Gama' });
    expect(await finder.find(two, 'Zeta', 'beta')).toEqual({ kind: 'found', title: 'Gama' });
    expect(await finder.find(two, 'Zeta', 'Delta')).toEqual({ kind: 'found', title: 'Beta' });
    const one = article('Delta', `<p>${wiki('Beta')} ${wiki('Epsilon')}</p>`);
    expect(await finder.find(one, 'Zeta', 'Beta')).toEqual({ kind: 'found', title: 'Beta' });
  });

  it('remembers the answer per article and target', async () => {
    const { finder, linkingTo } = finderOver({ Gama: ['Zeta'], Beta: ['Delta'] });
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    await finder.find(page, 'Zeta', undefined);
    await finder.find(page, 'Zeta', 'Gama');
    expect(linkingTo).toHaveBeenCalledTimes(1);
    expect(await finder.find(page, 'Delta', undefined)).toEqual({ kind: 'found', title: 'Beta' });
    expect(linkingTo).toHaveBeenCalledTimes(2);
  });

  it('asks in batches from the top of the article and stops once two links lead on', async () => {
    const titles = Array.from({ length: 400 }, (_, index) => `Judul ${index + 1}`);
    const page = article('Daftar', `<p>${titles.map((title) => wiki(title)).join(' ')}</p>`);
    const far = finderOver({ 'Judul 70': ['Zeta'], 'Judul 120': ['Zeta'], 'Judul 260': ['Zeta'] });
    expect(await far.finder.find(page, 'Zeta', 'Judul 70')).toEqual({
      kind: 'found',
      title: 'Judul 120',
    });
    expect(far.linkingTo.mock.calls.map(([batch]) => batch.length)).toEqual([50, 50, 50]);

    const beyond = finderOver({ 'Judul 350': ['Zeta'] });
    expect(await beyond.finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'none' });
    expect(beyond.linkingTo.mock.calls.flatMap(([batch]) => batch)).toHaveLength(HINT_MAX_LINKS);
  });

  it('a lookup that takes too long fails after the timeout and is tried afresh next time', async () => {
    vi.useFakeTimers();
    let hang = true;
    const signals: AbortSignal[] = [];
    const linkingTo = vi.fn<LinkingTo>((titles, _target, signal) => {
      signals.push(signal);
      return hang ? new Promise(() => {}) : Promise.resolve([...titles]);
    });
    const finder = createHintFinder({ linkingTo, load: pages({ Beta: ['Zeta'] }) });
    const page = article('Alfa', `<p>${wiki('Beta')}</p>`);
    const slow = finder.find(page, 'Zeta', undefined);
    const failed = expect(slow).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(HINT_TIMEOUT_MS);
    await failed;
    expect(signals[0]!.aborted).toBe(true);
    hang = false;
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Beta' });
  });

  it('a lookup the wiki fails is an error, not "none", and is not remembered', async () => {
    const linkingTo = vi
      .fn<LinkingTo>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(['Beta']);
    const finder = createHintFinder({ linkingTo, load: pages({ Beta: ['Zeta'] }) });
    const page = article('Alfa', `<p>${wiki('Beta')}</p>`);
    await expect(finder.find(page, 'Zeta', undefined)).rejects.toThrow('network');
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Beta' });
  });

  it('passes over a link whose article only links to the target where the reader shows no link', async () => {
    const links = { Beta: ['Zeta'], Gama: ['Zeta'], Delta: ['Zeta'] };
    const { finder, load } = finderOver(links, {
      Beta: `<p>Teks.</p><div class="navbox">${wiki('Zeta')}</div>`,
      Gama: `<p>Teks.</p><ol class="references"><li>${wiki('Zeta')}</li></ol>`,
    });
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')} ${wiki('Delta')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Delta' });
    expect(load.mock.calls.map(([title]) => title)).toEqual(['Beta', 'Gama', 'Delta']);
  });

  it('none when the only link that leads on does so from a block the reader strips', async () => {
    const { finder } = finderOver(
      { Beta: ['Zeta'] },
      { Beta: `<p>Teks.</p><div class="navbox">${wiki('Zeta')}</div>` },
    );
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'none' });
  });

  it('accepts a link to the target under another spelling of its title', async () => {
    const { finder } = finderOver({ Beta: ['Zeta'] }, { Beta: `<p>${wiki('zeta')}</p>` });
    const page = article('Alfa', `<p>${wiki('Beta')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Beta' });
  });

  it('opens at most three articles to check them, then answers none', async () => {
    const names = ['Beta', 'Gama', 'Delta', 'Epsilon'];
    const hidden = `<p>Teks.</p><div class="navbox">${wiki('Zeta')}</div>`;
    const { finder, load } = finderOver(Object.fromEntries(names.map((name) => [name, ['Zeta']])), {
      Beta: hidden,
      Gama: hidden,
      Delta: hidden,
    });
    const page = article('Alfa', `<p>${names.map((name) => wiki(name)).join(' ')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'none' });
    expect(load).toHaveBeenCalledTimes(HINT_MAX_LOADS);
  });

  it('checking the articles counts toward the same timeout', async () => {
    vi.useFakeTimers();
    const finder = createHintFinder({
      linkingTo: graph({ Beta: ['Zeta'] }),
      load: () => new Promise(() => {}),
    });
    const slow = finder.find(article('Alfa', `<p>${wiki('Beta')}</p>`), 'Zeta', undefined);
    const failed = expect(slow).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(HINT_TIMEOUT_MS);
    await failed;
  });
});

describe('the hint in a round with banned articles', () => {
  it('does not list a banned link as followable', () => {
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')} ${wiki('Delta')}</p>`);
    expect(followableTitles(page, ['gama'])).toEqual(['Beta', 'Delta']);
  });

  it('never gives a banned link, even when it is the only one that leads to the target', async () => {
    const { finder, linkingTo } = finderOver({ Beta: ['Zeta'], Gama: [] });
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined, ['Beta'])).toEqual({ kind: 'none' });
    expect(linkingTo.mock.calls[0]![0]).toEqual(['Gama']);
  });

  it('passes over the banned link for the next one that leads on', async () => {
    const { finder } = finderOver({ Beta: ['Zeta'], Gama: ['Zeta'] });
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined, ['Beta'])).toEqual({
      kind: 'found',
      title: 'Gama',
    });
  });

  it('does not count a link that redirects to a banned article as a way to the target', async () => {
    const linkingTo = graph({ Pintas: ['Zeta'], Gama: ['Zeta'] });
    const load = vi.fn(async (title: string) =>
      article(title === 'Pintas' ? 'Beta' : title, `<p>${wiki('Zeta')}</p>`),
    );
    const finder = createHintFinder({ linkingTo, load });
    const page = article('Alfa', `<p>${wiki('Pintas')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined, ['Beta'])).toEqual({
      kind: 'found',
      title: 'Gama',
    });
  });

  it('remembers a lookup per set of bans, so another round does not reuse it', async () => {
    const { finder } = finderOver({ Beta: ['Zeta'], Gama: ['Zeta'] });
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Beta' });
    expect(await finder.find(page, 'Zeta', undefined, ['Beta'])).toEqual({
      kind: 'found',
      title: 'Gama',
    });
  });
});
