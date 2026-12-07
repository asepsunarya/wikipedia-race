import { sameTitle } from '@wiki-sprint/shared';
import type { Move } from '@wiki-sprint/shared';
import type { ClientAck } from '../state/connection';
import { ArticleError } from './api';
import type { Article } from './api';

/** Why the last article change did not happen; either way no step was counted. */
export type NavError = { kind: ArticleError['kind'] } | { kind: 'offline' };

export type NavState = { article: Article | null; pending: string | null; error: NavError | null };

export type Navigator = {
  /** Shows the article the server says the player is on, without reporting a move. */
  show(title: string): Promise<void>;
  follow(title: string): Promise<void>;
  back(previousTitle: string): Promise<void>;
  retry(): Promise<void>;
};

function loadError(error: unknown): NavError {
  return error instanceof ArticleError ? error : new ArticleError('network');
}

/**
 * Loads an article before reporting the move with its canonical title, so a
 * failed load never costs a step. One change runs at a time: clicks made while
 * one is pending are ignored.
 */
export function createNavigator(deps: {
  load: (title: string) => Promise<Article>;
  sendMove: (move: Move) => Promise<ClientAck>;
  onChange: (state: NavState) => void;
}): Navigator {
  let state: NavState = { article: null, pending: null, error: null };
  let failed: (() => Promise<void>) | null = null;
  let generation = 0;

  function update(patch: Partial<NavState>): void {
    state = { ...state, ...patch };
    deps.onChange(state);
  }

  function begin(title: string): number {
    failed = null;
    generation += 1;
    update({ pending: title, error: null });
    return generation;
  }

  function fail(error: NavError, again: () => Promise<void>): void {
    failed = again;
    update({ pending: null, error });
  }

  async function show(title: string): Promise<void> {
    const run = (): Promise<void> => show(title);
    const own = begin(title);
    try {
      const article = await deps.load(title);
      if (own === generation) update({ article, pending: null });
    } catch (error) {
      if (own === generation) fail(loadError(error), run);
    }
  }

  /** `moveTo` returns null when the loaded article is the open one: nothing to report. */
  async function travel(title: string, moveTo: (article: Article) => Move | null): Promise<void> {
    if (state.pending !== null) return;
    const run = (): Promise<void> => travel(title, moveTo);
    const own = begin(title);
    let article: Article;
    try {
      article = await deps.load(title);
    } catch (error) {
      if (own === generation) fail(loadError(error), run);
      return;
    }
    if (own !== generation) return;
    const move = moveTo(article);
    if (move === null) {
      update({ pending: null });
      return;
    }
    const ack = await deps.sendMove(move);
    if (own !== generation) return;
    if (ack.ok) update({ article, pending: null });
    else if (ack.reason === 'offline') fail({ kind: 'offline' }, run);
    else update({ pending: null });
  }

  return {
    show,
    follow: (title) =>
      travel(title, (article) =>
        state.article !== null && sameTitle(article.title, state.article.title)
          ? null
          : { via: 'link', toTitle: article.title },
      ),
    back: (previousTitle) => travel(previousTitle, () => ({ via: 'back' })),
    async retry() {
      if (failed === null || state.pending !== null) return;
      await failed();
    },
  };
}
