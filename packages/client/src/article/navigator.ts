import { sameTitle } from '@wiki-sprint/shared';
import type { Move, MoveMessage } from '@wiki-sprint/shared';
import type { ClientAck } from '../state/connection';
import { ArticleError } from './api';
import type { Article } from './api';

/** Why the last article change did not happen; either way no step was counted. */
export type NavError = { kind: ArticleError['kind'] } | { kind: 'offline' };

export type NavState = { article: Article | null; pending: string | null; error: NavError | null };

/** Where the server says the player is: the round, their step count and their article. */
export type ServerPosition = { round: number; step: number; title: string };

export type Navigator = {
  /** Shows the server's article when nothing is pending and it differs from the shown one. */
  sync(): Promise<void>;
  follow(title: string): Promise<void>;
  back(previousTitle: string): Promise<void>;
  retry(): Promise<void>;
  /** Stops for good: nothing more is loaded, sent or reported. */
  dispose(): void;
};

function loadError(error: unknown): NavError {
  return error instanceof ArticleError ? error : new ArticleError('network');
}

/**
 * Loads an article before reporting the move with its canonical title, so a
 * failed load never costs a step. One change runs at a time: clicks made while
 * one is pending are ignored. Every move names the round and the step count
 * the player saw when they acted; the server refuses it when either is out of
 * date. Whenever it settles, the navigator falls back to the server's article.
 */
export function createNavigator(deps: {
  load: (title: string) => Promise<Article>;
  sendMove: (move: MoveMessage) => Promise<ClientAck>;
  position: () => ServerPosition | null;
  onChange: (state: NavState) => void;
}): Navigator {
  let state: NavState = { article: null, pending: null, error: null };
  let failed: (() => Promise<void>) | null = null;
  // A failed load of the server's own article waits for "Coba lagi" instead of looping.
  let failedShow: string | null = null;
  // The server position this client's last accepted move led to; older views are not news.
  let accepted: { round: number; step: number } | null = null;
  let generation = 0;
  let disposed = false;

  function update(patch: Partial<NavState>): void {
    if (disposed) return;
    state = { ...state, ...patch };
    deps.onChange(state);
  }

  function begin(title: string): number {
    failed = null;
    failedShow = null;
    generation += 1;
    update({ pending: title, error: null });
    return generation;
  }

  function current(own: number): boolean {
    return !disposed && own === generation;
  }

  function settle(patch: Partial<NavState>): Promise<void> {
    update({ ...patch, pending: null });
    return sync();
  }

  function fail(error: NavError, again: () => Promise<void>, shown: string | null): Promise<void> {
    failed = again;
    failedShow = shown;
    update({ pending: null, error });
    return sync();
  }

  function outdated(position: ServerPosition): boolean {
    return accepted !== null && position.round === accepted.round && position.step < accepted.step;
  }

  function sync(): Promise<void> {
    if (disposed || state.pending !== null) return Promise.resolve();
    const position = deps.position();
    if (position === null || outdated(position)) return Promise.resolve();
    if (state.article !== null && sameTitle(state.article.title, position.title))
      return Promise.resolve();
    if (failedShow !== null && sameTitle(failedShow, position.title)) return Promise.resolve();
    return show(position.title);
  }

  async function show(title: string): Promise<void> {
    const own = begin(title);
    try {
      const article = await deps.load(title);
      if (current(own)) await settle({ article });
    } catch (error) {
      if (current(own)) await fail(loadError(error), () => show(title), title);
    }
  }

  /** `moveTo` returns null when the loaded article is the open one: nothing to report. */
  async function travel(title: string, moveTo: (article: Article) => Move | null): Promise<void> {
    if (disposed || state.pending !== null) return;
    const at = deps.position();
    if (at === null) return;
    const again = (): Promise<void> => travel(title, moveTo);
    const own = begin(title);
    let article: Article;
    try {
      article = await deps.load(title);
    } catch (error) {
      if (current(own)) await fail(loadError(error), again, null);
      return;
    }
    if (!current(own)) return;
    const move = moveTo(article);
    if (move === null || deps.position()?.round !== at.round) {
      await settle({});
      return;
    }
    // The view of this client's last accepted move can still be on its way; the move counts on.
    const step = accepted !== null && outdated(at) ? accepted.step : at.step;
    const ack = await deps.sendMove({ ...move, round: at.round, step });
    if (!current(own)) return;
    if (ack.ok) {
      accepted = { round: at.round, step: step + 1 };
      await settle({ article });
    } else if (ack.reason === 'offline') {
      await fail({ kind: 'offline' }, again, null);
    } else {
      await settle({});
    }
  }

  return {
    sync,
    follow: (title) =>
      travel(title, (article) =>
        state.article !== null && sameTitle(article.title, state.article.title)
          ? null
          : { via: 'link', toTitle: article.title },
      ),
    back: (previousTitle) => travel(previousTitle, () => ({ via: 'back' })),
    async retry() {
      if (disposed || failed === null || state.pending !== null) return;
      await failed();
    },
    dispose() {
      disposed = true;
      generation += 1;
    },
  };
}
