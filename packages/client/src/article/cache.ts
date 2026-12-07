import { normalizeTitle } from '@wiki-sprint/shared';
import type { Article } from './api';

export function createArticleCache(load: (title: string) => Promise<Article>): {
  get(title: string): Promise<Article>;
} {
  const entries = new Map<string, Promise<Article>>();

  return {
    get(title) {
      const key = normalizeTitle(title);
      const cached = entries.get(key);
      if (cached) return cached;

      const pending = load(title).then(
        (article) => {
          if (entries.get(key) === pending) entries.set(normalizeTitle(article.title), pending);
          return article;
        },
        (error: unknown) => {
          if (entries.get(key) === pending) entries.delete(key);
          throw error;
        },
      );
      entries.set(key, pending);
      return pending;
    },
  };
}
