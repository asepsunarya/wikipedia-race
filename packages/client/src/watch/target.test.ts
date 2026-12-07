import { describe, expect, it } from 'vitest';
import { INTRO_MS, selectView, setConnected, startRound, tick } from '@wiki-sprint/shared';
import type { SessionState } from '@wiki-sprint/shared';
import { NOW, PAIR, T0, link, lobby, ok, playing, seqRng } from '@wiki-sprint/shared/testkit';
import {
  GAP,
  NO_SIGHTINGS,
  followTarget,
  knownRoute,
  observe,
  pickTarget,
  watchable,
  wentBack,
} from './target';

function candidates(state: SessionState, viewer: string): string[] {
  const view = selectView(state, viewer, NOW);
  return watchable(view.round!, view.players, viewer);
}

/** Ana has arrived; Budi, Citra and Dodi are racing. */
function race(): SessionState {
  return link(link(playing(['Ana', 'Budi', 'Citra', 'Dodi']), 'budi', 'Beta'), 'ana', 'Epsilon');
}

describe('watchable', () => {
  it('is everyone still racing for a Balapan player who has arrived, and nobody before', () => {
    expect(candidates(race(), 'ana')).toEqual(['budi', 'citra', 'dodi']);
    expect(candidates(race(), 'budi')).toEqual([]);
  });

  it('leaves out players who arrived or lost their connection', () => {
    const s = setConnected(link(race(), 'dodi', 'Epsilon'), 'citra', false, NOW);
    expect(candidates(s, 'ana')).toEqual(['budi']);
  });

  it('is the team-mates only in Tim Lawan Tim', () => {
    const room = lobby(['Ana', 'Budi', 'Citra', 'Dodi'], { mode: 'tim-lawan-tim' });
    const teams: Record<string, 'a' | 'b'> = { ana: 'a', budi: 'a', citra: 'b', dodi: 'b' };
    const seated = { ...room, players: room.players.map((p) => ({ ...p, team: teams[p.id]! })) };
    const s = tick(ok(startRound(seated, 'ana', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
    expect(candidates(link(s, 'ana', 'Epsilon'), 'ana')).toEqual(['budi']);
  });
});

describe('pickTarget', () => {
  const ids = ['a', 'b', 'c'];

  it('picks by the random number it is given', () => {
    expect(pickTarget(ids, seqRng([0]))).toBe('a');
    expect(pickTarget(ids, seqRng([0.5]))).toBe('b');
    expect(pickTarget(ids, seqRng([0.999]))).toBe('c');
    expect(pickTarget([], seqRng([0.5]))).toBeNull();
  });

  it('picks someone else when asked to switch, and the same one when there is nobody else', () => {
    expect(pickTarget(ids, seqRng([0]), 'a')).toBe('b');
    expect(pickTarget(ids, seqRng([0.999]), 'c')).toBe('b');
    expect(pickTarget(['a'], seqRng([0]), 'a')).toBe('a');
  });
});

describe('followTarget', () => {
  it('stays with the watched player while they can be watched', () => {
    expect(followTarget('b', ['a', 'b'], seqRng([0]))).toBe('b');
  });

  it('moves to a random other player when the watched one arrives, and to nobody at the end', () => {
    expect(followTarget('b', ['a', 'c'], seqRng([0.6]))).toBe('c');
    expect(followTarget(null, ['a', 'c'], seqRng([0]))).toBe('a');
    expect(followTarget('b', [], seqRng([0]))).toBeNull();
  });
});

describe('observe', () => {
  it('collects the articles each visible player was seen on, one per step', () => {
    let s = race();
    let seen = observe(NO_SIGHTINGS, selectView(s, 'ana', NOW));
    seen = observe(seen, selectView(s, 'ana', NOW));
    s = link(s, 'budi', 'Delta');
    seen = observe(seen, selectView(s, 'ana', NOW));
    expect(seen.routes).toEqual({
      budi: [
        { step: 1, title: 'Beta' },
        { step: 2, title: 'Delta' },
      ],
      citra: [{ step: 0, title: 'Alfa' }],
      dodi: [{ step: 0, title: 'Alfa' }],
    });
  });

  it('keeps the same object when a view brings nothing new', () => {
    const view = selectView(race(), 'ana', NOW);
    const seen = observe(NO_SIGHTINGS, view);
    expect(observe(seen, view)).toBe(seen);
  });

  it('sees nothing for a player still racing, and forgets outside play', () => {
    expect(observe(NO_SIGHTINGS, selectView(race(), 'citra', NOW)).routes).toEqual({});
    const seen = observe(NO_SIGHTINGS, selectView(race(), 'ana', NOW));
    const lobbyView = { ...selectView(race(), 'ana', NOW), phase: 'round-result' as const };
    expect(observe(seen, lobbyView)).toBe(NO_SIGHTINGS);
  });
});

describe('knownRoute', () => {
  it('starts at the start article and marks the steps nobody saw', () => {
    expect(knownRoute('Alfa', [{ step: 0, title: 'Alfa' }])).toEqual(['Alfa']);
    expect(knownRoute('Alfa', [{ step: 1, title: 'Beta' }])).toEqual(['Alfa', 'Beta']);
    expect(
      knownRoute('Alfa', [
        { step: 3, title: 'Delta' },
        { step: 4, title: 'Beta' },
      ]),
    ).toEqual(['Alfa', GAP, 'Delta', 'Beta']);
  });
});

describe('wentBack', () => {
  const route = [
    { step: 1, title: 'Beta' },
    { step: 2, title: 'Delta' },
  ];

  it('reads a return to the article of two steps before as Back', () => {
    expect(wentBack('Alfa', route, 3, 'beta')).toBe(true);
    expect(wentBack('Alfa', route, 3, 'Epsilon')).toBe(false);
    expect(wentBack('Alfa', route, 4, 'Beta')).toBe(false);
  });

  it('knows the start article without having seen the player on it', () => {
    expect(wentBack('Alfa', [], 2, 'Alfa')).toBe(true);
    expect(wentBack('Alfa', [], 1, 'Alfa')).toBe(false);
    expect(wentBack('Alfa', [], 3, 'Alfa')).toBe(false);
  });
});
