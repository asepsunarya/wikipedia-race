import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { selectView, suggest } from '@wiki-sprint/shared';
import type { SessionState } from '@wiki-sprint/shared';
import { NOW, link, ok, teamHolder, teamRelayPlaying } from '@wiki-sprint/shared/testkit';
import { modeLine, t } from '../text/id';
import { PresenterScreen } from './PresenterScreen';

const mounted: (() => void)[] = [];

function render(node: ReactNode): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  mounted.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  return container;
}

/** Host presents. Team A (Ana, Budi) went Alfa > Beta > Gama; team B (Citra) is on Delta. */
function midRound(): SessionState {
  let s = teamRelayPlaying(['Host', 'Ana', 'Budi', 'Citra'], { ana: 'a', budi: 'a', citra: 'b' });
  s = link(s, teamHolder(s, 'a'), 'Beta');
  s = link(s, teamHolder(s, 'a'), 'Gama', NOW + 1_000);
  s = link(s, 'citra', 'Delta', NOW + 2_000);
  const waiting = s.round!.teamRelays!.a.turnOrder.find((id) => id !== teamHolder(s, 'a'))!;
  return ok(suggest(s, waiting, 'Omega')).state;
}

describe('the team relay on the presenter screen', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  afterEach(() => {
    for (const unmount of mounted.splice(0)) unmount();
  });

  const column = (page: HTMLElement, team: string) =>
    page.querySelector(`[data-testid="team-relay-${team}"]`)!;

  it('shows one column per team: title, the way so far, whose turn it is, and the steps', () => {
    const s = midRound();
    const view = selectView(s, 'host', NOW + 3_000);
    const page = render(<PresenterScreen view={view} />);
    expect(page.querySelectorAll('[data-testid^="team-relay-"][aria-label]')).toHaveLength(2);
    const [a, b] = [column(page, 'a'), column(page, 'b')];
    expect(a.querySelector('[data-testid="team-relay-title"]')?.textContent).toBe('Gama');
    expect(b.querySelector('[data-testid="team-relay-title"]')?.textContent).toBe('Delta');
    const chips = (el: Element) =>
      [...el.querySelectorAll('[data-testid="team-relay-chip"]')].map((chip) => chip.textContent);
    expect(chips(a)).toEqual(['Alfa', 'Beta']);
    expect(chips(b)).toEqual(['Alfa']);
    expect(a.textContent).toContain(t.teams.names.a);
    expect(a.textContent).toContain(t.teams.stepCount(2));
    expect(b.textContent).toContain(t.teams.stepCount(1));
    const name = (id: string) => view.players.find((p) => p.id === id)!.name;
    expect(a.querySelector('[data-testid="turn"]')?.textContent).toContain(t.relay.turn);
    expect(a.querySelector('[data-testid="turn-name"]')?.textContent).toBe(
      name(teamHolder(s, 'a')),
    );
    expect(b.querySelector('[data-testid="turn-name"]')?.textContent).toBe('Citra');
    expect(a.querySelector('[data-testid="turn-seconds"]')?.textContent).toMatch(/^\d+$/);
  });

  it('keeps the target, the round clock and End round, and shows no article body', () => {
    const page = render(<PresenterScreen view={selectView(midRound(), 'host', NOW + 3_000)} />);
    expect(page.querySelector('[data-testid="presenter-target"]')?.textContent).toBe('Epsilon');
    expect(page.querySelector('[data-testid="presenter-timer"]')).not.toBeNull();
    expect([...page.querySelectorAll('button')].map((b) => b.textContent)).toContain(
      t.play.endRound,
    );
    expect(page.querySelector('.read-column')).toBeNull();
    expect(page.querySelector('[data-testid="presenter-board"]')).toBeNull();
  });

  it('counts the suggestions of a team without listing them', () => {
    const page = render(<PresenterScreen view={selectView(midRound(), 'host', NOW + 3_000)} />);
    expect(
      column(page, 'a').querySelector('[data-testid="team-relay-suggestions"]')?.textContent,
    ).toBe(t.presenter.suggestionCount(1));
    expect(
      column(page, 'b').querySelector('[data-testid="team-relay-suggestions"]')?.textContent,
    ).toBe(t.presenter.suggestionCount(0));
    expect(page.textContent).not.toContain('Omega');
  });

  it('marks the team that stands on the target', () => {
    const view = selectView(midRound(), 'host', NOW + 3_000);
    const round = {
      ...view.round!,
      teamRelays: view.round!.teamRelays!.map((relay) =>
        relay.team === 'b' ? { ...relay, arrived: true } : relay,
      ),
    };
    const page = render(<PresenterScreen view={{ ...view, round }} />);
    expect(column(page, 'b').textContent).toContain(t.board.arrived);
    expect(column(page, 'a').textContent).not.toContain(t.board.arrived);
  });

  it('names the variant on the lobby line', () => {
    expect(modeLine({ mode: 'tim-lawan-tim', teamPlay: 'estafet' })).toBe(
      `${t.modes['tim-lawan-tim']} · ${t.teamPlays.estafet}`,
    );
    expect(modeLine({ mode: 'tim-lawan-tim', teamPlay: 'serentak' })).toBe(
      t.modes['tim-lawan-tim'],
    );
    expect(modeLine({ mode: 'estafet', teamPlay: 'serentak' })).toBe(t.modes.estafet);
  });
});
