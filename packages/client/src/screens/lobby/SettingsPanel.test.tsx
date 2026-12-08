import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { defaultRoundConfig, defaultSettings, endRoundNow, selectView } from '@wiki-sprint/shared';
import type { ClientView, SessionSettings, ThemeInfo } from '@wiki-sprint/shared';
import { NOW, T0, lobby, ok, playing } from '@wiki-sprint/shared/testkit';
import type { ClientAck } from '../../state/connection';
import { useSession } from '../../state/store';
import { t } from '../../text/id';
import { SettingsPanel } from './SettingsPanel';

const cleanups: (() => void)[] = [];

const viewWith = (settings: Partial<SessionSettings> = {}): ClientView =>
  selectView(lobby(['Rani', 'Bimo'], settings), 'rani', T0);

/** Records every settings message; each answer waits until the test gives it. */
function fakeServer() {
  const sent: SessionSettings[] = [];
  const answers: ((ack: ClientAck) => void)[] = [];
  const original = useSession.getState().send;
  useSession.setState({
    send: (async (_name: string, payload: { settings: SessionSettings }) => {
      sent.push(payload.settings);
      return new Promise<ClientAck>((resolve) => answers.push(resolve));
    }) as typeof original,
  });
  cleanups.push(() => useSession.setState({ send: original }));
  return {
    sent,
    answer: (ack: ClientAck) => act(async () => answers.shift()!(ack)),
  };
}

/** Article loads for the pair check wait until the test lets them through. */
function heldArticles() {
  const held: (() => void)[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    const page = new URL(url).searchParams.get('page');
    if (page === null) return Promise.resolve(new Response(JSON.stringify({ query: {} })));
    const body = JSON.stringify({ parse: { title: page, displaytitle: page, text: '<p></p>' } });
    return new Promise<Response>((resolve) => held.push(() => resolve(new Response(body))));
  });
  cleanups.push(() => vi.unstubAllGlobals());
  return { release: () => act(async () => held.splice(0).forEach((go) => go())) };
}

function mount(view: ClientView) {
  const container = document.createElement('div');
  document.body.append(container);
  let root: Root;
  act(() => {
    root = createRoot(container);
    root.render(<SettingsPanel view={view} />);
  });
  cleanups.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  const radio = (label: string) =>
    [...container.querySelectorAll('label')]
      .find((l) => l.textContent === label)!
      .querySelector('input')!;
  const field = (label: string) => {
    const name = [...container.querySelectorAll('label')].find((l) => l.textContent === label)!;
    return container.querySelector<HTMLInputElement>(`#${CSS.escape(name.htmlFor)}`)!;
  };
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((b) => b.textContent === label)!;
  return {
    container,
    radio,
    select: (label: string, value: string) =>
      act(() => {
        const input = field(label) as unknown as HTMLSelectElement;
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(
          input,
          value,
        );
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }),
    show: (next: ClientView) => act(() => root.render(<SettingsPanel view={next} />)),
    click: (element: HTMLElement) => act(async () => element.click()),
    type: (label: string, text: string) =>
      act(() => {
        const input = field(label);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
          input,
          text,
        );
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }),
    button,
  };
}

