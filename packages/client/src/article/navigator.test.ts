import { describe, expect, it } from 'vitest';
import type { Move } from '@wiki-sprint/shared';
import type { ClientAck } from '../state/connection';
import { ArticleError } from './api';
import type { Article } from './api';
import { createNavigator } from './navigator';
import type { NavState } from './navigator';

const article = (title: string): Article => ({ title, displayTitle: title, html: '' });

function makeNav(opts: {
  articles: Record<string, Article>;
  current?: Article;
  failOnce?: string[];
  acks?: ClientAck[];
}) {
  const failing = new Set(opts.failOnce ?? []);
  const acks = [...(opts.acks ?? [])];
  const loads: string[] = [];
  const moves: Move[] = [];
  const articles = { ...opts.articles };
  if (opts.current) articles[opts.current.title] = opts.current;
  const nav = {
    loads,
    moves,
    state: { article: null, pending: null, error: null } as NavState,
  };
  const navigator = createNavigator({
    load: async (title) => {
      loads.push(title);
      if (failing.delete(title)) throw new ArticleError('network');
      const found = articles[title];
      if (!found) throw new ArticleError('missing');
      return found;
    },
    sendMove: async (move) => {
      moves.push(move);
      return acks.shift() ?? { ok: true };
    },
    onChange: (state) => {
      nav.state = state;
    },
  });
  const ready = opts.current ? navigator.show(opts.current.title) : Promise.resolve();
  const settled = ready.then(() => loads.splice(0));
  const after =
    <A extends unknown[]>(run: (...args: A) => Promise<void>) =>
    async (...args: A) => {
      await settled;
      return run(...args);
    };
  return {
    ...nav,
    get state() {
      return nav.state;
    },
    show: after(navigator.show),
    follow: after(navigator.follow),
    back: after(navigator.back),
    retry: after(navigator.retry),
  };
}

describe('createNavigator', () => {
  it('follow loads the article first, then reports the move with the canonical title', async () => {
    const nav = makeNav({ articles: { 'Beta lama': article('Beta') } });
    await nav.follow('Beta lama');
    expect(nav.moves).toEqual([{ via: 'link', toTitle: 'Beta' }]);
    expect(nav.state.article?.title).toBe('Beta');
  });

  it('ignores a second click while the first is still loading', async () => {
    const nav = makeNav({ articles: { Beta: article('Beta'), Gama: article('Gama') } });
    await Promise.all([nav.follow('Beta'), nav.follow('Gama')]);
    expect(nav.moves).toEqual([{ via: 'link', toTitle: 'Beta' }]);
    expect(nav.loads).toEqual(['Beta']);
  });

  it('a failed load counts no step, keeps the current article, and can be retried', async () => {
    const nav = makeNav({
      current: article('Alfa'),
      failOnce: ['Gama'],
      articles: { Gama: article('Gama') },
    });
    await nav.follow('Gama');
    expect(nav.moves).toEqual([]);
    expect(nav.state).toMatchObject({ article: { title: 'Alfa' }, error: { kind: 'network' } });
    await nav.retry();
    expect(nav.moves).toEqual([{ via: 'link', toTitle: 'Gama' }]);
    expect(nav.state).toMatchObject({ article: { title: 'Gama' }, error: null });
  });

  it('a move the server rejects leaves the article unchanged', async () => {
    const nav = makeNav({
      current: article('Alfa'),
      articles: { Beta: article('Beta') },
      acks: [{ ok: false, reason: 'not-playing' }],
    });
    await nav.follow('Beta');
    expect(nav.moves).toEqual([{ via: 'link', toTitle: 'Beta' }]);
    expect(nav.state).toEqual({ article: article('Alfa'), pending: null, error: null });
  });

  it('back reports a back move and shows the previous article', async () => {
    const nav = makeNav({ current: article('Beta'), articles: { Alfa: article('Alfa') } });
    await nav.back('Alfa');
    expect(nav.moves).toEqual([{ via: 'back' }]);
    expect(nav.state).toMatchObject({ article: { title: 'Alfa' }, pending: null, error: null });
  });

  it('a move that cannot reach the server costs no step and can be retried', async () => {
    const nav = makeNav({
      current: article('Alfa'),
      articles: { Beta: article('Beta') },
      acks: [{ ok: false, reason: 'offline' }],
    });
    await nav.follow('Beta');
    expect(nav.state).toMatchObject({ article: { title: 'Alfa' }, error: { kind: 'offline' } });
    await nav.retry();
    expect(nav.moves).toEqual([
      { via: 'link', toTitle: 'Beta' },
      { via: 'link', toTitle: 'Beta' },
    ]);
    expect(nav.state).toMatchObject({ article: { title: 'Beta' }, error: null });
  });

  it('a link that resolves to the open article sends no move', async () => {
    const nav = makeNav({ current: article('Beta'), articles: { 'Beta lama': article('Beta') } });
    await nav.follow('Beta lama');
    expect(nav.moves).toEqual([]);
    expect(nav.state).toMatchObject({ article: { title: 'Beta' }, pending: null, error: null });
  });

  it('show replaces a pending move and drops its failure', async () => {
    const nav = makeNav({
      current: article('Alfa'),
      failOnce: ['Gama'],
      articles: { Beta: article('Beta'), Gama: article('Gama') },
    });
    await nav.follow('Gama');
    await nav.show('Beta');
    expect(nav.state).toEqual({ article: article('Beta'), pending: null, error: null });
    await nav.retry();
    expect(nav.moves).toEqual([]);
  });
});
