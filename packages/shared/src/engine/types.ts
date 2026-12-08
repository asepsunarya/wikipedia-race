export type PlayerId = string;
export type Rng = () => number; // [0, 1)
export type Mode = 'balapan' | 'tim-lawan-waktu' | 'estafet' | 'tim-lawan-tim';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'professional';
export type TeamId = 'a' | 'b';
export type Phase = 'lobby' | 'intro' | 'playing' | 'round-result' | 'final';
export type TurnSec = 10 | 15 | 20 | 30;
/** How many players a room seats; presenter screens are not counted. */
export type Capacity = 8 | 20 | 50 | 100;
/** How the two teams of Tim Lawan Tim play: each player alone, or each team as one relay. */
export type TeamPlay = 'serentak' | 'estafet';
export type ArticlePair = { start: string; target: string };
/** Whether Back may be used in a round: as the difficulty says, or the host's own choice. */
export type BackRule = 'ikut' | 'boleh' | 'tidak';
/** Whether the browser's find-in-page may be used in a round. */
export type FindRule = 'boleh' | 'tidak';
export type RoundConfig = {
  difficulty: Difficulty;
  timerSec: number | null;
  pair: ArticlePair | null;
  back: BackRule;
  find: FindRule;
  banned: string[]; // judul yang tidak boleh dibuka di ronde ini, paling banyak BANNED_MAX
};
export type ResolvedRoundConfig = {
  difficulty: Difficulty;
  timerSec: number;
  pair: ArticlePair | null;
  backAllowed: boolean;
  findAllowed: boolean;
  banned: string[];
};
export type SessionSettings = {
  mode: Mode;
  roundCount: number;
  perRound: boolean;
  rounds: RoundConfig[];
  turnSec: TurnSec;
  teamPlay: TeamPlay; // hanya Tim Lawan Tim; mode lain selalu 'serentak'
  theme: string | null; // id tema; null berarti Campuran, daftar pasangan umum
  hints: boolean; // hanya Balapan: pemain boleh meminta satu petunjuk per ronde
  capacity: Capacity; // kursi pemain di ruang; layar presenter tidak dihitung
  autoAdvance: boolean; // hasil ronde lanjut sendiri setelah AUTO_ADVANCE_MS
};
export type Player = {
  id: PlayerId;
  name: string;
  joinedAt: number;
  role: 'player' | 'presenter';
  watching: boolean;
  team: TeamId | null;
  disconnectedAt: number | null;
};
export type Traveler = { route: string[]; trail: string[]; arrivedAt: number | null };
export type RelayState = {
  traveler: Traveler;
  turnOrder: PlayerId[];
  turnIndex: number;
  turnEndsAt: number;
  suggestions: Record<PlayerId, string>;
};
export type RoundState = {
  index: number;
  difficulty: Difficulty;
  timerSec: number;
  pair: ArticlePair;
  backAllowed: boolean;
  findAllowed: boolean; // aturan main saja: pintasan cari dimatikan di layar pemain
  banned: string[]; // larangan yang berlaku: tanpa artikel awal dan tujuan ronde ini
  introEndsAt: number;
  startedAt: number | null;
  endsAt: number | null;
  participants: PlayerId[];
  dropped: PlayerId[];
  arrivals: PlayerId[];
  hinted: PlayerId[]; // hanya Balapan: yang sudah memakai petunjuk di ronde ini
  travelers: Record<PlayerId, Traveler>; // kosong di Estafet dan estafet antar-tim
  relay: RelayState | null; // hanya Estafet
  teamRelays: Record<TeamId, RelayState> | null; // hanya estafet antar-tim
};
export type RouteRecord = { route: string[]; steps: number; arrived: boolean };
/**
 * One player's Balapan score for a round, in parts that add up: `steps + time - penalty` is
 * `total`, the score before the last round doubles it. `tookMs` is how long the player took to
 * arrive, null when they did not.
 */
export type RoundScore = {
  steps: number;
  time: number;
  penalty: number;
  total: number;
  tookMs: number | null;
};
export type RoundOutcome = {
  index: number;
  mode: Mode;
  difficulty: Difficulty;
  pair: ArticlePair;
  backAllowed: boolean;
  banned: string[];
  endedBy: 'complete' | 'timeout' | 'host';
  timeLeftMs: number;
  participants: PlayerId[];
  arrivals: PlayerId[];
  routes: Record<PlayerId, RouteRecord>; // kosong di Estafet dan estafet antar-tim
  relayRoute: RouteRecord | null; // hanya Estafet
  teamRoutes: Record<TeamId, RouteRecord> | null; // hanya estafet antar-tim
  points: Record<PlayerId, number>; // hanya Balapan: skor ronde setelah pengali
  scores: Record<PlayerId, RoundScore>; // hanya Balapan: rincian skor sebelum pengali
  multiplier: 1 | 2; // 2 di ronde terakhir Balapan
  hinted: PlayerId[]; // hanya Balapan: yang memakai petunjuk
  success: boolean | null; // Tim Lawan Waktu, Estafet
  winner: TeamId | 'draw' | null; // Tim Lawan Tim
  teams: Record<PlayerId, TeamId> | null; // Tim Lawan Tim
};
/**
 * The countdown of "Lanjut otomatis" while a round's result shows. `at` is when the session
 * moves on by itself; null means the countdown is paused, by the host or because the automatic
 * start was refused, and `refused` then says why.
 */
export type AdvanceState = { at: number | null; refused: RejectReason | null };
export type SessionState = {
  code: string;
  phase: Phase;
  hostId: PlayerId;
  players: Player[];
  settings: SessionSettings;
  /** The name of the theme in the settings, as it was when the host chose it. */
  themeName: string | null;
  round: RoundState | null;
  history: RoundOutcome[];
  relayOrder: PlayerId[];
  usedPairs: string[];
  /** Only at a round's result with "Lanjut otomatis" on; null everywhere else. */
  advance: AdvanceState | null;
};
export type RejectReason =
  | 'not-host'
  | 'wrong-phase'
  | 'unknown-player'
  | 'room-full'
  | 'presenter-limit'
  | 'invalid-settings'
  | 'capacity-below-players'
  | 'capacity-mode-limit'
  | 'banned-endpoint'
  | 'no-players'
  | 'team-empty'
  | 'not-playing'
  | 'inactive'
  | 'already-arrived'
  | 'not-your-turn'
  | 'own-turn'
  | 'back-disabled'
  | 'nothing-to-go-back'
  | 'step-limit'
  | 'banned-article'
  | 'hint-disabled'
  | 'hint-used'
  /** Given by the server: the session's theme can no longer be drawn from. */
  | 'theme-unavailable';
export type EngineResult = { ok: true; state: SessionState } | { ok: false; reason: RejectReason };
export type Move = { via: 'link'; toTitle: string } | { via: 'back' };
export type MoveResult =
  { ok: true; state: SessionState; arrived: boolean } | { ok: false; reason: RejectReason };
