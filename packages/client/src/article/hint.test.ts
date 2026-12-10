import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Article } from './api';
import {
  HINT_BRIDGE_MAX_LOADS,
  HINT_MAX_BRIDGES,
  HINT_MAX_LINKS,
  HINT_MAX_LOADS,
  HINT_QUERIES_AT_ONCE,
  HINT_TIMEOUT_MS,
  createHintFinder,
  followableTitles,
} from './hint';
import type { LinkedFrom, LinkingTo, LinksAmong } from './hint';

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

/** The articles of the same wiki that link to the target, in the order they are listed. */
function inbound(links: Record<string, string[]>) {
  return vi.fn<LinkedFrom>(async (target) =>
    Object.keys(links).filter((title) => links[title]!.includes(target)),
  );
}

/** For each asked article of the same wiki, the ones among `targets` it links to. */
function among(links: Record<string, string[]>) {
  return vi.fn<LinksAmong>(async (titles, targets) => {
    const linking = new Map<string, string[]>();
    for (const title of titles) {
      const hits = targets.filter((to) => (links[title] ?? []).includes(to));
      if (hits.length > 0) linking.set(title, hits);
    }
    return linking;
  });
}

/** A wiki where no article links to the target: the search one step further finds nothing. */
const noBridges = {
  linkedFrom: async (): Promise<string[]> => [],
  linksAmong: async (): Promise<Map<string, string[]>> => new Map(),
};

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
  const linkedFrom = inbound(links);
  const linksAmong = among(links);
  const load = pages(links, bodies);
  const finder = createHintFinder({ linkingTo, linkedFrom, linksAmong, load });
  return { linkingTo, linkedFrom, linksAmong, load, finder };
}

