import { describe, expect, it } from 'vitest';
import { noticeText, presenterNoticeText, t } from './id';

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
