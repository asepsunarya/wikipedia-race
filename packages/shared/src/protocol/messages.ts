import { z } from 'zod';
import {
  BANNED_MAX,
  CAPACITY_OPTIONS,
  DEFAULT_CAPACITY,
  MAX_STEPS_PER_ROUND,
  ROUND_COUNT_MAX,
  TIMER_MAX_SEC,
  TIMER_MIN_SEC,
  TIMER_STEP_SEC,
  TURN_SEC_OPTIONS,
} from '../engine/defaults.js';
import { THEME_ID_MAX_CHARS } from '../engine/themes.js';
import type { ThemeInfo } from '../engine/themes.js';
import type { ClientView } from '../engine/view.js';
import type { Capacity, PlayerId, RejectReason } from '../engine/types.js';
import { normalizeTitle, sameTitle } from '../titles/titles.js';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const NAME_MAX_CHARS = 16;
const TITLE_MAX_CHARS = 255;
/** Control and format characters: invisible, and some reverse or hide the text around them. */
const CONTROL_CHARACTER = /[\p{Cc}\p{Cf}]/u;
/** At least one character that shows: not a space, a control or format character, or a lone mark. */
const VISIBLE_CHARACTER = /[^\p{White_Space}\p{Cc}\p{Cf}\p{M}]/u;
/** A lone surrogate: the string is not well-formed Unicode and cannot be put in a URL. */
const LONE_SURROGATE = /\p{Cs}/u;

const wellFormed = (text: string): boolean => !LONE_SURROGATE.test(text);

/** The issue message of a name refused for an invisible or joining character. */
export const NAME_HIDDEN_CHARACTER = 'Name has control or format characters';

export const nameSchema = z
  .string()
  .trim()
  .refine((name) => [...name].length >= 1, 'Name is empty')
  .refine((name) => [...name].length <= NAME_MAX_CHARS, 'Name is too long')
  .refine((name) => !CONTROL_CHARACTER.test(name), NAME_HIDDEN_CHARACTER)
  .refine((name) => VISIBLE_CHARACTER.test(name), 'Name has no visible character')
  .refine(wellFormed, 'Name is not well-formed Unicode');

