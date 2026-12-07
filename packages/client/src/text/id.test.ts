import { describe, expect, it } from 'vitest';
import { nameSchema } from '@wiki-sprint/shared';
import {
  lobbyLine,
  nameNoticeText,
  noticeText,
  presenterNoticeText,
  relayNoticeText,
  settingsNoticeText,
  t,
  teamNoticeText,
} from './id';

describe('notices', () => {
  it('turns rejection reasons into messages', () => {
    expect(noticeText('room-full')).toBe(t.notice.roomFull);
    expect(noticeText('room-not-found')).toBe(t.notice.roomNotFound);
    expect(noticeText('rate-limited')).toBe(t.notice.generic);
  });

  it('tells a player whose seat is gone to join again', () => {
    expect(noticeText('unknown-player')).toBe(t.notice.seatGone);
    expect(noticeText('not-in-room')).toBe(t.notice.seatGone);
  });

  it('asks to try again later when the server holds as many rooms as it may', () => {
    expect(noticeText('server-busy')).toBe(t.notice.serverBusy);
  });

  it('explains a move refused at the step limit', () => {
    expect(noticeText('step-limit')).toBe(t.play.stepLimit);
  });

  it('explains a move refused because the article is banned this round', () => {
    expect(noticeText('banned-article')).toBe('Artikel itu dilarang di ronde ini.');
  });

  it('tells the host that the start and target of a round cannot be banned', () => {
    expect(settingsNoticeText('banned-endpoint')).toBe(
      'Artikel awal atau tujuan tidak boleh dilarang.',
    );
  });

  it('explains a request that could not reach the server', () => {
    expect(noticeText('offline')).toBe(t.notice.offline);
  });
});

describe('name notices', () => {
  const issues = (name: string) => {
    const parsed = nameSchema.safeParse(name);
    if (parsed.success) throw new Error(`expected ${name} to be refused`);
    return parsed.error.issues;
  };

  it('says which character is the problem when a name carries an invisible or joining one', () => {
    expect(nameNoticeText(issues('Rani \u{1F469}\u200D\u{1F4BB}'))).toBe(t.notice.nameHidden);
    expect(nameNoticeText(issues('Ra\u200Bni'))).toBe(t.notice.nameHidden);
  });

  it('asks for a name of the right length otherwise', () => {
    expect(nameNoticeText(issues('   '))).toBe(t.notice.badName);
    expect(nameNoticeText(issues('x'.repeat(17)))).toBe(t.notice.badName);
  });
});

describe('presenter notices', () => {
  it('explains why the host cannot leave the presenter screen in a full room', () => {
    expect(presenterNoticeText('room-full')).toBe(t.lobby.presenterFull);
    expect(presenterNoticeText('offline')).toBe(t.notice.offline);
    expect(presenterNoticeText('wrong-phase')).toBe(t.notice.generic);
  });
});

describe('relay notices', () => {
  it('tells a player whose turn began while suggesting to click again', () => {
    expect(relayNoticeText('own-turn')).toBe(t.relay.ownTurn);
    expect(relayNoticeText('offline')).toBe(t.notice.offline);
  });
});

describe('team notices', () => {
  it('says when and by whom players can be moved', () => {
    expect(teamNoticeText('wrong-phase')).toBe(t.teams.wrongPhase);
    expect(teamNoticeText('not-host')).toBe(t.teams.notHost);
    expect(teamNoticeText('offline')).toBe(t.notice.offline);
  });
});

describe('lobbyLine', () => {
  const base = { mode: 'balapan', teamPlay: 'serentak', theme: null, roundCount: 3 } as const;

  it('names the mode and the rounds, and the theme when one is set', () => {
    expect(lobbyLine(base)).toBe('Balapan · 3 ronde');
    expect(lobbyLine({ ...base, theme: { name: 'Makanan & Minuman' } })).toBe(
      'Balapan · Tema Makanan & Minuman · 3 ronde',
    );
    expect(
      lobbyLine({
        mode: 'tim-lawan-tim',
        teamPlay: 'estafet',
        theme: { name: 'Olahraga' },
        roundCount: 5,
      }),
    ).toBe('Tim Lawan Tim · Estafet · Tema Olahraga · 5 ronde');
  });
});