describe('SettingsPanel', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  });

  it('builds a change on the accepted ones, and shows them all until a view confirms them', async () => {
    const server = fakeServer();
    const panel = mount(viewWith());
    await panel.click(panel.radio(t.modes['tim-lawan-tim']));
    await server.answer({ ok: true });
    await panel.click(panel.radio(t.settings.perRound));
    expect(server.sent[1]).toMatchObject({ mode: 'tim-lawan-tim', perRound: true });
    await server.answer({ ok: true });
    expect(panel.radio(t.modes['tim-lawan-tim']).checked).toBe(true);
    expect(panel.radio(t.settings.perRound).checked).toBe(true);
  });

  it('builds a pair checked across the view that confirms earlier changes on that view', async () => {
    const server = fakeServer();
    const articles = heldArticles();
    const panel = mount(viewWith());
    await panel.click(panel.radio(t.modes['tim-lawan-tim']));
    await server.answer({ ok: true });
    await panel.click(panel.radio(t.settings.perRound));
    await server.answer({ ok: true });
    await panel.click(panel.button(t.settings.choosePair));
    panel.type(t.settings.startArticle, 'Alfa');
    panel.type(t.settings.targetArticle, 'Zeta');
    await panel.click(panel.button(t.settings.usePair));

    // The view with both accepted changes arrives while the pair is being checked.
    panel.show(viewWith({ mode: 'tim-lawan-tim', perRound: true }));
    await articles.release();

    expect(server.sent).toHaveLength(3);
    expect(server.sent[2]).toMatchObject({ mode: 'tim-lawan-tim', perRound: true });
    expect(server.sent[2]!.rounds[0]!.pair).toEqual({ start: 'Alfa', target: 'Zeta' });
  });

  describe('how the teams play', () => {
    const choice = (container: HTMLElement) => container.querySelector('[data-testid="team-play"]');
    // "Estafet" is also a mode, so the choice is looked up inside its own group.
    const option = (container: HTMLElement, label: string) =>
      [...choice(container)!.querySelectorAll('label')]
        .find((l) => l.textContent === label)!
        .querySelector('input')!;

    it('is offered in Tim Lawan Tim only, with Serentak chosen first', () => {
      fakeServer();
      const panel = mount(viewWith());
      expect(choice(panel.container)).toBeNull();
      panel.show(viewWith({ mode: 'tim-lawan-tim' }));
      expect(choice(panel.container)?.querySelector('legend')?.textContent).toBe(
        t.settings.teamPlay,
      );
      expect(option(panel.container, t.teamPlays.serentak).checked).toBe(true);
      expect(option(panel.container, t.teamPlays.estafet).checked).toBe(false);
      expect(panel.container.textContent).not.toContain(t.settings.turnSec);
    });

    it('choosing Estafet sends it and brings the turn length the relay already uses', async () => {
      const server = fakeServer();
      const panel = mount(viewWith({ mode: 'tim-lawan-tim' }));
      await panel.click(option(panel.container, t.teamPlays.estafet));
      expect(server.sent[0]).toMatchObject({ mode: 'tim-lawan-tim', teamPlay: 'estafet' });
      await server.answer({ ok: true });
      expect(option(panel.container, t.teamPlays.estafet).checked).toBe(true);
      expect(panel.container.textContent).toContain(t.settings.turnSec);
      expect(panel.container.textContent).toContain(t.settings.teamPlayHint.estafet);
      panel.select(t.settings.turnSec, '10');
      expect(server.sent[1]).toMatchObject({ teamPlay: 'estafet', turnSec: 10 });
    });

    it('leaving Tim Lawan Tim sends the default back', async () => {
      const server = fakeServer();
      const panel = mount(viewWith({ mode: 'tim-lawan-tim', teamPlay: 'estafet' }));
      await panel.click(panel.radio(t.modes.balapan));
      expect(server.sent[0]).toMatchObject({ mode: 'balapan', teamPlay: 'serentak' });
    });

    it('cannot be changed between rounds, but the turn length can', () => {
      fakeServer();
      const lobbyView = viewWith({ mode: 'tim-lawan-tim', teamPlay: 'estafet' });
      const panel = mount({ ...lobbyView, phase: 'round-result' });
      expect(choice(panel.container)).toBeNull();
      expect(panel.container.textContent).toContain(t.settings.turnSec);
    });

    it('a guest reads the choice and the turn length in the summary', () => {
      const guest = (settings: Partial<SessionSettings>) =>
        mount(selectView(lobby(['Rani', 'Bimo'], settings), 'bimo', T0)).container;
      const relay = guest({ mode: 'tim-lawan-tim', teamPlay: 'estafet', turnSec: 15 });
      expect(relay.querySelector('[data-testid="summary-team-play"]')?.textContent).toBe(
        t.teamPlays.estafet,
      );
      expect(relay.querySelector('[data-testid="summary-turn"]')?.textContent).toBe(
        t.settings.seconds(15),
      );
      expect(relay.querySelector('[data-testid="round-1"]')?.textContent).toContain('5:00');
      const together = guest({ mode: 'tim-lawan-tim' });
      expect(together.querySelector('[data-testid="summary-team-play"]')?.textContent).toBe(
        t.teamPlays.serentak,
      );
      expect(together.querySelector('[data-testid="summary-turn"]')).toBeNull();
      expect(guest({}).querySelector('[data-testid="summary-team-play"]')).toBeNull();
    });
  });

  describe('theme', () => {
    const THEMES: ThemeInfo[] = [
      {
        id: 'bawaan:makanan',
        name: 'Makanan & Minuman',
        description: 'Masakan Nusantara dan minuman sehari-hari.',
        articleCount: 44,
        fallbacks: { easy: 'medium' },
      },
      {
        id: 'bawaan:olahraga',
        name: 'Olahraga',
        description: 'Cabang olahraga dan kejuaraan.',
        articleCount: 26,
        fallbacks: {},
      },
    ];
    const themedView = (viewerId: string, settings: Partial<SessionSettings> = {}): ClientView =>
      selectView(
        {
          ...lobby(['Rani', 'Bimo'], { theme: 'bawaan:makanan', ...settings }),
          themeName: 'Makanan & Minuman',
        },
        viewerId,
        T0,
      );
    const chooser = (container: HTMLElement) =>
      container.querySelector<HTMLElement>('[data-testid="theme"]')!;
    const part = (container: HTMLElement, name: string) =>
      chooser(container).querySelector(`[data-testid="theme-current-${name}"]`)!.textContent;
    const hint = (container: HTMLElement) =>
      container.querySelector('[data-testid="theme-hint"]')!.textContent;
    const tileIcon = (within: Element) =>
      within.querySelector<HTMLElement>('.theme-tile')!.dataset.icon;
    const dialog = (container: HTMLElement) => container.querySelector('dialog');
    const cards = (container: HTMLElement) => [
      ...dialog(container)!.querySelectorAll<HTMLButtonElement>('[data-testid="theme-card"]'),
    ];
    const cardNamed = (container: HTMLElement, name: string) =>
      cards(container).find(
        (card) => card.querySelector('.theme-card-name')!.textContent === name,
      )!;

    type Panel = ReturnType<typeof mount>;
    const open = (panel: Panel) => panel.click(panel.button(t.settings.themeChange));
    /** Opens the dialog and presses the card of a theme, as the host does to choose it. */
    async function choose(panel: Panel, name: string): Promise<void> {
      await open(panel);
      await panel.click(cardNamed(panel.container, name));
    }

    function offerThemes(themes = THEMES): void {
      useSession.setState({ themes });
      cleanups.push(() => useSession.setState({ themes: [] }));
    }

    it('is a card right after the mode, showing Campuran, with a button that opens the chooser', () => {
      fakeServer();
      offerThemes();
      const panel = mount(viewWith());
      const { container } = panel;
      const card = chooser(container).querySelector('[role="group"]')!;
      expect(document.getElementById(card.getAttribute('aria-labelledby')!)!.textContent).toBe(
        t.settings.theme,
      );
      expect(part(container, 'name')).toBe(t.settings.themeMixed);
      expect(part(container, 'line')).toBe(t.settings.themeMixedHint);
      expect(tileIcon(card)).toBe('campuran');
      expect(panel.button(t.settings.themeChange)).toBeDefined();
      expect(hint(container)).toBe('');
      expect(container.querySelector('select[id$="theme"]')).toBeNull();
      expect(dialog(container)).toBeNull();
      const groups = [...container.querySelectorAll('fieldset, [data-testid="theme"]')];
      expect(groups.indexOf(chooser(container))).toBe(1);
      expect(groups[0]?.querySelector('legend')?.textContent).toBe(t.settings.mode);
    });

    it('opens a dialog offering Campuran first and then every theme, each as a card with its icon', async () => {
      fakeServer();
      offerThemes([
        ...THEMES,
        {
          id: 'bawaan:belum-dikenal',
          name: 'Tema Baru',
          description: 'Belum punya gambar di halaman ini.',
          articleCount: 12,
          fallbacks: {},
        },
      ]);
      const panel = mount(viewWith());
      await open(panel);
      const shown = dialog(panel.container)!;
      expect(shown.hasAttribute('open')).toBe(true);
      expect(document.getElementById(shown.getAttribute('aria-labelledby')!)!.textContent).toBe(
        'Pilih tema',
      );
      expect(shown.contains(document.activeElement)).toBe(true);
      expect(
        cards(panel.container).map((card) => [
          card.querySelector('.theme-card-name')!.textContent,
          card.querySelector('.theme-card-text')!.textContent,
          card.querySelector('.theme-card-meta')?.textContent ?? null,
          tileIcon(card),
          card.getAttribute('aria-pressed'),
        ]),
      ).toEqual([
        [t.settings.themeMixed, t.settings.themeMixedHint, null, 'campuran', 'true'],
        [
          'Makanan & Minuman',
          'Masakan Nusantara dan minuman sehari-hari.',
          '44 artikel',
          'makanan',
          'false',
        ],
        ['Olahraga', 'Cabang olahraga dan kejuaraan.', '26 artikel', 'olahraga', 'false'],
        ['Tema Baru', 'Belum punya gambar di halaman ini.', '12 artikel', 'buku', 'false'],
      ]);
      expect(shown.querySelector('[role="tablist"]')).toBeNull();
      for (const icon of shown.querySelectorAll('svg'))
        expect(icon.getAttribute('aria-hidden')).toBe('true');
    });

    it('marks the chosen theme in the dialog with a tick, not by colour alone', async () => {
      fakeServer();
      offerThemes();
      const panel = mount(themedView('rani'));
      await open(panel);
      const pressed = cards(panel.container).filter(
        (card) => card.getAttribute('aria-pressed') === 'true',
      );
      expect(pressed).toEqual([cardNamed(panel.container, 'Makanan & Minuman')]);
      expect(
        cards(panel.container).map(
          (card) => card.querySelector('[data-testid="theme-card-check"]') !== null,
        ),
      ).toEqual([false, true, false]);
    });

    it('closes by its button or by Escape without a change, and gives the focus back to the button', async () => {
      const server = fakeServer();
      offerThemes();
      const panel = mount(viewWith());
      const trigger = panel.button(t.settings.themeChange);
      await open(panel);
      expect(document.activeElement).not.toBe(trigger);
      await panel.click(
        [...dialog(panel.container)!.querySelectorAll('button')].find(
          (button) => button.textContent === 'Tutup',
        )!,
      );
      expect(dialog(panel.container)).toBeNull();
      expect(document.activeElement).toBe(trigger);

      await open(panel);
      trigger.blur();
      // What the browser sends the dialog when Escape is pressed.
      const escape = new Event('cancel', { cancelable: true });
      await act(async () => dialog(panel.container)!.dispatchEvent(escape));
      expect(escape.defaultPrevented).toBe(true);
      expect(dialog(panel.container)).toBeNull();
      expect(document.activeElement).toBe(trigger);
      expect(server.sent).toEqual([]);

      // Escape typed inside the dialog closes it too, wherever the focus is in it.
      await open(panel);
      const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      await act(async () => cards(panel.container)[1]!.dispatchEvent(key));
      expect(key.defaultPrevented).toBe(true);
      expect(dialog(panel.container)).toBeNull();
      expect(document.activeElement).toBe(trigger);
      expect(server.sent).toEqual([]);
    });

    it('keeps Tab inside the dialog: past the last stop comes the first, and the other way round', async () => {
      fakeServer();
      offerThemes();
      const panel = mount(viewWith());
      await open(panel);
      const close = [...dialog(panel.container)!.querySelectorAll('button')].find(
        (button) => button.textContent === 'Tutup',
      )!;
      const last = cards(panel.container).at(-1)!;
      const tab = (from: HTMLElement, shiftKey: boolean) => {
        from.focus();
        const event = new KeyboardEvent('keydown', {
          key: 'Tab',
          shiftKey,
          bubbles: true,
          cancelable: true,
        });
        act(() => void from.dispatchEvent(event));
        return event.defaultPrevented;
      };
      expect(tab(last, false)).toBe(true);
      expect(document.activeElement).toBe(close);
      expect(tab(close, true)).toBe(true);
      expect(document.activeElement).toBe(last);
      // Between the ends the browser moves the focus itself.
      expect(tab(cards(panel.container)[0]!, false)).toBe(false);
      expect(tab(last, true)).toBe(false);
    });

    it('choosing a theme sends its id and shows its description and size at once', async () => {
      const server = fakeServer();
      offerThemes();
      const panel = mount(viewWith());
      await choose(panel, 'Olahraga');
      expect(server.sent).toHaveLength(1);
      expect(server.sent[0]).toEqual({
        ...defaultSettings(),
        theme: 'bawaan:olahraga',
      });
      expect(dialog(panel.container)).toBeNull();
      expect(document.activeElement).toBe(panel.button(t.settings.themeChange));
      expect(part(panel.container, 'name')).toBe('Olahraga');
      expect(part(panel.container, 'line')).toBe(
        t.settings.themeHint('Cabang olahraga dan kejuaraan.', 26),
      );
      expect(tileIcon(chooser(panel.container))).toBe('olahraga');
      await server.answer({ ok: true });
      await choose(panel, t.settings.themeMixed);
      expect(server.sent[1]).toMatchObject({ theme: null });
      expect(part(panel.container, 'name')).toBe(t.settings.themeMixed);
    });

    it('goes back to the theme the server holds when the change is refused', async () => {
      const server = fakeServer();
      offerThemes();
      const panel = mount(themedView('rani'));
      await choose(panel, 'Olahraga');
      expect(part(panel.container, 'name')).toBe('Olahraga');
      await server.answer({ ok: false, reason: 'invalid-settings' });
      expect(part(panel.container, 'name')).toBe('Makanan & Minuman');
      expect(panel.container.querySelector('[role="alert"]')?.textContent).toBe(
        t.settings.rejected,
      );
    });

    it('says which difficulty of the rounds the theme has no pairs for', () => {
      fakeServer();
      offerThemes();
      const easy = { ...defaultRoundConfig(), difficulty: 'easy' as const };
      const panel = mount(themedView('rani'));
      expect(part(panel.container, 'line')).toBe(
        t.settings.themeHint('Masakan Nusantara dan minuman sehari-hari.', 44),
      );
      expect(hint(panel.container)).toBe('');
      panel.show(themedView('rani', { rounds: [easy, easy, easy] }));
      expect(hint(panel.container)).toBe(
        t.settings.themeFallback(t.difficulties.easy, t.difficulties.medium),
      );
    });

    it('still shows the chosen theme by name before the list of themes has arrived', () => {
      fakeServer();
      const { container } = mount(themedView('rani'));
      expect(part(container, 'name')).toBe('Makanan & Minuman');
      expect(part(container, 'line')).toBe('');
      expect(tileIcon(chooser(container))).toBe('makanan');
    });

    it('can be changed between rounds, where the mode cannot', async () => {
      const server = fakeServer();
      offerThemes();
      const panel = mount({ ...viewWith(), phase: 'round-result' });
      expect(chooser(panel.container)).not.toBeNull();
      expect(panel.container.textContent).not.toContain(t.modes.estafet);
      await choose(panel, 'Olahraga');
      expect(server.sent[0]).toMatchObject({ theme: 'bawaan:olahraga' });
    });

    it('a guest reads the theme in the summary, Campuran when there is none', () => {
      const themed = mount(themedView('bimo')).container;
      expect(themed.querySelector('[data-testid="summary-theme"]')?.textContent).toBe(
        'Makanan & Minuman',
      );
      expect(themed.querySelector('[data-testid="theme"]')).toBeNull();
      expect(themed.querySelector('button')).toBeNull();
      const mixed = mount(selectView(lobby(['Rani', 'Bimo']), 'bimo', T0)).container;
      expect(mixed.querySelector('[data-testid="summary-theme"]')?.textContent).toBe(
        t.settings.themeMixed,
      );
    });
  });
  describe('hints', () => {
    const toggle = (container: HTMLElement) => container.querySelector('[data-testid="hints"]');

    it('Balapan has a Petunjuk toggle, Boleh by default; choosing Tidak sends the settings', async () => {
      const server = fakeServer();
      const panel = mount(viewWith());
      expect(toggle(panel.container)?.querySelector('legend')?.textContent).toBe(t.settings.hints);
      expect(panel.radio(t.settings.hintsOn).checked).toBe(true);
      expect(toggle(panel.container)?.textContent).toContain(t.settings.hintsHint.on);
      await panel.click(panel.radio(t.settings.hintsOff));
      expect(server.sent.map((settings) => settings.hints)).toEqual([false]);
      expect(panel.radio(t.settings.hintsOff).checked).toBe(true);
      expect(toggle(panel.container)?.textContent).toContain(t.settings.hintsHint.off);
      await server.answer({ ok: true });
      panel.show(viewWith({ hints: false }));
      expect(panel.radio(t.settings.hintsOff).checked).toBe(true);
    });

    it('the other modes have no such toggle, and keep the choice untouched', async () => {
      const server = fakeServer();
      const panel = mount(viewWith({ hints: false }));
      await panel.click(panel.radio(t.modes.estafet));
      expect(toggle(panel.container)).toBeNull();
      expect(server.sent.at(-1)).toMatchObject({ mode: 'estafet', hints: false });
    });

    it('a guest reads the choice in the summary, in Balapan only', () => {
      const guestView = (settings: Partial<SessionSettings>): ClientView =>
        selectView(lobby(['Rani', 'Bimo'], settings), 'bimo', T0);
      const summary = (settings: Partial<SessionSettings>) =>
        mount(guestView(settings)).container.querySelector('[data-testid="summary-hints"]');
      expect(summary({})?.textContent).toBe(t.settings.hintsOn);
      expect(summary({ hints: false })?.textContent).toBe(t.settings.hintsOff);
      expect(summary({ mode: 'tim-lawan-waktu' })).toBeNull();
    });
  });

  describe('the Back rule and the banned articles of a round', () => {
    /** A wiki that knows these articles; `Pintas` redirects to Beta, `Templat:Kotak` exists too. */
    function wikiWith(titles: string[]) {
      vi.stubGlobal('fetch', async (url: string) => {
        const params = new URL(url).searchParams;
        const asked = params.get('page');
        if (asked === null) return new Response(JSON.stringify({ query: { prefixsearch: [] } }));
        const title = asked === 'Pintas' ? 'Beta' : asked;
        if (!titles.includes(title))
          return new Response(JSON.stringify({ error: { code: 'missingtitle' } }));
        return new Response(
          JSON.stringify({ parse: { title, displaytitle: title, text: '<p></p>' } }),
        );
      });
      cleanups.push(() => vi.unstubAllGlobals());
    }

    const row = (container: HTMLElement, position = 1) =>
      container.querySelector<HTMLElement>(`[data-testid="round-${position}"]`)!;
    const chips = (container: HTMLElement, position = 1) =>
      [...row(container, position).querySelectorAll('[data-testid="ban-chip"]')].map((chip) =>
        chip.textContent?.replace('×', ''),
      );
    const marks = (container: HTMLElement, position: number) =>
      [...row(container, position).querySelectorAll('[data-testid="round-mark"]')].map(
        (mark) => mark.textContent,
      );
    const rounds = (edit: (index: number) => Partial<SessionSettings['rounds'][number]>) =>
      [0, 1, 2].map((index) => ({ ...defaultRoundConfig(), ...edit(index) }));
    const alert = (container: HTMLElement) =>
      container.querySelector('[data-testid="ban-adder"] [role="alert"]')?.textContent;

    async function ban(panel: ReturnType<typeof mount>, title: string): Promise<void> {
      await panel.click(panel.button(t.settings.bannedAdd));
      panel.type(t.settings.bannedTitle, title);
      await panel.click(panel.button(t.settings.bannedUse));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }

    it('offers Tombol Kembali with three choices, and says what the choice comes to', async () => {
      const server = fakeServer();
      const panel = mount(viewWith());
      const hint = () => panel.container.querySelector('[data-testid="back-hint"]')?.textContent;
      const options = [...row(panel.container).querySelectorAll('select')]
        .at(2)!
        .querySelectorAll('option');
      expect([...options].map((option) => option.textContent)).toEqual([
        'Ikut kesulitan',
        'Boleh',
        'Tidak',
      ]);
      expect(hint()).toBe(t.settings.backHint(t.difficulties.medium, true));
      panel.select(t.settings.back, 'tidak');
      expect(server.sent.at(-1)!.rounds.map((round) => round.back)).toEqual([
        'tidak',
        'tidak',
        'tidak',
      ]);
      expect(hint()).toBe(t.settings.backHint(t.difficulties.medium, false));
      await server.answer({ ok: true });
      panel.show(viewWith({ rounds: rounds(() => ({ difficulty: 'professional' })) }));
      expect(hint()).toBe(t.settings.backHint(t.difficulties.professional, false));
      panel.show(
        viewWith({ rounds: rounds(() => ({ difficulty: 'professional', back: 'boleh' })) }),
      );
      expect(hint()).toBe(t.settings.backHint(t.difficulties.professional, true));
    });

    it('adds a banned article by its canonical title and removes it again', async () => {
      wikiWith(['Beta', 'Gama']);
      const server = fakeServer();
      const panel = mount(viewWith());
      const setting = panel.container.querySelector('[data-testid="banned-setting"]')!;
      expect(setting.textContent).toContain(t.settings.banned);
      expect(setting.textContent).toContain('Ronde bisa jadi jauh lebih sulit.');
      await ban(panel, 'Pintas');
      expect(server.sent.at(-1)!.rounds[0]!.banned).toEqual(['Beta']);
      expect(chips(panel.container)).toEqual(['Beta']);
      expect(panel.container.querySelector('[data-testid="ban-adder"]')).toBeNull();
      await ban(panel, 'Gama');
      expect(server.sent.at(-1)!.rounds[0]!.banned).toEqual(['Beta', 'Gama']);
      await panel.click(
        panel.container.querySelector<HTMLElement>(
          `[aria-label="${t.settings.bannedRemove('Beta')}"]`,
        )!,
      );
      expect(server.sent.at(-1)!.rounds[0]!.banned).toEqual(['Gama']);
      expect(chips(panel.container)).toEqual(['Gama']);
    });

    it('refuses a duplicate, an article that does not exist and a page that is not an article', async () => {
      wikiWith(['Beta', 'Templat:Kotak']);
      const server = fakeServer();
      const panel = mount(viewWith({ rounds: rounds(() => ({ banned: ['Beta'] })) }));
      await ban(panel, 'Pintas');
      expect(alert(panel.container)).toBe(t.settings.bannedDuplicate);
      panel.type(t.settings.bannedTitle, 'Xyzzy');
      expect(alert(panel.container)).toBeUndefined();
      await panel.click(panel.button(t.settings.bannedUse));
      expect(alert(panel.container)).toBe(t.settings.pairMissing);
      panel.type(t.settings.bannedTitle, 'Templat:Kotak');
      await panel.click(panel.button(t.settings.bannedUse));
      expect(alert(panel.container)).toBe(t.settings.bannedNotArticle);
      expect(server.sent).toEqual([]);
      expect(chips(panel.container)).toEqual(['Beta']);
    });

    it('takes no fourth banned article', () => {
      fakeServer();
      const panel = mount(viewWith({ rounds: rounds(() => ({ banned: ['Beta', 'Gama'] })) }));
      expect(panel.button(t.settings.bannedAdd)).toBeDefined();
      panel.show(viewWith({ rounds: rounds(() => ({ banned: ['Beta', 'Gama', 'Delta'] })) }));
      expect(panel.button(t.settings.bannedAdd)).toBeUndefined();
      expect(
        panel.container.querySelector('[data-testid="banned-setting"]')!.textContent,
      ).toContain(t.settings.bannedFull);
    });

    it('refuses the start or target of the pair picked for that round, and says so', async () => {
      wikiWith(['Alfa', 'Zeta']);
      const server = fakeServer();
      const pair = { start: 'Alfa', target: 'Zeta' };
      const panel = mount(
        viewWith({ perRound: true, rounds: rounds((i) => (i === 0 ? { pair } : {})) }),
      );
      await panel.click(
        [...row(panel.container).querySelectorAll('button')].find(
          (b) => b.textContent === t.settings.bannedAdd,
        )!,
      );
      panel.type(t.settings.bannedTitle, 'Zeta');
      await panel.click(panel.button(t.settings.bannedUse));
      expect(alert(panel.container)).toBe('Artikel awal atau tujuan tidak boleh dilarang.');
      expect(server.sent).toEqual([]);
    });

    it('shows the reason when the server refuses a ban on a start or target', async () => {
      const server = fakeServer();
      const panel = mount(viewWith());
      panel.select(t.settings.back, 'tidak');
      await server.answer({ ok: false, reason: 'banned-endpoint' });
      expect(panel.container.querySelector('[role="alert"]')?.textContent).toBe(
        'Artikel awal atau tujuan tidak boleh dilarang.',
      );
    });

    it('marks the rounds with bans or a Back rule of their own when rounds are set one by one', () => {
      fakeServer();
      const each = rounds((i) =>
        i === 1
          ? { back: 'tidak', banned: ['Beta', 'Gama'] }
          : i === 2
            ? { difficulty: 'professional', back: 'boleh' }
            : {},
      );
      const panel = mount(viewWith({ perRound: true, rounds: each }));
      expect(marks(panel.container, 1)).toEqual([]);
      expect(marks(panel.container, 2)).toEqual(['Kembali: tidak', '2 terlarang']);
      expect(marks(panel.container, 3)).toEqual(['Kembali: boleh']);
      expect(chips(panel.container, 2)).toEqual(['Beta', 'Gama']);
    });

    it('a guest reads both in the summary, without the banned titles', () => {
      const each = rounds((i) => (i === 1 ? { back: 'tidak', banned: ['Beta', 'Gama'] } : {}));
      const view = selectView(
        lobby(['Rani', 'Bimo'], { perRound: true, rounds: each }),
        'bimo',
        T0,
      );
      const panel = mount(view);
      expect(row(panel.container, 1).textContent).not.toContain('terlarang');
      expect(row(panel.container, 2).textContent).toContain('Kembali: tidak · 2 terlarang');
      expect(panel.container.textContent).not.toContain('Beta');
    });
  });
  describe('room capacity', () => {
    const many = (count: number): string[] => [
      'Rani',
      ...Array.from({ length: count - 1 }, (_, i) => `P${i + 1}`),
    ];
    const hint = (container: HTMLElement, testId: string) =>
      container.querySelector(`[data-testid="${testId}"]`)?.textContent;

    it('offers the four sizes with eight chosen, and sends the one the host picks', async () => {
      const server = fakeServer();
      const panel = mount(viewWith());
      const sizes = [8, 20, 50, 100].map((size) => panel.radio(`${size} pemain`));
      expect(sizes.map((input) => input.checked)).toEqual([true, false, false, false]);
      expect(sizes.map((input) => input.disabled)).toEqual([false, false, false, false]);
      expect(hint(panel.container, 'mode-reason')).toBeUndefined();
      await panel.click(panel.radio('50 pemain'));
      expect(server.sent.at(-1)!.capacity).toBe(50);
    });

    it('disables Estafet in a room for more than twenty, and says why in one line', () => {
      fakeServer();
      const panel = mount(viewWith({ capacity: 50 }));
      expect(panel.radio(t.modes.estafet).disabled).toBe(true);
      expect(panel.radio(t.modes.balapan).disabled).toBe(false);
      expect(panel.radio(t.modes['tim-lawan-tim']).disabled).toBe(false);
      expect(hint(panel.container, 'mode-reason')).toBe(
        'Estafet hanya untuk ruang sampai 20 pemain.',
      );
    });

    it('disables the team relay in a room for more than twenty', () => {
      fakeServer();
      const panel = mount(viewWith({ capacity: 100, mode: 'tim-lawan-tim' }));
      expect(panel.radio(t.teamPlays.estafet).disabled).toBe(true);
      expect(panel.radio(t.teamPlays.serentak).disabled).toBe(false);
    });

    it('disables the sizes over twenty while the room plays by turns, with the reason', () => {
      fakeServer();
      const panel = mount(viewWith({ mode: 'estafet' }));
      expect([8, 20, 50, 100].map((size) => panel.radio(`${size} pemain`).disabled)).toEqual([
        false,
        false,
        true,
        true,
      ]);
      expect(hint(panel.container, 'capacity-reason')).toBe(
        'Estafet hanya untuk ruang sampai 20 pemain.',
      );
    });

    it('disables the sizes below the players already seated, and says how many there are', () => {
      fakeServer();
      const view = selectView(lobby(many(12), { capacity: 50 }), 'rani', T0);
      const panel = mount(view);
      expect([8, 20, 50, 100].map((size) => panel.radio(`${size} pemain`).disabled)).toEqual([
        true,
        false,
        false,
        false,
      ]);
      expect(hint(panel.container, 'capacity-players')).toBe(t.settings.capacityBelowPlayers(12));
    });

    it('shows the reason when the server refuses a size', async () => {
      const server = fakeServer();
      const panel = mount(viewWith());
      await panel.click(panel.radio('20 pemain'));
      await server.answer({ ok: false, reason: 'capacity-mode-limit' });
      expect(panel.container.querySelector('[role="alert"]')?.textContent).toBe(
        'Estafet hanya untuk ruang sampai 20 pemain.',
      );
    });

    it('a guest reads the size in the summary', () => {
      const view = selectView(lobby(['Rani', 'Bimo'], { capacity: 50 }), 'bimo', T0);
      const panel = mount(view);
      expect(hint(panel.container, 'summary-capacity')).toContain('50 pemain');
    });
  });

  describe('finding in the page', () => {
    const findHint = (container: HTMLElement) =>
      container.querySelector('[data-testid="find-hint"]')?.textContent;
    const findSelect = (container: HTMLElement, position = 1) =>
      [
        ...container.querySelector(`[data-testid="round-${position}"]`)!.querySelectorAll('select'),
      ].at(3)!;

    it('offers Cari di halaman next to Tombol Kembali, allowed unless the host says otherwise', () => {
      fakeServer();
      const panel = mount(viewWith());
      const labels = [
        ...panel.container.querySelector('[data-testid="round-1"]')!.querySelectorAll('label'),
      ].map((label) => label.textContent);
      expect(labels.slice(0, 4)).toEqual([
        'Kesulitan',
        'Timer',
        'Tombol Kembali',
        'Cari di halaman',
      ]);
      const select = findSelect(panel.container);
      expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
        'Boleh',
        'Tidak',
      ]);
      expect(select.value).toBe('boleh');
      expect(findHint(panel.container)).toBeUndefined();
    });

    it('sends the choice for every round, and says what it can and cannot do', async () => {
      const server = fakeServer();
      const panel = mount(viewWith());
      panel.select(t.settings.find, 'tidak');
      expect(server.sent.at(-1)!.rounds.map((round) => round.find)).toEqual([
        'tidak',
        'tidak',
        'tidak',
      ]);
      expect(findHint(panel.container)).toBe(
        'Pintasan Ctrl+F / Cmd+F dimatikan. Menu cari bawaan browser tidak bisa dikunci.',
      );
      const select = findSelect(panel.container);
      expect(select.getAttribute('aria-describedby')).toBe(
        panel.container.querySelector('[data-testid="find-hint"]')!.id,
      );
      await server.answer({ ok: true });
      panel.select(t.settings.find, 'boleh');
      expect(server.sent.at(-1)!.rounds.map((round) => round.find)).toEqual([
        'boleh',
        'boleh',
        'boleh',
      ]);
      expect(findHint(panel.container)).toBeUndefined();
    });

    it('is set round by round in the table, and marks the rounds that forbid it', () => {
      const server = fakeServer();
      const rounds = [0, 1, 2].map((i) => ({
        ...defaultRoundConfig(),
        find: i === 1 ? ('tidak' as const) : ('boleh' as const),
      }));
      const panel = mount(viewWith({ perRound: true, rounds }));
      const marks = (position: number) =>
        [
          ...panel.container
            .querySelector(`[data-testid="round-${position}"]`)!
            .querySelectorAll('[data-testid="round-mark"]'),
        ].map((mark) => mark.textContent);
      expect([marks(1), marks(2), marks(3)]).toEqual([[], ['Cari: tidak'], []]);
      expect([1, 2, 3].map((position) => findSelect(panel.container, position).value)).toEqual([
        'boleh',
        'tidak',
        'boleh',
      ]);
      expect(panel.container.querySelectorAll('[data-testid="find-hint"]')).toHaveLength(1);
      act(() => {
        const select = findSelect(panel.container, 3);
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(
          select,
          'tidak',
        );
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(server.sent.at(-1)!.rounds.map((round) => round.find)).toEqual([
        'boleh',
        'tidak',
        'tidak',
      ]);
    });
  });

  describe('the automatic advance', () => {
    const block = (container: HTMLElement) =>
      container.querySelector<HTMLElement>('[data-testid="auto-advance-setting"]')!;
    const checked = (container: HTMLElement) =>
      [...block(container).querySelectorAll('label')]
        .filter((label) => label.querySelector('input')!.checked)
        .map((label) => label.textContent);

    /** Records every message; all are accepted. */
    function recordingServer() {
      const sent: { name: string; payload: unknown }[] = [];
      const original = useSession.getState().send;
      useSession.setState({
        send: (async (name: string, payload: unknown) => {
          sent.push({ name, payload });
          return { ok: true };
        }) as typeof original,
      });
      cleanups.push(() => useSession.setState({ send: original }));
      return sent;
    }

    /** The host's view of a round's result, with the countdown running unless `auto` is false. */
    function resultView(auto = true): ClientView {
      const state = playing(['Rani', 'Bimo'], {
        settings: { roundCount: 3, perRound: true, autoAdvance: auto },
      });
      return selectView(ok(endRoundNow(state, 'rani', NOW)).state, 'rani', NOW);
    }

    it('is off by default, with both choices and what it does', () => {
      fakeServer();
      const panel = mount(viewWith());
      expect(block(panel.container).querySelector('legend')?.textContent).toBe('Lanjut otomatis');
      expect(
        [...block(panel.container).querySelectorAll('label')].map((label) => label.textContent),
      ).toEqual(['Mati', 'Nyala']);
      expect(checked(panel.container)).toEqual(['Mati']);
      expect(block(panel.container).textContent).toContain(
        'Ronde berikutnya mulai sendiri 20 detik setelah hasil tampil.',
      );
    });

    it('sends the choice, in the lobby and between rounds', async () => {
      const server = fakeServer();
      const panel = mount(viewWith());
      await panel.click(block(panel.container).querySelectorAll('input')[1]!);
      expect(server.sent.at(-1)!.autoAdvance).toBe(true);
      expect(checked(panel.container)).toEqual(['Nyala']);
      await server.answer({ ok: true });
      panel.show(resultView());
      expect(checked(panel.container)).toEqual(['Nyala']);
      await panel.click(block(panel.container).querySelectorAll('input')[0]!);
      expect(server.sent.at(-1)!.autoAdvance).toBe(false);
    });

    it('a guest reads it in the summary', () => {
      const guest = (autoAdvance: boolean) =>
        mount(
          selectView(lobby(['Rani', 'Bimo'], { autoAdvance }), 'bimo', T0),
        ).container.querySelector('[data-testid="summary-auto-advance"]')?.textContent;
      expect(guest(true)).toBe('Nyala');
      expect(guest(false)).toBe('Mati');
    });

    it.each([
      ['the pair picker', () => t.settings.choosePair],
      ['the banned-article picker', () => t.settings.bannedAdd],
      ['the theme dialog', () => t.settings.themeChange],
    ])('pauses the countdown when the host opens %s', async (_name, label) => {
      const sent = recordingServer();
      const panel = mount(resultView());
      await panel.click(panel.button(label()));
      expect(sent).toEqual([{ name: 'host:advance', payload: { paused: true } }]);
    });

    it('pauses nothing when there is no countdown to pause', async () => {
      const sent = recordingServer();
      const off = mount(resultView(false));
      await off.click(off.button(t.settings.choosePair));
      const view = resultView();
      const paused = mount({ ...view, advance: { at: null, refused: null } });
      await paused.click(paused.button(t.settings.choosePair));
      const inLobby = mount(viewWith({ autoAdvance: true, perRound: true }));
      await inLobby.click(inLobby.button(t.settings.choosePair));
      expect(sent).toEqual([]);
    });
  });
});