export const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{4}$`), 'Invalid room code');

export const titleSchema = z
  .string()
  .trim()
  .min(1)
  .max(TITLE_MAX_CHARS)
  .refine(wellFormed, 'Title is not well-formed Unicode')
  .refine((title) => normalizeTitle(title) !== '', 'Title is empty once normalised');

const idSchema = z.string().min(1).max(64);

const pairSchema = z
  .object({ start: titleSchema, target: titleSchema })
  .refine((pair) => !sameTitle(pair.start, pair.target), 'Start and target are the same');

const timerSchema = z
  .number()
  .int()
  .min(TIMER_MIN_SEC)
  .max(TIMER_MAX_SEC)
  .refine((sec) => sec % TIMER_STEP_SEC === 0, 'Timer must be a multiple of 30 seconds');

/** The forbidden articles of a round, kept in the normalised form titles are compared in. */
const bannedSchema = z
  .array(titleSchema.transform(normalizeTitle))
  .max(BANNED_MAX)
  .refine((titles) => new Set(titles).size === titles.length, 'A title is banned twice');

const roundConfigSchema = z.object({
  difficulty: z.enum(['easy', 'medium', 'hard', 'professional']),
  timerSec: timerSchema.nullable(),
  pair: pairSchema.nullable(),
  // Settings written before these two existed have neither: Back follows the difficulty and
  // nothing is forbidden.
  back: z.enum(['ikut', 'boleh', 'tidak']).default('ikut'),
  // Settings written before the find rule existed have no such field: finding is allowed.
  find: z.enum(['boleh', 'tidak']).default('boleh'),
  banned: bannedSchema.default([]),
});

export const settingsSchema = z
  .object({
    mode: z.enum(['balapan', 'tim-lawan-waktu', 'estafet', 'tim-lawan-tim']),
    roundCount: z.number().int().min(1).max(ROUND_COUNT_MAX),
    perRound: z.boolean(),
    rounds: z.array(roundConfigSchema).min(1).max(ROUND_COUNT_MAX),
    turnSec: z.literal(TURN_SEC_OPTIONS),
    // Settings written before the team relay existed have no such field and mean the default.
    teamPlay: z.enum(['serentak', 'estafet']).default('serentak'),
    // An id only: whether a theme with that id exists is the server's to say. Settings written
    // before themes existed have no such field and mean Campuran.
    theme: z.string().min(1).max(THEME_ID_MAX_CHARS).nullable().default(null),
    // Settings written before hints existed have no such field and mean hints are allowed.
    hints: z.boolean().default(true),
    // Settings written before rooms had a size have no such field and mean the room of 8.
    capacity: z.literal(CAPACITY_OPTIONS).default(DEFAULT_CAPACITY),
    // Settings written before the automatic advance existed have no such field: it is off.
    autoAdvance: z.boolean().default(false),
  })
  .refine((settings) => settings.rounds.length === settings.roundCount, {
    message: 'rounds must have one entry per round',
    path: ['rounds'],
  });

const countSchema = z.number().int().min(0);

/** A move names the round and the sender's step count, so a stale or repeated move is refused. */
export const moveSchema = z.discriminatedUnion('via', [
  z.object({
    via: z.literal('link'),
    toTitle: titleSchema,
    round: countSchema,
    step: countSchema,
  }),
  z.object({ via: z.literal('back'), round: countSchema, step: countSchema }),
]);

export type MoveMessage = z.infer<typeof moveSchema>;

/**
 * A racing player takes the round's one hint. Like a move it names the round and the step count
 * the player saw, so a late or repeated request is refused as stale. The hint itself is found by
 * the player's own browser; the server only records that it was taken.
 */
export const hintSchema = z.object({ round: countSchema, step: countSchema });

export type HintMessage = z.infer<typeof hintSchema>;

/** The name of the live-watching event, the same in both directions. */
export const WATCH_SCROLL = 'watch:scroll';
/** Far more block elements than any article has; a reading position past it is not one. */
export const SCROLL_BLOCK_MAX = 20_000;

/**
 * Where a racing player is reading: the top-most visible block element of the article body and
 * how far through that block the top of the screen is, with the step count the article belongs
 * to. An anchor, not pixels, because every screen lays the article out differently.
 */
export const scrollSchema = z.object({
  step: z.number().int().min(0).max(MAX_STEPS_PER_ROUND),
  block: z.number().int().min(0).max(SCROLL_BLOCK_MAX),
  offset: z.number().min(0).max(1),
});

export type ScrollMessage = z.infer<typeof scrollSchema>;
/** A reading position as the server passes it on, stamped with the player it came from. */
export type ScrollEvent = ScrollMessage & { playerId: PlayerId };

/** Reading positions kept of one player in one round at most; further ones are dropped. */
export const JOURNEY_POSITIONS_MAX = 1_500;

const elapsedSchema = z.number().int().min(0);

/**
 * One player's round as it can be replayed once the round is over: every article they opened,
 * the start article first, and where they were reading, both timed from the start of the round.
 * `back` marks an article reached with Back, not by a link.
 */
export const journeySchema = z.object({
  steps: z
    .array(z.object({ title: titleSchema, atMs: elapsedSchema, back: z.literal(true).optional() }))
    .min(1)
    .max(MAX_STEPS_PER_ROUND + 1),
  positions: z.array(scrollSchema.extend({ atMs: elapsedSchema })).max(JOURNEY_POSITIONS_MAX),
});

export type Journey = z.infer<typeof journeySchema>;
export type JourneyStep = Journey['steps'][number];
export type JourneyPosition = Journey['positions'][number];

export const clientMessages = {
  'room:create': z.object({ name: nameSchema }),
  'room:join': z.object({ code: codeSchema, name: nameSchema }),
  'room:resume': z.object({
    code: codeSchema,
    playerId: idSchema,
    secret: z.string().min(1).max(128),
  }),
  'player:watch': z.object({ targetId: idSchema, watching: z.boolean() }),
  'team:set': z.object({ targetId: idSchema, team: z.enum(['a', 'b']) }),
  /** Without a target the host's own device; with one, the member whose device it is. */
  'host:presenter': z.object({ on: z.boolean(), targetId: idSchema.optional() }),
  'host:settings': z.object({ settings: settingsSchema }),
  'host:start': z.object({}),
  'host:next': z.object({}),
  'host:endRound': z.object({}),
  'host:finish': z.object({}),
  'host:again': z.object({}),
  /** Pauses the countdown of "Lanjut otomatis" at a round's result, or starts it afresh. */
  'host:advance': z.object({ paused: z.boolean() }),
  move: moveSchema,
  'hint:request': hintSchema,
  'relay:suggest': z.object({ title: titleSchema }),
  'replay:journey': z.object({ playerId: idSchema }),
  /** Whose reading positions this screen shows right now; null when it shows nobody's. */
  'watch:follow': z.object({ playerId: idSchema.nullable() }),
} as const;

export type ClientMessageName = keyof typeof clientMessages;

export type AckReason =
  | RejectReason
  | 'invalid-message'
  | 'room-not-found'
  | 'not-in-room'
  | 'already-in-room'
  | 'rate-limited'
  | 'stale-move'
  | 'server-busy'
  | 'server-error'
  /** The session's theme was deleted, or no longer has enough articles to draw from. */
  | 'theme-unavailable';
export type Ack = { ok: true } | { ok: false; reason: AckReason };
/** A join refused because the room is full also says how many players that room seats. */
export type JoinAck =
  | { ok: true; code: string; playerId: PlayerId; secret: string }
  | { ok: false; reason: AckReason; capacity?: Capacity };

/** The answer to `replay:journey`: the journey itself, never part of a view. */
export type JourneyAck = { ok: true; journey: Journey } | { ok: false; reason: AckReason };

export type ServerEvents = {
  /** What a new connection needs before any room: the API contact and the themes on offer. */
  hello: (payload: { apiContact: string; themes: ThemeInfo[] }) => void;
  view: (view: ClientView) => void;
  replaced: () => void;
  /** The room was closed by the server; its screens go home. */
  closed: () => void;
  /** Where a player the receiver may watch is reading; never stored, never part of a view. */
  [WATCH_SCROLL]: (event: ScrollEvent) => void;
};
