import { describe, expect, it } from 'vitest';
import { noticeText, presenterNoticeText, relayNoticeText, t, teamNoticeText } from './id';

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

  it('explains a request that could not reach the server', () => {
    expect(noticeText('offline')).toBe(t.notice.offline);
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