/** A promise settled by hand, to decide which answer arrives first. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const numbered = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `Judul ${index + 1}`);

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
    const finder = createHintFinder({ ...noBridges, linkingTo, load: pages({ Beta: ['Zeta'] }) });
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
    const finder = createHintFinder({ ...noBridges, linkingTo, load: pages({ Beta: ['Zeta'] }) });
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
      ...noBridges,
      linkingTo: graph({ Beta: ['Zeta'] }),
      load: () => new Promise(() => {}),
    });
    const slow = finder.find(article('Alfa', `<p>${wiki('Beta')}</p>`), 'Zeta', undefined);
    const failed = expect(slow).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(HINT_TIMEOUT_MS);
    await failed;
  });
});

describe('the hint when the target is three steps away', () => {
  it('gives the link whose article links to an article that links to the target', async () => {
    const { finder, linkedFrom, linksAmong } = finderOver({
      Beta: ['Epsilon'],
      Gama: ['Delta'],
      Delta: ['Zeta'],
    });
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Gama' });
    expect(linkedFrom.mock.calls[0]![0]).toBe('Zeta');
    expect(linksAmong.mock.calls[0]!.slice(0, 2)).toEqual([['Beta', 'Gama'], ['Delta']]);
  });

  it('does not look a step further when a link already leads to the target', async () => {
    const { finder, linkedFrom, linksAmong } = finderOver({
      Beta: ['Delta'],
      Gama: ['Zeta'],
      Delta: ['Zeta'],
    });
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Gama' });
    expect(linkedFrom).not.toHaveBeenCalled();
    expect(linksAmong).not.toHaveBeenCalled();
  });

  it('none when nothing links to the target, without asking about the links again', async () => {
    const { finder, linksAmong } = finderOver({ Beta: ['Delta'] });
    const page = article('Alfa', `<p>${wiki('Beta')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'none' });
    expect(linksAmong).not.toHaveBeenCalled();
  });

  it('asks about at most fifty of the articles that link to the target, the first ones', async () => {
    const bridges = numbered(80);
    const links = Object.fromEntries(bridges.map((bridge) => [bridge, ['Zeta']]));
    const { finder, linksAmong } = finderOver({ ...links, Beta: ['Judul 60'], Gama: ['Judul 7'] });
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Gama' });
    expect(linksAmong.mock.calls[0]![1]).toEqual(bridges.slice(0, HINT_MAX_BRIDGES));
  });

  it('passes over a link whose article shows no followable link to the bridge', async () => {
    const { finder } = finderOver(
      { Beta: ['Delta'], Gama: ['Delta'], Delta: ['Zeta'] },
      { Beta: `<p>Teks.</p><div class="navbox">${wiki('Delta')}</div>` },
    );
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Gama' });
  });

  it('passes over a bridge that only links to the target where the reader shows no link', async () => {
    const { finder } = finderOver(
      { Beta: ['Delta'], Gama: ['Epsilon'], Delta: ['Zeta'], Epsilon: ['Zeta'] },
      { Delta: `<p>Teks.</p><div class="navbox">${wiki('Zeta')}</div>` },
    );
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Gama' });
  });

  it('tries the next bridge of the same link when the first one does not lead on', async () => {
    const { finder } = finderOver(
      { Beta: ['Delta', 'Epsilon'], Delta: ['Zeta'], Epsilon: ['Zeta'] },
      { Delta: `<p>Teks.</p><div class="navbox">${wiki('Zeta')}</div>` },
    );
    const page = article('Alfa', `<p>${wiki('Beta')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Beta' });
  });

  it('tries first the bridge that fewest of the links name: the others are mostly navigation', async () => {
    const hidden = `<p>Teks.</p><div class="navbox">${wiki('Negara')}</div>`;
    const { finder, load } = finderOver(
      {
        Beta: ['Negara'],
        Gama: ['Negara'],
        Delta: ['Negara'],
        Epsilon: ['Negara', 'Eta'],
        Negara: ['Zeta'],
        Eta: ['Zeta'],
      },
      { Beta: hidden, Gama: hidden, Delta: hidden },
    );
    const names = ['Beta', 'Gama', 'Delta', 'Epsilon'];
    const page = article('Alfa', `<p>${names.map((name) => wiki(name)).join(' ')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Epsilon' });
    expect(load.mock.calls.map(([title]) => title)).toEqual(['Epsilon', 'Eta']);
  });

  it('opens the link and its bridge together', async () => {
    const opened: string[] = [];
    const waiting = deferred<void>();
    const links = { Beta: ['Delta'], Delta: ['Zeta'] };
    const load = pages(links);
    const finder = createHintFinder({
      linkingTo: graph(links),
      linkedFrom: inbound(links),
      linksAmong: among(links),
      load: async (title) => {
        opened.push(title);
        await waiting.promise;
        return load(title);
      },
    });
    const found = finder.find(article('Alfa', `<p>${wiki('Beta')}</p>`), 'Zeta', undefined);
    await vi.waitFor(() => expect(opened).toEqual(['Beta', 'Delta']));
    waiting.resolve();
    expect(await found).toEqual({ kind: 'found', title: 'Beta' });
  });

  it('opens at most four articles to check them, then answers none', async () => {
    const names = ['Beta', 'Gama', 'Delta', 'Epsilon'];
    const links: Record<string, string[]> = {};
    const bodies: Record<string, string> = {};
    for (const name of names) {
      links[name] = [`Jembatan ${name}`];
      links[`Jembatan ${name}`] = ['Zeta'];
      bodies[`Jembatan ${name}`] = `<p>Teks.</p><div class="navbox">${wiki('Zeta')}</div>`;
    }
    const { finder, load } = finderOver(links, bodies);
    const page = article('Alfa', `<p>${names.map((name) => wiki(name)).join(' ')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'none' });
    expect(load).toHaveBeenCalledTimes(HINT_BRIDGE_MAX_LOADS);
  });

  it('gives the earliest link in the article even when a later batch answers first', async () => {
    const titles = numbered(120);
    const page = article('Daftar', `<p>${titles.map((title) => wiki(title)).join(' ')}</p>`);
    const links = { 'Judul 10': ['Delta'], 'Judul 110': ['Delta'], Delta: ['Zeta'] };
    const answer = among(links);
    const first = deferred<void>();
    const asked: string[][] = [];
    const linksAmong = vi.fn<LinksAmong>(async (batch, targets, signal) => {
      asked.push([...batch]);
      if (batch.includes('Judul 10')) await first.promise;
      return answer(batch, targets, signal);
    });
    const finder = createHintFinder({
      linkingTo: graph(links),
      linkedFrom: inbound(links),
      linksAmong,
      load: pages(links),
    });
    const found = finder.find(page, 'Zeta', undefined);
    await vi.waitFor(() => expect(asked).toHaveLength(3));
    first.resolve();
    expect(await found).toEqual({ kind: 'found', title: 'Judul 10' });
  });

  it('skips the article the player came from, unless it is the only link that leads on', async () => {
    const links = { Beta: ['Delta'], Gama: ['Delta'], Delta: ['Zeta'] };
    const two = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finderOver(links).finder.find(two, 'Zeta', 'Beta')).toEqual({
      kind: 'found',
      title: 'Gama',
    });
    expect(await finderOver(links).finder.find(two, 'Zeta', 'Epsilon')).toEqual({
      kind: 'found',
      title: 'Beta',
    });
    const one = article('Epsilon', `<p>${wiki('Beta')} ${wiki('Omega')}</p>`);
    expect(await finderOver(links).finder.find(one, 'Zeta', 'Beta')).toEqual({
      kind: 'found',
      title: 'Beta',
    });
  });

  it('remembers the answer, and still avoids the article the player came from later', async () => {
    const { finder, linkedFrom } = finderOver({
      Beta: ['Delta'],
      Gama: ['Delta'],
      Delta: ['Zeta'],
    });
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Beta' });
    expect(await finder.find(page, 'Zeta', 'Gama')).toEqual({ kind: 'found', title: 'Beta' });
    expect(linkedFrom).toHaveBeenCalledTimes(1);
    expect(await finder.find(page, 'Zeta', 'Beta')).toEqual({ kind: 'found', title: 'Gama' });
    expect(await finder.find(page, 'Zeta', 'Beta')).toEqual({ kind: 'found', title: 'Gama' });
    expect(linkedFrom).toHaveBeenCalledTimes(2);
  });

  it('remembers that there is no hint from an article', async () => {
    const { finder, linkingTo, linkedFrom } = finderOver({ Beta: ['Delta'] });
    const page = article('Alfa', `<p>${wiki('Beta')}</p>`);
    await finder.find(page, 'Zeta', undefined);
    await finder.find(page, 'Zeta', undefined);
    expect(linkingTo).toHaveBeenCalledTimes(1);
    expect(linkedFrom).toHaveBeenCalledTimes(1);
  });

  it('the step further counts toward the same timeout, and a lookup cut short is tried afresh', async () => {
    vi.useFakeTimers();
    const links = { Beta: ['Delta'], Delta: ['Zeta'] };
    let hang = true;
    const signals: AbortSignal[] = [];
    const answer = among(links);
    const linksAmong = vi.fn<LinksAmong>((titles, targets, signal) => {
      signals.push(signal);
      return hang ? new Promise(() => {}) : answer(titles, targets, signal);
    });
    const linkingTo = vi.fn<LinkingTo>(async () => {
      await new Promise((done) => setTimeout(done, HINT_TIMEOUT_MS - 1000));
      return [];
    });
    const finder = createHintFinder({
      linkingTo,
      linkedFrom: inbound(links),
      linksAmong,
      load: pages(links),
    });
    const page = article('Alfa', `<p>${wiki('Beta')}</p>`);
    const slow = finder.find(page, 'Zeta', undefined);
    const failed = expect(slow).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(HINT_TIMEOUT_MS);
    await failed;
    expect(signals[0]!.aborted).toBe(true);
    hang = false;
    const again = finder.find(page, 'Zeta', undefined);
    await vi.advanceTimersByTimeAsync(HINT_TIMEOUT_MS - 1000);
    expect(await again).toEqual({ kind: 'found', title: 'Beta' });
  });

  it('a step further that the wiki fails is an error, not "none", and is not remembered', async () => {
    const links = { Beta: ['Delta'], Delta: ['Zeta'] };
    const linkedFrom = vi
      .fn<LinkedFrom>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(['Delta']);
    const finder = createHintFinder({
      linkingTo: graph(links),
      linkedFrom,
      linksAmong: among(links),
      load: pages(links),
    });
    const page = article('Alfa', `<p>${wiki('Beta')}</p>`);
    await expect(finder.find(page, 'Zeta', undefined)).rejects.toThrow('network');
    expect(await finder.find(page, 'Zeta', undefined)).toEqual({ kind: 'found', title: 'Beta' });
  });

  it('never gives a banned link, and never a link that leads on only through a banned bridge', async () => {
    const links = {
      Beta: ['Delta'],
      Gama: ['Epsilon'],
      Teta: ['Delta'],
      Delta: ['Zeta'],
      Epsilon: ['Zeta'],
    };
    const page = article('Alfa', `<p>${wiki('Beta')} ${wiki('Gama')} ${wiki('Teta')}</p>`);
    expect(
      await finderOver(links).finder.find(page, 'Zeta', undefined, ['Beta', 'Epsilon']),
    ).toEqual({ kind: 'found', title: 'Teta' });
    expect(
      await finderOver(links).finder.find(page, 'Zeta', undefined, ['Delta', 'Epsilon']),
    ).toEqual({ kind: 'none' });
  });

  it('passes over a link, and a bridge, that redirects to a banned article', async () => {
    const links = {
      Pintas: ['Delta'],
      Eta: ['Samaran'],
      Teta: ['Delta'],
      Delta: ['Zeta'],
      Samaran: ['Zeta'],
    };
    const shown = pages(links);
    const redirecting = async (title: string): Promise<Article> => {
      const opened = await shown(title);
      if (title === 'Pintas') return { ...opened, title: 'Iota' };
      if (title === 'Samaran') return { ...opened, title: 'Kapa' };
      return opened;
    };
    const find = (body: string) =>
      createHintFinder({
        linkingTo: graph(links),
        linkedFrom: inbound(links),
        linksAmong: among(links),
        load: redirecting,
      }).find(article('Alfa', body), 'Zeta', undefined, ['Iota', 'Kapa']);
    expect(await find(`<p>${wiki('Pintas')} ${wiki('Teta')}</p>`)).toEqual({
      kind: 'found',
      title: 'Teta',
    });
    expect(await find(`<p>${wiki('Eta')} ${wiki('Teta')}</p>`)).toEqual({
      kind: 'found',
      title: 'Teta',
    });
    expect(await find(`<p>${wiki('Pintas')} ${wiki('Eta')}</p>`)).toEqual({ kind: 'none' });
  });

  it('does not ask about a banned bridge', async () => {
    const { finder, linksAmong } = finderOver({
      Beta: ['Delta', 'Epsilon'],
      Delta: ['Zeta'],
      Epsilon: ['Zeta'],
    });
    const page = article('Alfa', `<p>${wiki('Beta')}</p>`);
    expect(await finder.find(page, 'Zeta', undefined, ['delta'])).toEqual({
      kind: 'found',
      title: 'Beta',
    });
    expect(linksAmong.mock.calls[0]![1]).toEqual(['Epsilon']);
  });
});

describe('the hint asks the wiki several questions at once', () => {
  it('asks about three batches of links at a time, and the earliest link still wins', async () => {
    const titles = numbered(250);
    const page = article('Daftar', `<p>${titles.map((title) => wiki(title)).join(' ')}</p>`);
    const links = { 'Judul 20': ['Zeta'], 'Judul 130': ['Zeta'] };
    const answer = graph(links);
    const first = deferred<void>();
    let open = 0;
    let most = 0;
    const linkingTo = vi.fn<LinkingTo>(async (batch, target, signal) => {
      open += 1;
      most = Math.max(most, open);
      if (batch.includes('Judul 20')) await first.promise;
      const linking = await answer(batch, target, signal);
      open -= 1;
      return linking;
    });
    const finder = createHintFinder({ ...noBridges, linkingTo, load: pages(links) });
    const found = finder.find(page, 'Zeta', undefined);
    await vi.waitFor(() => expect(open).toBe(1));
    expect(linkingTo).toHaveBeenCalledTimes(HINT_QUERIES_AT_ONCE);
    first.resolve();
    expect(await found).toEqual({ kind: 'found', title: 'Judul 20' });
    expect(most).toBe(HINT_QUERIES_AT_ONCE);
  });

  it('gives a lookup eight seconds', () => {
    expect(HINT_TIMEOUT_MS).toBe(8_000);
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
    const finder = createHintFinder({ ...noBridges, linkingTo, load });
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
