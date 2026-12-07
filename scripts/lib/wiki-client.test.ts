import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createWikiClient } from './wiki-client';
import type { FetchResponse } from './wiki-client';

type Reply = { status: number; body: unknown; retryAfter?: string };

function fakeWiki(replies: Reply[]) {
  const calls: { url: URL; at: number; userAgent: string | undefined }[] = [];
  const sleeps: number[] = [];
  let clock = 0;
  const client = (cacheDir: string) =>
    createWikiClient({
      contact: 'https://booster.id',
      cacheDir,
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      fetch: async (url, init): Promise<FetchResponse> => {
        calls.push({ url: new URL(url), at: clock, userAgent: init.headers['User-Agent'] });
        const reply = replies.shift();
        if (reply === undefined) throw new Error(`Unexpected request ${url}`);
        const body = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body);
        return {
          status: reply.status,
          headers: { get: (name) => (name === 'retry-after' ? (reply.retryAfter ?? null) : null) },
          text: async () => body,
        };
      },
    });
  return { client, calls, sleeps };
}

describe('wiki client', () => {
  let cacheDir: string;
  beforeEach(() => {
    cacheDir = mkdtempSync(join(tmpdir(), 'wiki-cache-'));
  });
  afterEach(() => {
    rmSync(cacheDir, { recursive: true });
  });

  it('resolves normalised and redirected titles and flags missing and disambiguation pages', async () => {
    const wiki = fakeWiki([
      {
        status: 200,
        body: {
          query: {
            normalized: [{ from: 'nasi Goreng', to: 'Nasi Goreng' }],
            redirects: [{ from: 'Nasi Goreng', to: 'Nasi goreng' }],
            pages: [
              { ns: 0, title: 'Tidak ada', missing: true },
              { ns: 0, title: 'Nasi goreng' },
              { ns: 0, title: 'Bulan (disambiguasi)', pageprops: { disambiguation: '' } },
            ],
          },
        },
      },
    ]);
    const result = await wiki
      .client(cacheDir)
      .checkTitles(['nasi Goreng', 'Tidak ada', 'Bulan (disambiguasi)']);
    expect(Object.fromEntries(result)).toEqual({
      'nasi Goreng': { title: 'Nasi goreng', disambiguation: false },
      'Tidak ada': null,
      'Bulan (disambiguasi)': { title: 'Bulan (disambiguasi)', disambiguation: true },
    });
    expect(wiki.calls[0]?.userAgent).toBe('WikiSprint-pools/1.0 (https://booster.id)');
    expect(wiki.calls[0]?.url.searchParams.get('titles')).toBe(
      'nasi Goreng|Tidak ada|Bulan (disambiguasi)',
    );
  });

  it('waits out HTTP 429, spaces requests and answers repeats from the cache', async () => {
    const hits = { query: { searchinfo: { totalhits: 660 } } };
    const wiki = fakeWiki([
      { status: 429, body: 'You are making too many requests', retryAfter: '7' },
      { status: 429, body: 'You are making too many requests' },
      { status: 200, body: hits },
      { status: 200, body: { query: { searchinfo: { totalhits: 15 } } } },
    ]);
    const client = wiki.client(cacheDir);
    expect(await client.inboundCount('Nasi goreng')).toBe(660);
    expect(wiki.sleeps).toEqual([7_000, 30_000]);
    expect(await client.inboundCount('Nasi goreng')).toBe(660);
    expect(await client.inboundCount('Rendang')).toBe(15);
    expect(wiki.calls).toHaveLength(4);
    const gaps = wiki.calls.slice(1).map((c, i) => c.at - (wiki.calls[i]?.at ?? 0));
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(2_000);
    expect(wiki.calls[0]?.url.searchParams.get('srsearch')).toBe('linksto:"Nasi goreng"');
    expect(await wiki.client(cacheDir).inboundCount('Nasi goreng')).toBe(660);
    expect(wiki.calls).toHaveLength(4);
  });

  it('gives up after eight refusals in a row', async () => {
    const refusals = Array.from({ length: 9 }, () => ({ status: 429, body: 'Too many' }));
    const wiki = fakeWiki(refusals);
    await expect(wiki.client(cacheDir).inboundCount('Komodo')).rejects.toThrow(/429/);
    expect(wiki.sleeps.filter((ms) => ms >= 30_000)).toEqual([
      30_000, 60_000, 120_000, 240_000, 300_000, 300_000, 300_000, 300_000,
    ]);
  });

  it('follows link continuation and leaves out red links', async () => {
    const wiki = fakeWiki([
      {
        status: 200,
        body: {
          continue: { gplcontinue: '123|0|Kecap', continue: 'gplcontinue||' },
          query: { pages: [{ title: 'Beras' }, { title: 'Tidak ada', missing: true }] },
        },
      },
      { status: 200, body: { query: { pages: [{ title: 'Kecap manis' }, { title: 'Beras' }] } } },
    ]);
    expect(await wiki.client(cacheDir).outgoingLinks('Nasi goreng')).toEqual([
      'Beras',
      'Kecap manis',
    ]);
    expect(wiki.calls[1]?.url.searchParams.get('gplcontinue')).toBe('123|0|Kecap');
  });
});
