import { describe, expect, it, vi } from 'vitest';
import type { Article } from './api';
import { createArticleCache } from './cache';

const article = (title: string): Article => ({ title, displayTitle: title, html: '' });

describe('createArticleCache', () => {
  it('loads each article once, also under its canonical title after a redirect', async () => {
    const load = vi.fn(async (title: string) => article(title === 'Beta lama' ? 'Beta' : title));
    const cache = createArticleCache(load);
    expect((await cache.get('Beta lama')).title).toBe('Beta');
    expect((await cache.get('Beta')).title).toBe('Beta');
    expect((await cache.get('Beta lama')).title).toBe('Beta');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('shares an in-flight request between concurrent callers', async () => {
    const load = vi.fn(async (title: string) => article(title));
    const cache = createArticleCache(load);
    const [a, b] = await Promise.all([cache.get('Beta'), cache.get('beta')]);
    expect(a).toBe(b);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('does not cache failures', async () => {
    const load = vi
      .fn<(title: string) => Promise<Article>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(article('Beta'));
    const cache = createArticleCache(load);
    await expect(cache.get('Beta')).rejects.toThrow('network');
    expect((await cache.get('Beta')).title).toBe('Beta');
    expect(load).toHaveBeenCalledTimes(2);
  });
});
