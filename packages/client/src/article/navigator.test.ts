import { describe, expect, it } from 'vitest';
import type { MoveMessage } from '@wiki-sprint/shared';
import type { ClientAck } from '../state/connection';
import { ArticleError } from './api';
import type { Article } from './api';
import { createNavigator } from './navigator';
import type { NavState, ServerPosition } from './navigator';

const article = (title: string): Article => ({ title, displayTitle: title, html: '' });

/** What the fake server does with the next move it receives. */
type Outcome = 'apply' | 'lost-ack' | 'offline' | { reject: 'not-playing' };

function makeNav(opts: {
  articles: Record<string, Article>;
  current?: Article;
  failOnce?: string[];
  outcomes?: Outcome[];
  hold?: string[];
  /** The server sends its view later, as it does when a burst of messages is coalesced. */
  lateViews?: boolean;
}) {
  const failing = new Set(opts.failOnce ?? []);
  const outcomes = [...(opts.outcomes ?? [])];
  const held = new Map<string, () => void>();
  const holding = new Set(opts.hold ?? []);
  const loads: string[] = [];
  const moves: MoveMessage[] = [];
  const current = opts.current ?? article('Alfa');
  const articles: Record<string, Article> = { ...opts.articles, [current.title]: current };
  const server = { round: 0, trail: [current.title], steps: 0 };
  // The latest view the client received; `publish` delivers the server state.
  let view: ServerPosition = { round: 0, step: 0, title: current.title };
  const publish = (): void => {
    view = { round: server.round, step: server.steps, title: server.trail.at(-1)! };
  };

  function apply(move: MoveMessage): void {
    if (move.via === 'link') server.trail.push(move.toTitle);
    else server.trail.pop();
    server.steps += 1;
    if (!opts.lateViews) publish();
  }

  const nav = { loads, moves, server, changes: 0, state: {} as NavState };
  const navigator = createNavigator({
    load: async (title) => {
      loads.push(title);
      if (holding.delete(title)) await new Promise<void>((resolve) => held.set(title, resolve));
      if (failing.delete(title)) throw new ArticleError('network');
      const found = articles[title];
      if (!found) throw new ArticleError('missing');
      return found;
    },
    sendMove: async (move): Promise<ClientAck> => {
      moves.push(move);
      if (move.round !== server.round || move.step !== server.steps)
        return { ok: false, reason: 'stale-move' };
      const outcome = outcomes.shift() ?? 'apply';
      if (outcome === 'offline') return { ok: false, reason: 'offline' };
      if (typeof outcome === 'object') return { ok: false, reason: outcome.reject };
      apply(move);
      return outcome === 'lost-ack' ? { ok: false, reason: 'offline' } : { ok: true };
    },
    position: () => view,
    onChange: (state) => {
      nav.changes += 1;
      nav.state = state;
    },
  });
  const ready = navigator.sync().then(() => void loads.splice(0));
  const after =
    <A extends unknown[]>(run: (...args: A) => Promise<void>) =>
    async (...args: A) => {
      await ready;
      return run(...args);
    };
  return {
    ...nav,
    get state() {
      return nav.state;
    },
    get changes() {
      return nav.changes;
    },
    ready,
    publish,
    release: (title: string) => held.get(title)?.(),
    sync: after(navigator.sync),
    follow: after(navigator.follow),
    back: after(navigator.back),
    retry: after(navigator.retry),
    dispose: navigator.dispose,
  };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createNavigator', () => {
  it('follow loads the article first, then reports the move with the canonical title', async () => {
    const nav = makeNav({ articles: { 'Beta lama': article('Beta') } });
    await nav.follow('Beta lama');
    expect(nav.moves).toEqual([{ via: 'link', toTitle: 'Beta', round: 0, step: 0 }]);
    expect(nav.state.article?.title).toBe('Beta');
  });

  it('a second link before the view of the first arrives counts from the accepted step', async () => {
    const nav = makeNav({
      articles: { Beta: article('Beta'), Gama: article('Gama') },
      lateViews: true,
    });
    await nav.follow('Beta');
    await nav.follow('Gama');
    expect(nav.moves).toEqual([
      { via: 'link', toTitle: 'Beta', round: 0, step: 0 },
      { via: 'link', toTitle: 'Gama', round: 0, step: 1 },
    ]);
    expect(nav.server.trail).toEqual(['Alfa', 'Beta', 'Gama']);
    expect(nav.state.article?.title).toBe('Gama');
    nav.publish();
    await nav.sync();
    expect(nav.state.article?.title).toBe('Gama');
  });

  it('ignores a second click while the first is still loading', async () => {
    const nav = makeNav({ articles: { Beta: article('Beta'), Gama: article('Gama') } });
    await Promise.all([nav.follow('Beta'), nav.follow('Gama')]);
    expect(nav.moves).toEqual([{ via: 'link', toTitle: 'Beta', round: 0, step: 0 }]);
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
    expect(nav.moves).toEqual([{ via: 'link', toTitle: 'Gama', round: 0, step: 0 }]);
    expect(nav.state).toMatchObject({ article: { title: 'Gama' }, error: null });
  });

  it('a move the server rejects leaves the article unchanged', async () => {
    const nav = makeNav({
      current: article('Alfa'),
      articles: { Beta: article('Beta') },
      outcomes: [{ reject: 'not-playing' }],
    });
    await nav.follow('Beta');
    expect(nav.moves).toHaveLength(1);
    expect(nav.state).toEqual({ article: article('Alfa'), pending: null, error: null });
  });

  it('back reports a back move and shows the previous article', async () => {
    const nav = makeNav({ current: article('Alfa'), articles: { Beta: article('Beta') } });
    await nav.follow('Beta');
    await nav.back('Alfa');
    expect(nav.moves.at(-1)).toEqual({ via: 'back', round: 0, step: 1 });
    expect(nav.state).toMatchObject({ article: { title: 'Alfa' }, pending: null, error: null });
  });

  it('a move that never reached the server costs no step and can be retried', async () => {
    const nav = makeNav({
      current: article('Alfa'),
      articles: { Beta: article('Beta') },
      outcomes: ['offline'],
    });
    await nav.follow('Beta');
    expect(nav.state).toMatchObject({ article: { title: 'Alfa' }, error: { kind: 'offline' } });
    await nav.retry();
    expect(nav.server.steps).toBe(1);
    expect(nav.state).toMatchObject({ article: { title: 'Beta' }, error: null });
  });

  it('a link the server applied but whose ack was lost shows the server article, no retry', async () => {
    const nav = makeNav({
      current: article('Alfa'),
      articles: { Gama: article('Gama') },
      outcomes: ['lost-ack'],
    });
    await nav.follow('Gama');
    await settled();
    expect(nav.state).toEqual({ article: article('Gama'), pending: null, error: null });
    await nav.retry();
    expect(nav.moves).toHaveLength(1);
    expect(nav.server).toMatchObject({ trail: ['Alfa', 'Gama'], steps: 1 });
  });

  it('a Back the server applied but whose ack was lost pops the trail once', async () => {
    const nav = makeNav({
      current: article('Alfa'),
      articles: { Beta: article('Beta') },
      outcomes: ['apply', 'lost-ack'],
    });
    await nav.follow('Beta');
    await nav.back('Alfa');
    await settled();
    expect(nav.state).toEqual({ article: article('Alfa'), pending: null, error: null });
    await nav.retry();
    expect(nav.moves).toHaveLength(2);
    expect(nav.server).toMatchObject({ trail: ['Alfa'], steps: 2 });
  });

  it('a stale move shows no alert and re-syncs to the server article', async () => {
    const nav = makeNav({ current: article('Alfa'), articles: { Gama: article('Gama') } });
    await nav.ready;
    Object.assign(nav.server, { trail: ['Alfa', 'Gama'], steps: 1 });
    await nav.follow('Gama');
    expect(nav.moves).toEqual([{ via: 'link', toTitle: 'Gama', round: 0, step: 0 }]);
    expect(nav.state).toEqual({ article: article('Alfa'), pending: null, error: null });
    nav.publish();
    await nav.sync();
    expect(nav.state).toEqual({ article: article('Gama'), pending: null, error: null });
    expect(nav.moves).toHaveLength(1);
  });

  it('sync shows the server article whenever it differs from the shown one', async () => {
    const nav = makeNav({ current: article('Alfa'), articles: { Delta: article('Delta') } });
    await nav.ready;
    nav.server.trail.push('Delta');
    nav.publish();
    await nav.sync();
    expect(nav.state.article?.title).toBe('Delta');
    expect(nav.moves).toEqual([]);
  });

  it('after dispose a slow load sends nothing and changes nothing', async () => {
    const nav = makeNav({ articles: { Beta: article('Beta') }, hold: ['Beta'] });
    const following = nav.follow('Beta');
    await settled();
    nav.dispose();
    const changes = nav.changes;
    nav.release('Beta');
    await following;
    expect(nav.moves).toEqual([]);
    expect(nav.changes).toBe(changes);
  });

  it('a load that finishes after the round changed sends no move', async () => {
    const nav = makeNav({ articles: { Beta: article('Beta') }, hold: ['Beta'] });
    const following = nav.follow('Beta');
    await settled();
    Object.assign(nav.server, { round: 1, trail: ['Zeta'], steps: 0 });
    nav.publish();
    nav.release('Beta');
    await following;
    expect(nav.moves).toEqual([]);
  });

  it('a link that resolves to the open article sends no move', async () => {
    const nav = makeNav({ current: article('Beta'), articles: { 'Beta lama': article('Beta') } });
    await nav.follow('Beta lama');
    expect(nav.moves).toEqual([]);
    expect(nav.state).toMatchObject({ article: { title: 'Beta' }, pending: null, error: null });
  });

  it('a failed first load waits for Coba lagi instead of looping', async () => {
    const nav = makeNav({ current: article('Alfa'), articles: {}, failOnce: ['Zeta'] });
    await nav.ready;
    nav.server.trail.push('Zeta');
    nav.publish();
    await nav.sync();
    await settled();
    expect(nav.state).toMatchObject({ article: { title: 'Alfa' }, error: { kind: 'network' } });
    await nav.sync();
    expect(nav.loads.filter((t) => t === 'Zeta')).toHaveLength(1);
  });
});
