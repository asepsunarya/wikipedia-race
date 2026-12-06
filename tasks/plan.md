# Wiki Sprint Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun Wiki Sprint, game web multipemain balapan artikel Wikipedia bahasa Indonesia dengan empat mode, pengaturan ronde, dan mode presenter, siap dipasang di `games.booster.id/play/sprint-wiki/`.

**Architecture:** Browser tiap pemain mengambil artikel langsung dari API Wikipedia. Satu proses Node (Fastify + Socket.IO, ruang di memori) memegang ruang, giliran, waktu, dan skor. Semua aturan adalah fungsi murni di `packages/shared/src/engine`; server memanggil `tick` tiap 250 ms dan mengirim hasil `selectView` per pemain setiap kali keadaan berubah.

**Tech Stack:** TypeScript, Node.js 22, npm workspaces, React, Vite, Tailwind CSS, Zustand, DOMPurify, Fastify, Socket.IO, zod, Vitest, Playwright, ESLint, Prettier.

**Spec:** `SPEC.md` di akar repo. Baca sebelum mengerjakan tugas mana pun; rencana ini berargumen dari sana.

## Global Constraints

- Node.js 22, ESM (`"type": "module"`), ekspor bernama saja, tanpa ekspor default.
- Versi pustaka: rilis stabil terbaru saat dipasang, dikunci di `package-lock.json`.
- Dependensi yang boleh dipasang: daftar Tech Stack di atas, ditambah pendamping berikut (disetujui bersama rencana ini): `react-dom`, `socket.io-client`, `@fastify/static`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `qrcode-generator`, `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-mono`, `tsx`, `concurrently`, `jsdom`, `typescript-eslint`, `@playwright/test`, `@types/node`, `@types/react`, `@types/react-dom`. Di luar itu: tanya pemilik produk dulu.
- `packages/shared` murni: tanpa `Date.now`, tanpa `Math.random`, tanpa I/O. Waktu masuk sebagai `now: number` (ms epoch), keacakan sebagai `rng: () => number`.
- Server satu-satunya sumber kebenaran waktu, giliran, dan skor. Setiap pesan klien diperiksa zod di batas server. Apa yang boleh dilihat pemain hanya ditentukan `selectView`.
- Teks antarmuka hanya di `packages/client/src/text/id.ts`, bahasa Indonesia santai. Label kesulitan: Easy, Medium, Hard, Professional.
- Uji otomatis tidak pernah memanggil Wikipedia asli. Hanya `npm run pools:build` yang boleh, dijalankan manual.
- HTML Wikipedia dibersihkan sebelum tampil; nama pemain selalu tampil sebagai teks biasa.
- Atribusi di tampilan artikel dan layar hasil: "Wikipedia bahasa Indonesia, CC BY-SA 4.0".
- Nama, tampilan, dan teks orisinal; tidak meniru game balapan wiki lain.
- Tampilan mengikuti bagian "Arah visual": profesional dan tidak terlihat buatan AI (keputusan pemilik produk). Berlaku untuk setiap tugas yang menyentuh `packages/client`.
- Angka dari spek: pemain maksimal 8 (belum termasuk presenter); kode ruang 4 karakter dari `ABCDEFGHJKMNPQRSTUVWXYZ23456789`; nama 1–16 karakter; pembukaan ronde 5 detik; masa tenggang 20 detik; ruang dihapus setelah 30 menit tanpa kegiatan; ronde 1–10 (bawaan 3); timer 1:00–10:00 kelipatan 0:30; giliran Estafet 10/15/20/30 detik (bawaan 20).
- Timer bawaan (detik), bukan Estafet / Estafet: Easy 120/240, Medium 180/300, Hard 240/360, Professional 300/420.
- Ambang tautan masuk: Easy ≥ 2.000; Medium 300–1.999; Hard 50–299; Professional 50–299, kelompok topik berbeda, tanpa Kembali.
- Kontrak deployment: jalur dasar `/play/sprint-wiki/`, Socket.IO di `/play/sprint-wiki/socket.io`, variabel `PORT`, `BASE_PATH`, `API_CONTACT` (bawaan `https://booster.id`), `GET <BASE_PATH>health` → 200, log tanpa nama pemain.
- Berkas vendored `project-starter` (`.claude/{skills,commands,agents,references,hooks}`, `service/`, `tests/{replica,watermarks}/`) tidak disunting.
- Git: semua pekerjaan di cabang `feature/wiki-sprint`; conventional commits; satu commit per tugas; tidak ada push tanpa permintaan pemilik produk; baris penutup pesan commit mengikuti pengaturan sesi; tidak ada pengenal model di kode.
- Tiap tugas selesai hanya jika `npm test`, `npm run lint`, dan `npm run typecheck` lulus; tugas yang menyentuh `e2e/` juga `npm run test:e2e -- --trace off`.

## Review Focus

Lima keadaan yang tersirat di spek tetapi tidak disebut sebagai kriteria, diurutkan dari yang paling mungkin terjadi. Tiap butir punya uji di tugas pemilik kodenya.

1. **Ruang sudah tidak ada** (server dimulai ulang, ruang kedaluwarsa) ketika tautan undangan dibuka atau halaman dimuat ulang → pesan jelas, kredensial lama dibuang, formulir buat/masuk ruang tetap bisa dipakai. Uji: Task 5 dan 6 (`room-not-found`), Task 9 (e2e).
2. **Klik ganda dan pesan basi**: dua klik cepat pada tautan, atau langkah yang tiba setelah ronde berakhir → tepat satu langkah, atau ditolak tanpa mengubah keadaan. Uji: Task 3 (`not-playing`, `already-arrived`), Task 10 (navigator).
3. **Judul berkarakter khusus** (`AC/DC`, `C++`, `Apa Itu?`, `100%`, tanda kurung, huruf beraksen, titik dua yang bukan awalan seperti `Star Wars: Episode IV`) → bolak-balik href → judul → URL API tanpa berubah. Uji: Task 1, Task 8.
4. **Jam perangkat pemain salah** → sisa waktu yang tampil tetap benar karena dihitung dari waktu server. Uji: Task 10 (`remainingMs`).
5. **Nama yang aneh**: hanya spasi, emoji, berisi HTML, sama dengan pemain lain → dipangkas, dihitung per karakter (bukan byte), tampil sebagai teks, nama kembar diberi angka. Uji: Task 4 (zod), Task 5 (`uniqueName`), Task 9 (e2e).

## Keputusan pembangun

Spek menyerahkan hal-hal ini ke pembangun. Diputuskan di sini supaya semua tugas sepakat.

| # | Keputusan |
|---|---|
| K1 | Tiap pemain punya `route` (catatan lengkap, Kembali ikut dicatat) dan `trail` (tumpukan untuk Kembali). Langkah = `route.length - 1`. Remah roti saat bermain memakai `trail`; layar hasil memakai `route`. |
| K2 | Urutan sampai di Balapan memakai urutan pesan diterima server (`arrivals`), jadi tidak pernah seri. |
| K3 | Pemecah seri ketiga klasemen (langkah paling sedikit) menjumlah langkah di ronde yang diselesaikan saja. Klasemen berisi pemain yang pernah ikut minimal satu ronde. |
| K4 | Semua yang berbasis waktu (pembukaan 5 detik, timer ronde, giliran Estafet, masa tenggang, pindah host) dikerjakan `tick(state, now)`. Timer ronde dihitung dari `introEndsAt`, bukan dari saat `tick` terpanggil. |
| K5 | Di lobi, pemain yang terputus melewati masa tenggang dihapus dari ruang. Di luar lobi ia tetap tercatat (skornya ada). Layar presenter yang terputus melewati masa tenggang selalu dihapus. |
| K6 | Batas 8 menghitung semua entri ber-`role: 'player'`. |
| K7 | Nama kembar: yang masuk belakangan diberi akhiran ` 2`, ` 3`, dst. (nama dasar dipotong ke 14 karakter bila perlu). |
| K8 | `usedPairs` bertahan selama ruang hidup, termasuk setelah "Main lagi". Bila semua pasangan satu kesulitan sudah terpakai, daftar terpakai diabaikan. |
| K9 | Estafet: setelah posisi pindah (dan di awal ronde), waktu giliran ditambah 2 detik untuk memuat artikel. Giliran yang lewat karena waktu habis tidak mendapat tambahan. |
| K10 | Batas pesan: 20 pesan per detik per koneksi; lebihnya dibalas `rate-limited`. |
| K11 | Tag `<style>` dan atribut `style` dari Wikipedia dibuang seluruhnya; tampilan artikel memakai CSS sendiri. Gambar hanya dari host `*.wikimedia.org`. |
| K12 | Kredensial ruang (`playerId`, `secret`) di `sessionStorage` (per tab, selamat dari muat ulang); nama panggilan di `localStorage`. |
| K13 | Tautan undangan: `<jalur dasar>?room=K7QM`. Tanpa pustaka router. |
| K14 | Variabel lingkungan tambahan `POOLS_FILE` (bawaan `packages/server/data/pools.json`), dipakai uji untuk menunjuk daftar pasangan tiruan. |
| K15 | `pools.json` di `packages/server/data/`; `namespaces.json` di `packages/client/src/article/` (klien yang menggolongkan tautan). Struktur di `SPEC.md` sudah disesuaikan. |
| K16 | Tautan artikel dirender tanpa `href` (`role="link"`, `tabindex="0"`, `data-wiki-title`), supaya klik tengah tidak membuka Wikipedia asli. |
| K17 | Klien memuat artikel dulu, baru melapor langkah dengan judul baku dari Wikipedia. Gagal memuat berarti tidak ada langkah. |
| K18 | Rancangan visual diserahkan pemilik produk ke pembangun, dengan syarat profesional dan tidak terlihat buatan AI. Isinya di bagian "Arah visual". |

## Arah visual

Gagasannya papan penunjuk arah: game ini soal mencari jalan dari satu artikel ke artikel lain, jadi tampilannya meminjam bahasa rambu dan papan keberangkatan. Tegas, datar, mudah dibaca dari jauh.

**Warna** (properti CSS di `styles.css`, didaftarkan ke Tailwind lewat `@theme`):

| Token | Nilai | Dipakai untuk |
|---|---|---|
| `--color-paper` | `#FFFFFF` | latar halaman dan artikel |
| `--color-surface` | `#F3F4F6` | panel, baris tabel berselang |
| `--color-ink` | `#14171A` | teks, pita kepala, tombol utama |
| `--color-muted` | `#5B6470` | teks pendamping |
| `--color-line` | `#D5D9DF` | garis 1 px |
| `--color-signal` | `#FFD60A` | artikel tujuan, giliranmu, cincin fokus; selalu dengan teks `ink` |
| `--color-go` | `#1F7A45` | sampai, berhasil |
| `--color-stop` | `#B42318` | galat, 10 detik terakhir, tombol akhiri |
| `--color-link` | `#1A4FB5` | tautan artikel |
| `--color-team-a` | `#1E5BD8` | Tim A |
| `--color-team-b` | `#C2500A` | Tim B |

**Huruf:** IBM Plex Sans (400, 500, 600) untuk antarmuka; IBM Plex Mono 500 dengan angka tabular untuk timer, kode ruang, dan jumlah langkah; isi artikel memakai serif sistem (`Charter, 'Bitstream Charter', 'Sitka Text', Cambria, Georgia, serif`), 17 px dengan tinggi baris 1,6, lebar baris paling banyak 68 karakter. Kedua keluarga Plex dipasang lewat `@fontsource` (subset latin) dan disajikan dari server sendiri; tidak ada CDN huruf.

**Bentuk:** datar. Sudut 4 px (2 px untuk label kecil), garis 1 px, jarak kelipatan 4 px. Pita kepala berlatar `ink` dengan teks putih; artikel tujuan tampil sebagai label `signal` berteks `ink`, seperti papan tujuan. Papan pemain dan klasemen berupa tabel bergaris, bukan kartu. Tombol utama berlatar `ink`; tombol kedua bergaris `ink`; tombol akhiri bergaris `stop`. Cincin fokus: garis luar 2 px `signal` di atas garis 2 px `ink`. Tautan artikel berwarna `link` dan bergaris bawah tipis.

**Tanda kata:** "WIKI SPRINT" dalam Plex Sans 600 berjarak huruf 0,04em, didahului satu persegi `signal`. Tidak ada logo bergambar.

**Ikon:** paling banyak lima, digambar sendiri sebagai SVG bergaris 1,5 px di `components/icons.tsx` (panah kiri, centang, salin, QR, mata).

**Gerak:** hanya peralihan 120 ms (opasitas, geser 4 px) saat tahap berganti; angka timer berganti tanpa animasi; `prefers-reduced-motion` mematikan semuanya.

**Yang tidak dipakai:** gradasi, bayangan, efek kaca atau blur, cahaya berpendar, emoji, ilustrasi hiasan, sudut serba bulat, latar krem dengan aksen terakota, ungu-biru neon, kartu bertumpuk di dalam kartu.

**Teks:** kalimat pendek, bahasa Indonesia santai tetapi rapi. Tombol berupa kata kerja ("Mulai", "Salin tautan"). Pesan galat menyebut apa yang terjadi dan apa yang bisa dilakukan. Tanpa emoji, tanpa tanda seru, tanpa basa-basi ("Selamat datang di…", "Ayo mulai petualanganmu").

## Struktur berkas

```
package.json, tsconfig.base.json, eslint.config.js, .prettierrc.json, vitest.config.ts, playwright.config.ts
packages/shared/src/
  index.ts
  titles/titles.ts                 normalisasi judul, href → judul, URL artikel
  engine/types.ts                  semua tipe keadaan
  engine/defaults.ts               konstanta, timer bawaan, pengaturan bawaan, ambang kesulitan
  engine/session.ts                lobi: pemain, menonton, pengaturan, presenter
  engine/round.ts                  startRound, applyMove, tick, akhir ronde
  engine/teams.ts                  pembagian dan pindah tim
  engine/relay.ts                  giliran dan saran Estafet
  engine/scoring.ts                poin, klasemen, hasil sesi
  engine/view.ts                   selectView
  engine/testkit.ts                pembantu uji (tidak diekspor dari index)
  protocol/messages.ts             skema zod pesan dan tipe peristiwa
packages/server/
  data/pools.json                  hasil skrip, ikut di-commit
  src/config.ts, src/main.ts, src/app.ts
  src/rooms/codes.ts, src/rooms/room-store.ts
  src/pools/pools.ts
  src/transport/socket.ts
packages/client/
  index.html, vite.config.ts
  src/main.tsx, src/App.tsx, src/styles.css
  src/text/id.ts
  src/state/identity.ts, connection.ts, store.ts, clock.ts, invite.ts, settings-draft.ts
  src/article/api.ts, prepare.ts, links.ts, cache.ts, navigator.ts, ArticleView.tsx, namespaces.json
  src/screens/Home.tsx, Lobby.tsx, Intro.tsx, Playing.tsx, RoundResult.tsx, FinalResult.tsx
  src/screens/lobby/SettingsPanel.tsx, RoundTable.tsx, PairPicker.tsx, TeamColumns.tsx
  src/components/Board.tsx, QrCode.tsx, RelayPanel.tsx, icons.tsx
  src/presenter/PresenterScreen.tsx, PresenterLobby.tsx, PresenterBoard.tsx
scripts/fetch-namespaces.ts, scripts/build-pools.ts, scripts/lib/pool-builder.ts, scripts/lib/wiki-client.ts
data/seed-articles.json
e2e/fixtures/wiki.ts, e2e/fixtures/pools.e2e.json, e2e/helpers/*.ts, e2e/*.spec.ts
docs/adr/
```

## Kontrak bersama

Tipe inti di `packages/shared/src/engine/types.ts`. Task 2 menulis semuanya sekaligus; tugas lain memakainya apa adanya.

```ts
export type PlayerId = string;
export type Rng = () => number; // [0, 1)
export type Mode = 'balapan' | 'tim-lawan-waktu' | 'estafet' | 'tim-lawan-tim';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'professional';
export type TeamId = 'a' | 'b';
export type Phase = 'lobby' | 'intro' | 'playing' | 'round-result' | 'final';
export type TurnSec = 10 | 15 | 20 | 30;
export type ArticlePair = { start: string; target: string };
export type RoundConfig = { difficulty: Difficulty; timerSec: number | null; pair: ArticlePair | null };
export type ResolvedRoundConfig = { difficulty: Difficulty; timerSec: number; pair: ArticlePair | null };
export type SessionSettings = {
  mode: Mode; roundCount: number; perRound: boolean; rounds: RoundConfig[]; turnSec: TurnSec;
};
export type Player = {
  id: PlayerId; name: string; joinedAt: number; role: 'player' | 'presenter';
  watching: boolean; team: TeamId | null; disconnectedAt: number | null;
};
export type Traveler = { route: string[]; trail: string[]; arrivedAt: number | null };
export type RelayState = {
  traveler: Traveler; turnOrder: PlayerId[]; turnIndex: number; turnEndsAt: number;
  suggestions: Record<PlayerId, string>;
};
export type RoundState = {
  index: number; difficulty: Difficulty; timerSec: number; pair: ArticlePair; backAllowed: boolean;
  introEndsAt: number; startedAt: number | null; endsAt: number | null;
  participants: PlayerId[]; dropped: PlayerId[]; arrivals: PlayerId[];
  travelers: Record<PlayerId, Traveler>; // kosong di Estafet
  relay: RelayState | null;              // hanya Estafet
};
export type RouteRecord = { route: string[]; steps: number; arrived: boolean };
export type RoundOutcome = {
  index: number; mode: Mode; difficulty: Difficulty; pair: ArticlePair;
  endedBy: 'complete' | 'timeout' | 'host'; timeLeftMs: number;
  participants: PlayerId[]; arrivals: PlayerId[];
  routes: Record<PlayerId, RouteRecord>;  // kosong di Estafet
  relayRoute: RouteRecord | null;         // hanya Estafet
  points: Record<PlayerId, number>;       // hanya Balapan
  success: boolean | null;                // Tim Lawan Waktu, Estafet
  winner: TeamId | 'draw' | null;         // Tim Lawan Tim
  teams: Record<PlayerId, TeamId> | null; // Tim Lawan Tim
};
export type SessionState = {
  code: string; phase: Phase; hostId: PlayerId; players: Player[]; settings: SessionSettings;
  round: RoundState | null; history: RoundOutcome[]; relayOrder: PlayerId[]; usedPairs: string[];
};
export type RejectReason =
  | 'not-host' | 'wrong-phase' | 'unknown-player' | 'room-full' | 'invalid-settings'
  | 'no-players' | 'team-empty' | 'not-playing' | 'inactive' | 'already-arrived'
  | 'not-your-turn' | 'own-turn' | 'back-disabled' | 'nothing-to-go-back';
export type EngineResult = { ok: true; state: SessionState } | { ok: false; reason: RejectReason };
export type Move = { via: 'link'; toTitle: string } | { via: 'back' };
export type MoveResult =
  | { ok: true; state: SessionState; arrived: boolean }
  | { ok: false; reason: RejectReason };
```

Pembantu uji yang dipakai tanpa definisi di rencana ini (misalnya `makeStore`, `threeRounds`, `makeNav`) adalah pembantu lokal di berkas uji itu, dibangun dari testkit dan mesin sungguhan. Uji di paket lain mengimpor testkit lewat alias Vitest `@wiki-sprint/shared/testkit`.

Aturan umum mesin: fungsi tidak mengubah argumennya; yang gagal mengembalikan `{ ok: false }` tanpa keadaan baru; indeks ronde berjalan selalu `history.length`.

Graf artikel tiruan untuk semua uji alur (`e2e/fixtures/wiki.ts`, dibuat di Task 9):

```
Alfa → Beta, Gama      Beta → Delta, Alfa     Gama → Delta, Zeta
Delta → Epsilon, Beta  Epsilon → Alfa         Zeta → Epsilon
Pengalihan: "Beta lama" → Beta
```

---

## Tahap 1–2: fondasi, ruang, Balapan

### Task 1: Kerangka proyek dan normalisasi judul

**Files:**
- Create (salin): seluruh isi `project-starter` kecuali `.git`
- Modify: `CLAUDE.md`, `README.md`, `.env.example`, `.gitignore`
- Create: `package.json`, `tsconfig.base.json`, `eslint.config.js`, `.prettierrc.json`, `.prettierignore`, `vitest.config.ts`, `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/index.ts`, `packages/shared/src/titles/titles.ts`
- Test: `packages/shared/src/titles/titles.test.ts`

**Interfaces:**
- Produces:
  - `normalizeTitle(raw: string): string`
  - `sameTitle(a: string, b: string): boolean`
  - `titleFromHref(href: string): string | null`
  - `isArticleTitle(title: string, namespaces: readonly string[]): boolean`
  - `articleUrl(title: string): string`
  - Paket `@wiki-sprint/shared`; skrip akar `test`, `lint`, `format`, `typecheck`.

- [ ] **Step 1: Salin starter ke cabang kerja**

Cabang `feature/wiki-sprint` sudah ada dan sudah memuat `SPEC.md` serta `tasks/`. Pastikan berada di cabang itu dengan pohon kerja bersih, lalu:

```bash
git switch feature/wiki-sprint && git status --short
rsync -a --exclude .git ../project-starter/ ./
git add -A && git commit -m "chore: copy project-starter baseline"
```

`../project-starter` adalah klon `asepsunarya/project-starter` (commit `03ba836`). Periksa `git status` sebelum `git add -A`: isinya harus hanya berkas starter.

- [ ] **Step 2: Isi `CLAUDE.md` dan ganti `README.md`**

Di `CLAUDE.md` isi semua bagian `[kurung]` dari `SPEC.md`: nama proyek "Wiki Sprint"; Tech Stack; tabel Commands (sepuluh perintah di spek); Project Structure (pohon "Struktur berkas" di atas, bagian starter dipertahankan); Code Conventions (enam butir Code Style spek); Patterns (potongan `applyMove` dari spek). Bagian starter lain tidak diubah. `README.md` diganti: satu paragraf tentang game, cara menjalankan (`npm install`, `npm run dev`), tautan ke `SPEC.md`. Tambahkan ke `.env.example`: `PORT=3001`, `BASE_PATH=/`, `API_CONTACT=https://booster.id`. Tambahkan ke `.gitignore`: `data/.cache/`, `test-results/`, `playwright-report/`.

- [ ] **Step 3: Pasang alat dan siapkan workspace**

`npm install -D typescript vitest eslint typescript-eslint prettier @types/node`. `package.json` akar: `"private": true`, `"type": "module"`, `"workspaces": ["packages/*"]`, `"engines": { "node": ">=22" }`, skrip `test` = `vitest run`, `lint` = `eslint . && prettier --check .`, `format` = `prettier --write .`, `typecheck` = `tsc --noEmit` untuk tiap paket. ESLint dan Prettier mengabaikan `.claude/`, `service/`, `replica/`, `tests/`, `work/`, `config/`, `dist/`. Di luar build, `@wiki-sprint/shared` selalu di-resolve ke `packages/shared/src/index.ts` lewat alias (Vitest, tsconfig `paths`), jadi tidak perlu build lebih dulu.

- [ ] **Step 4: Tulis uji yang gagal**

```ts
const NS = ['Kategori', 'Berkas', 'Templat', 'Wikipedia', 'WP', 'Bantuan', 'Portal', 'Istimewa', 'Pembicaraan', 'Pembicaraan Pengguna'];

it.each([
  ['nasi_goreng', 'Nasi goreng'], ['  Albert   Einstein ', 'Albert Einstein'],
  ['Teorema_Pythagoras#Bukti', 'Teorema Pythagoras'], ['élan', 'Élan'], ['iPhone', 'IPhone'],
])('normalizeTitle(%s) → %s', (raw, out) => expect(normalizeTitle(raw)).toBe(out));

it('sameTitle ignores underscores and first-letter case', () => {
  expect(sameTitle('Nasi_goreng', 'nasi goreng')).toBe(true);
  expect(sameTitle('Jawa', 'Jawa (pulau)')).toBe(false);
});

it.each([
  ['/wiki/Nasi_goreng_(Indonesia)', 'Nasi goreng (Indonesia)'], ['/wiki/AC/DC', 'AC/DC'],
  ['/wiki/Apa_Itu%3F', 'Apa Itu?'], ['/wiki/C%2B%2B#Sejarah', 'C++'], ['/wiki/100%25', '100%'],
  ['/w/index.php?title=X&action=edit&redlink=1', null], ['https://example.com/wiki/X', null],
  ['/wiki/%E0%A4%A', null], ['#cite_note-1', null],
])('titleFromHref(%s) → %s', (href, out) => expect(titleFromHref(href)).toBe(out));

it.each([
  ['Kategori:Makanan', false], ['kategori:Makanan', false], ['Pembicaraan_Pengguna:X', false],
  ['WP:Pemastian', false], ['Berkas:A.svg', false], ['Star Wars: Episode IV', true], ['Nasi goreng', true],
])('isArticleTitle(%s) → %s', (t, out) => expect(isArticleTitle(t, NS)).toBe(out));

it('articleUrl encodes the title for id.wikipedia.org', () => {
  expect(articleUrl('Nasi goreng (Indonesia)')).toBe('https://id.wikipedia.org/wiki/Nasi_goreng_(Indonesia)');
  expect(articleUrl('Apa Itu?')).toBe('https://id.wikipedia.org/wiki/Apa_Itu%3F');
});
```

- [ ] **Step 5: Jalankan, pastikan gagal**

Run: `npm test -- packages/shared/src/titles/titles.test.ts` · Expected: FAIL, fungsi belum ada.

- [ ] **Step 6: Implementasikan lima fungsi di `titles.ts`**

`normalizeTitle`: buang fragmen `#…`, garis bawah menjadi spasi, rapikan spasi, huruf pertama kapital (`toLocaleUpperCase('id')`). `titleFromHref`: hanya menerima jalur yang diawali `/wiki/`; `decodeURIComponent` yang gagal mengembalikan `null`. `isArticleTitle`: bandingkan bagian sebelum titik dua pertama (dinormalkan, tanpa beda huruf besar-kecil) dengan daftar awalan.

- [ ] **Step 7: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck` · Expected: semua lulus.

- [ ] **Step 8: Commit**

```bash
git add -A && git commit -m "feat: scaffold workspace and add title normalisation"
```

### Task 2: Mesin aturan — sesi, pemain, pengaturan

**Files:**
- Create: `packages/shared/src/engine/types.ts`, `defaults.ts`, `session.ts`, `testkit.ts`
- Modify: `packages/shared/src/index.ts`
- Test: `packages/shared/src/engine/defaults.test.ts`, `session.test.ts`

**Interfaces:**
- Consumes: `normalizeTitle` (Task 1).
- Produces (selain semua tipe di "Kontrak bersama"):
  - Konstanta: `MAX_PLAYERS = 8`, `INTRO_MS = 5_000`, `GRACE_MS = 20_000`, `RELAY_LOAD_BUFFER_MS = 2_000`, `ROOM_IDLE_MS = 1_800_000`, `TIMER_MIN_SEC = 60`, `TIMER_MAX_SEC = 600`, `TIMER_STEP_SEC = 30`, `TURN_SEC_OPTIONS = [10, 15, 20, 30]`, `ROUND_COUNT_MAX = 10`
  - `defaultTimerSec(mode: Mode, difficulty: Difficulty): number`
  - `defaultSettings(): SessionSettings`
  - `effectiveRoundConfig(settings: SessionSettings, roundIndex: number): ResolvedRoundConfig`
  - `pairKey(pair: ArticlePair): string` → `` `${normalizeTitle(start)}→${normalizeTitle(target)}` ``
  - `createSession(code: string, host: { id: PlayerId; name: string }, now: number): SessionState`
  - `addPlayer(state, player: { id: PlayerId; name: string }, now: number, rng: Rng): EngineResult`
  - `setConnected(state, playerId: PlayerId, connected: boolean, now: number): SessionState`
  - `setWatching(state, actorId: PlayerId, targetId: PlayerId, watching: boolean): EngineResult`
  - `updateSettings(state, actorId: PlayerId, settings: SessionSettings, rng: Rng): EngineResult`
  - Testkit: `T0 = 1_000_000`; `seqRng(values?: number[]): Rng`; `lobby(names: string[], settings?: Partial<SessionSettings>): SessionState` (id = nama huruf kecil, host = nama pertama, `joinedAt` naik 1 ms per pemain); `ok<R extends { ok: boolean }>(r: R): Extract<R, { ok: true }>` (melempar bila gagal).

- [ ] **Step 1: Tulis uji yang gagal**

```ts
it.each([
  ['balapan', 'easy', 120], ['tim-lawan-waktu', 'medium', 180], ['tim-lawan-tim', 'hard', 240],
  ['balapan', 'professional', 300], ['estafet', 'easy', 240], ['estafet', 'medium', 300],
  ['estafet', 'hard', 360], ['estafet', 'professional', 420],
] as const)('defaultTimerSec(%s, %s) = %d', (m, d, sec) => expect(defaultTimerSec(m, d)).toBe(sec));

it('defaultSettings matches the spec table', () => {
  const round = { difficulty: 'medium', timerSec: null, pair: null };
  expect(defaultSettings()).toEqual({ mode: 'balapan', roundCount: 3, perRound: false, rounds: [round, round, round], turnSec: 20 });
});

it('effectiveRoundConfig: one config for all rounds unless perRound', () => {
  const pair = { start: 'Alfa', target: 'Zeta' };
  const s = { ...defaultSettings(), rounds: [{ difficulty: 'easy', timerSec: 90, pair }, { difficulty: 'hard', timerSec: null, pair: null }, { difficulty: 'hard', timerSec: null, pair: null }] } as SessionSettings;
  expect(effectiveRoundConfig(s, 1)).toEqual({ difficulty: 'easy', timerSec: 90, pair: null });
  expect(effectiveRoundConfig({ ...s, perRound: true }, 0)).toEqual({ difficulty: 'easy', timerSec: 90, pair });
  expect(effectiveRoundConfig({ ...s, perRound: true }, 1)).toEqual({ difficulty: 'hard', timerSec: 240, pair: null });
  expect(effectiveRoundConfig({ ...s, perRound: true, mode: 'estafet' }, 1).timerSec).toBe(360);
});

it('createSession starts in the lobby with the host as the only player', () => {
  const s = createSession('K7QM', { id: 'rani', name: 'Rani' }, T0);
  expect(s).toMatchObject({ code: 'K7QM', phase: 'lobby', hostId: 'rani', round: null, history: [] });
  expect(s.players).toEqual([{ id: 'rani', name: 'Rani', joinedAt: T0, role: 'player', watching: false, team: null, disconnectedAt: null }]);
});

it('addPlayer accepts 8 players and rejects the ninth', () => {
  const s = lobby(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  expect(s.players).toHaveLength(8);
  expect(addPlayer(s, { id: 'i', name: 'I' }, T0, seqRng())).toEqual({ ok: false, reason: 'room-full' });
});

it('setWatching: self or host only, lobby only', () => {
  const s = lobby(['A', 'B', 'C']);
  expect(ok(setWatching(s, 'b', 'b', true)).state.players[1].watching).toBe(true);
  expect(ok(setWatching(s, 'a', 'c', true)).state.players[2].watching).toBe(true);
  expect(setWatching(s, 'b', 'c', true)).toEqual({ ok: false, reason: 'not-host' });
  expect(setWatching({ ...s, phase: 'playing' }, 'b', 'b', true)).toEqual({ ok: false, reason: 'wrong-phase' });
});

it('updateSettings: host only, not while a round is running', () => {
  const s = lobby(['A', 'B']);
  const next = { ...defaultSettings(), roundCount: 1, rounds: [{ difficulty: 'easy', timerSec: 60, pair: null }] } as SessionSettings;
  expect(ok(updateSettings(s, 'a', next, seqRng())).state.settings).toEqual(next);
  expect(updateSettings(s, 'b', next, seqRng())).toEqual({ ok: false, reason: 'not-host' });
  expect(updateSettings({ ...s, phase: 'playing' }, 'a', next, seqRng())).toEqual({ ok: false, reason: 'wrong-phase' });
});

it('setConnected records when a player dropped and clears it on return', () => {
  const s = setConnected(lobby(['A', 'B']), 'b', false, T0 + 5);
  expect(s.players[1].disconnectedAt).toBe(T0 + 5);
  expect(setConnected(s, 'b', true, T0 + 9).players[1].disconnectedAt).toBeNull();
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `npm test -- packages/shared/src/engine` · Expected: FAIL, modul belum ada.

- [ ] **Step 3: Tulis `types.ts`, `defaults.ts`, `session.ts`, `testkit.ts`**

`setWatching` berlaku di fase `lobby`, `round-result`, `final`. `updateSettings` berlaku di `lobby` dan `round-result`; di `round-result` mode tidak boleh berubah (`wrong-phase`) dan `roundCount` tidak boleh kurang dari `history.length` (`invalid-settings`). Parameter `rng` belum dipakai sampai Task 15. Bentuk pengaturan dianggap sudah sah (diperiksa zod di Task 4).

- [ ] **Step 4: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck` · Expected: lulus.

- [ ] **Step 5: Commit**

```bash
git add packages/shared && git commit -m "feat(engine): add session state, players and settings"
```

### Task 3: Mesin aturan — ronde Balapan, timer, skor

**Files:**
- Create: `packages/shared/src/engine/round.ts`, `scoring.ts`
- Modify: `packages/shared/src/engine/testkit.ts`, `packages/shared/src/index.ts`
- Test: `packages/shared/src/engine/round.test.ts`, `scoring.test.ts`

**Interfaces:**
- Consumes: semua dari Task 2.
- Produces:
  - `startBlockedReason(state: SessionState): RejectReason | null`
  - `startRound(state, actorId: PlayerId, pair: ArticlePair, now: number, rng: Rng): EngineResult`
  - `applyMove(state, playerId: PlayerId, move: Move, now: number): MoveResult`
  - `endRoundNow(state, actorId: PlayerId, now: number): EngineResult`
  - `finishSession(state, actorId: PlayerId): EngineResult`
  - `playAgain(state, actorId: PlayerId): EngineResult`
  - `tick(state, now: number): SessionState`
  - `balapanPoints(participants: PlayerId[], arrivals: PlayerId[], isLastRound: boolean): Record<PlayerId, number>`
  - `type StandingRow = { playerId: PlayerId; points: number; roundsCompleted: number; totalSteps: number; rank: number }`
  - `type SessionResult = { mode: 'balapan'; standings: StandingRow[] } | { mode: 'tim-lawan-waktu'; successes: number; rounds: number; timeLeftMs: number } | { mode: 'estafet'; successes: number; rounds: number; totalSteps: number } | { mode: 'tim-lawan-tim'; wins: Record<TeamId, number>; draws: number; winner: TeamId | 'draw' }`
  - `sessionResult(state: SessionState): SessionResult` (cabang Balapan; cabang lain di Task 14, 15, 17)
  - Testkit: `PAIR = { start: 'Alfa', target: 'Epsilon' }`; `playing(names: string[], opts?: { settings?: Partial<SessionSettings>; pair?: ArticlePair }): SessionState` (lobi → `startRound` di `T0` → `tick` di `T0 + INTRO_MS`); `NOW = T0 + INTRO_MS + 1_000`; `link(state, id, title, now?): SessionState`.

- [ ] **Step 1: Tulis uji yang gagal**

```ts
it('intro lasts 5 s, then the round timer runs from the end of the intro', () => {
  let s = ok(startRound(lobby(['A', 'B']), 'a', PAIR, T0, seqRng())).state;
  expect(s).toMatchObject({ phase: 'intro', round: { index: 0, introEndsAt: T0 + 5_000, timerSec: 180, backAllowed: true } });
  expect(tick(s, T0 + 4_999).phase).toBe('intro');
  s = tick(s, T0 + 5_300);
  expect(s).toMatchObject({ phase: 'playing', round: { startedAt: T0 + 5_000, endsAt: T0 + 185_000 } });
  expect(tick(s, T0 + 184_999).phase).toBe('playing');
  expect(tick(s, T0 + 185_000)).toMatchObject({ phase: 'round-result', history: [{ endedBy: 'timeout', timeLeftMs: 0 }] });
});

it('tick returns the same reference when nothing changed', () => {
  const s = playing(['A', 'B']);
  expect(tick(s, NOW)).toBe(s);
});

it('Balapan: 4 players, A B C arrive, D does not → 4 3 2 0', () => {
  let s = playing(['A', 'B', 'C', 'D']);
  for (const id of ['a', 'b', 'c']) s = link(s, id, 'Epsilon');
  s = tick(s, s.round!.endsAt!);
  expect(s.history[0].points).toEqual({ a: 4, b: 3, c: 2, d: 0 });
});

it('Balapan: the last round counts double → 8 6 4 0', () => {
  let s = playing(['A', 'B', 'C', 'D'], { settings: { roundCount: 1, rounds: [defaultSettings().rounds[0]] } });
  for (const id of ['a', 'b', 'c']) s = link(s, id, 'Epsilon');
  s = tick(s, s.round!.endsAt!);
  expect(s.history[0].points).toEqual({ a: 8, b: 6, c: 4, d: 0 });
});

it('ends the round at once when every active player has arrived', () => {
  let s = link(playing(['A', 'B']), 'a', 'Epsilon');
  expect(s.phase).toBe('playing');
  s = link(s, 'b', 'epsilon_');
  expect(s).toMatchObject({ phase: 'round-result', history: [{ endedBy: 'complete', arrivals: ['a', 'b'] }] });
  expect(s.history[0].timeLeftMs).toBe(179_000); // endsAt (T0 + 185 dtk) − NOW (T0 + 6 dtk)
});

it('Back counts as a step and reopens the previous article', () => {
  let s = link(link(playing(['A', 'B']), 'a', 'Beta'), 'a', 'Delta');
  s = ok(applyMove(s, 'a', { via: 'back' }, NOW)).state;
  expect(s.round!.travelers.a).toMatchObject({ route: ['Alfa', 'Beta', 'Delta', 'Beta'], trail: ['Alfa', 'Beta'] });
});

it('rejects illegal moves', () => {
  const s = playing(['A', 'B']);
  expect(applyMove(s, 'a', { via: 'back' }, NOW)).toEqual({ ok: false, reason: 'nothing-to-go-back' });
  expect(applyMove(s, 'zzz', { via: 'link', toTitle: 'Beta' }, NOW)).toEqual({ ok: false, reason: 'inactive' });
  expect(applyMove(lobby(['A']), 'a', { via: 'link', toTitle: 'Beta' }, NOW)).toEqual({ ok: false, reason: 'not-playing' });
  const arrived = link(s, 'a', 'Epsilon');
  expect(applyMove(arrived, 'a', { via: 'link', toTitle: 'Alfa' }, NOW)).toEqual({ ok: false, reason: 'already-arrived' });
  const pro = playing(['A', 'B'], { settings: { rounds: [{ difficulty: 'professional', timerSec: null, pair: null }], roundCount: 1 } });
  expect(applyMove(link(pro, 'a', 'Beta'), 'a', { via: 'back' }, NOW)).toEqual({ ok: false, reason: 'back-disabled' });
});

it('a move that arrives after the round ended changes nothing', () => {
  const ended = tick(playing(['A', 'B']), T0 + 185_000);
  expect(applyMove(ended, 'a', { via: 'link', toTitle: 'Epsilon' }, T0 + 185_001)).toEqual({ ok: false, reason: 'not-playing' });
});

it('a player gone for 20 s stops blocking the round; an arrived player stays arrived', () => {
  let s = link(playing(['A', 'B', 'C']), 'a', 'Epsilon');
  s = setConnected(setConnected(s, 'a', false, NOW), 'c', false, NOW);
  expect(tick(s, NOW + 19_999).round!.dropped).toEqual([]);
  s = tick(s, NOW + 20_000);
  expect(s.round!.dropped).toEqual(['c']);
  s = link(s, 'b', 'Epsilon', NOW + 20_001);
  expect(s.history[0]).toMatchObject({ endedBy: 'complete', arrivals: ['a', 'b'], points: { a: 3, b: 2, c: 0 } });
});

it('ends as a timeout when everyone left and nobody arrived', () => {
  let s = playing(['A', 'B']);
  s = setConnected(setConnected(s, 'a', false, NOW), 'b', false, NOW);
  expect(tick(s, NOW + 20_000)).toMatchObject({ phase: 'round-result', history: [{ endedBy: 'timeout', arrivals: [] }] });
});

it('host can end the round; others cannot', () => {
  const s = playing(['A', 'B']);
  expect(endRoundNow(s, 'b', NOW)).toEqual({ ok: false, reason: 'not-host' });
  expect(ok(endRoundNow(s, 'a', NOW)).state.history[0]).toMatchObject({ endedBy: 'host', timeLeftMs: 0 });
});

it('late joiner watches the running round and plays the next one', () => {
  let s = ok(addPlayer(playing(['A', 'B']), { id: 'c', name: 'C' }, NOW, seqRng())).state;
  expect(s.round!.participants).toEqual(['a', 'b']);
  s = ok(endRoundNow(s, 'a', NOW)).state;
  s = ok(startRound(s, 'a', { start: 'Beta', target: 'Zeta' }, NOW, seqRng())).state;
  expect(s.round).toMatchObject({ index: 1, participants: ['a', 'b', 'c'] });
  expect(s.usedPairs).toEqual(['Alfa→Epsilon', 'Beta→Zeta']);
});

it('startRound: host only, needs at least one active player', () => {
  const s = lobby(['A', 'B']);
  expect(startRound(s, 'b', PAIR, T0, seqRng())).toEqual({ ok: false, reason: 'not-host' });
  const allWatching = ok(setWatching(ok(setWatching(s, 'a', 'a', true)).state, 'a', 'b', true)).state;
  expect(startBlockedReason(allWatching)).toBe('no-players');
  expect(startRound(allWatching, 'a', PAIR, T0, seqRng())).toEqual({ ok: false, reason: 'no-players' });
});

it('host leaving for 20 s hands the room to the longest-present connected player', () => {
  let s = setConnected(playing(['A', 'B', 'C']), 'a', false, NOW);
  expect(tick(s, NOW + 19_999).hostId).toBe('a');
  expect(tick(s, NOW + 20_000).hostId).toBe('b');
});

it('in the lobby a player gone for 20 s is removed', () => {
  const s = setConnected(lobby(['A', 'B']), 'b', false, T0);
  expect(tick(s, T0 + 20_000).players.map((p) => p.id)).toEqual(['a']);
});

it('standings: points, then rounds completed, then fewest steps; ties share a rank', () => {
  // dua ronde; a dan b sama poin dan sama jumlah ronde selesai, a lebih sedikit langkah; c dan d sama persis
  expect(standings(fixtureTwoRounds()).map((r) => [r.playerId, r.rank])).toEqual([['a', 1], ['b', 2], ['c', 3], ['d', 3]]);
});

it('finishSession and playAgain', () => {
  let s = ok(endRoundNow(link(playing(['A', 'B']), 'a', 'Epsilon'), 'a', NOW)).state;
  s = ok(finishSession(s, 'a')).state;
  expect(s.phase).toBe('final');
  expect(sessionResult(s)).toMatchObject({ mode: 'balapan', standings: [{ playerId: 'a', points: 2, rank: 1 }, { playerId: 'b', points: 0, rank: 2 }] });
  s = ok(playAgain(s, 'a')).state;
  expect(s).toMatchObject({ phase: 'lobby', history: [], round: null, usedPairs: ['Alfa→Epsilon'] });
  expect(s.settings).toEqual(defaultSettings());
});
```

`fixtureTwoRounds()` adalah pembantu lokal di `scoring.test.ts` yang memainkan dua ronde dengan mesin sungguhan.

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `npm test -- packages/shared/src/engine` · Expected: FAIL.

- [ ] **Step 3: Implementasikan `round.ts` dan `scoring.ts`**

`startRound` sah di `lobby` dan `round-result`; peserta = pemain `role: 'player'`, tidak menonton, `disconnectedAt === null`; `backAllowed = difficulty !== 'professional'`; menambah `pairKey(pair)` ke `usedPairs`. `applyMove` (link): menambah `normalizeTitle(toTitle)` ke `route` dan `trail`; sampai bila `sameTitle` dengan tujuan. Urutan kerja `tick`:

1. Fase `lobby`: hapus pemain yang `now - disconnectedAt >= GRACE_MS`.
2. Host yang `now - disconnectedAt >= GRACE_MS`: `hostId` pindah ke pemain `role: 'player'` yang tersambung dengan `joinedAt` terkecil; bila tidak ada, tetap.
3. Fase `intro` dan `now >= introEndsAt`: fase `playing`, `startedAt = introEndsAt`, `endsAt = introEndsAt + timerSec * 1000`.
4. Fase `playing`: peserta yang belum sampai dan terputus `>= GRACE_MS` masuk `dropped`; lalu periksa syarat akhir ronde; lalu bila `now >= endsAt` akhiri sebagai `timeout`.
5. Bila tidak ada yang berubah, kembalikan referensi yang sama.

Syarat akhir Balapan: tidak ada peserta aktif (bukan `dropped`) yang belum sampai. Bila `arrivals` kosong → `timeout`; selain itu → `complete`. Satu fungsi internal `finishRound(state, endedBy, now)` membuat `RoundOutcome` untuk semua jalur; `timeLeftMs` = `endsAt - now` untuk `complete`, 0 untuk lainnya. `playAgain` mempertahankan pemain, pengaturan, dan `usedPairs`; mengosongkan `history`, `round`, `relayOrder`.

- [ ] **Step 4: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck` · Expected: lulus.

- [ ] **Step 5: Commit**

```bash
git add packages/shared && git commit -m "feat(engine): add Balapan rounds, timers and scoring"
```

### Task 4: `selectView` dan protokol pesan

**Files:**
- Create: `packages/shared/src/engine/view.ts`, `packages/shared/src/protocol/messages.ts`
- Modify: `packages/shared/src/index.ts`
- Test: `packages/shared/src/engine/view.test.ts`, `packages/shared/src/protocol/messages.test.ts`

**Interfaces:**
- Consumes: Task 2–3. Pasang `zod` di `packages/shared`.
- Produces:

```ts
export type PlayerView = { id: PlayerId; name: string; role: 'player' | 'presenter'; isHost: boolean; connected: boolean; watching: boolean; team: TeamId | null };
export type RoundConfigView = { difficulty: Difficulty; timerSec: number | null; effectiveTimerSec: number; pairKind: 'random' | 'custom'; pair: ArticlePair | null };
export type SettingsView = { mode: Mode; roundCount: number; perRound: boolean; rounds: RoundConfigView[]; turnSec: TurnSec };
export type BoardRow = { playerId: PlayerId; steps: number; arrived: boolean; dropped: boolean; current: string | null; route: string[] | null };
export type RelayView = { current: string; route: string[]; trail: string[]; steps: number; turnOrder: PlayerId[]; turnPlayerId: PlayerId | null; turnEndsAt: number; suggestions: { playerId: PlayerId; title: string }[] };
export type RoundView = { index: number; difficulty: Difficulty; timerSec: number; pair: ArticlePair; backAllowed: boolean; introEndsAt: number; endsAt: number | null; me: { route: string[]; trail: string[]; arrived: boolean } | null; board: BoardRow[]; relay: RelayView | null };
export type ClientView = {
  serverNow: number; code: string; phase: Phase;
  you: { id: PlayerId; isHost: boolean; role: 'player' | 'presenter'; participating: boolean };
  players: PlayerView[]; settings: SettingsView; startBlocked: RejectReason | null;
  round: RoundView | null; outcomes: RoundOutcome[]; session: SessionResult;
};
export function selectView(state: SessionState, viewerId: PlayerId, now: number): ClientView;

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const nameSchema, codeSchema, titleSchema, settingsSchema, moveSchema; // zod
export const clientMessages = {
  'room:create': z.object({ name: nameSchema }),
  'room:join': z.object({ code: codeSchema, name: nameSchema }),
  'room:resume': z.object({ code: codeSchema, playerId: z.string().min(1).max(64), secret: z.string().min(1).max(128) }),
  'player:watch': z.object({ targetId: z.string().min(1).max(64), watching: z.boolean() }),
  'host:settings': z.object({ settings: settingsSchema }),
  'host:start': z.object({}), 'host:next': z.object({}), 'host:endRound': z.object({}),
  'host:finish': z.object({}), 'host:again': z.object({}),
  move: moveSchema,
} as const;
export type ClientMessageName = keyof typeof clientMessages;
export type AckReason = RejectReason | 'invalid-message' | 'room-not-found' | 'not-in-room' | 'rate-limited';
export type Ack = { ok: true } | { ok: false; reason: AckReason };
export type JoinAck = { ok: true; code: string; playerId: PlayerId; secret: string } | { ok: false; reason: AckReason };
export type ServerEvents = { hello: (p: { apiContact: string }) => void; view: (v: ClientView) => void; replaced: () => void };
```

- [ ] **Step 1: Tulis uji yang gagal**

```ts
// view.test.ts
it('Balapan never sends another player\'s article or route before the round ends', () => {
  const s = link(link(playing(['A', 'B', 'C']), 'b', 'Beta'), 'b', 'Delta');
  const v = selectView(s, 'a', NOW);
  expect(v.round!.board.find((r) => r.playerId === 'b')).toEqual({ playerId: 'b', steps: 2, arrived: false, dropped: false, current: null, route: null });
  expect(JSON.stringify(v)).not.toContain('Delta');
  expect(selectView(s, 'b', NOW).round!.me).toEqual({ route: ['Alfa', 'Beta', 'Delta'], trail: ['Alfa', 'Beta', 'Delta'], arrived: false });
});

it('an arrived opponent shows as arrived, still without a route', () => {
  const v = selectView(link(playing(['A', 'B', 'C']), 'b', 'Epsilon'), 'a', NOW);
  expect(v.round!.board.find((r) => r.playerId === 'b')).toMatchObject({ arrived: true, steps: 1, current: null, route: null });
});

it('a late joiner sees what an opponent sees', () => {
  const s = ok(addPlayer(link(playing(['A', 'B']), 'b', 'Beta'), { id: 'c', name: 'C' }, NOW, seqRng())).state;
  const v = selectView(s, 'c', NOW);
  expect(v.you.participating).toBe(false);
  expect(v.round!.me).toBeNull();
  expect(JSON.stringify(v)).not.toContain('Beta');
});

it('a custom pair stays hidden from non-hosts until the intro', () => {
  const pair = { start: 'Rendang', target: 'Albert Einstein' };
  const settings = { ...defaultSettings(), perRound: true, rounds: [{ difficulty: 'hard', timerSec: null, pair }, ...defaultSettings().rounds.slice(1)] } as SessionSettings;
  const s = ok(updateSettings(lobby(['A', 'B']), 'a', settings, seqRng())).state;
  expect(selectView(s, 'a', T0).settings.rounds[0]).toMatchObject({ pairKind: 'custom', pair, effectiveTimerSec: 240, timerSec: null });
  expect(selectView(s, 'b', T0).settings.rounds[0]).toMatchObject({ pairKind: 'custom', pair: null });
  expect(JSON.stringify(selectView(s, 'b', T0))).not.toContain('Rendang');
  const intro = ok(startRound(s, 'a', pair, T0, seqRng())).state;
  expect(selectView(intro, 'b', T0).round!.pair).toEqual(pair);
});

it('after the round every route is public', () => {
  const s = ok(endRoundNow(link(playing(['A', 'B']), 'b', 'Beta'), 'a', NOW)).state;
  const v = selectView(s, 'a', NOW);
  expect(v.round).toBeNull();
  expect(v.outcomes[0].routes.b).toEqual({ route: ['Alfa', 'Beta'], steps: 1, arrived: false });
});

it('carries server time, host flag and the reason the host cannot start', () => {
  const v = selectView(lobby(['A', 'B']), 'a', T0 + 7);
  expect(v).toMatchObject({ serverNow: T0 + 7, you: { id: 'a', isHost: true, role: 'player' }, startBlocked: null });
  expect(v.players[1]).toEqual({ id: 'b', name: 'B', role: 'player', isHost: false, connected: true, watching: false, team: null });
});

// messages.test.ts
it('nameSchema trims, counts characters and rejects empties', () => {
  expect(nameSchema.parse('  Rani  ')).toBe('Rani');
  expect(nameSchema.parse('<b>Rani</b>')).toBe('<b>Rani</b>');
  expect(nameSchema.safeParse('😀'.repeat(16)).success).toBe(true);
  for (const bad of ['', '   ', 'x'.repeat(17), 'a\u0000b']) expect(nameSchema.safeParse(bad).success).toBe(false);
});
it('codeSchema upper-cases and checks the alphabet', () => {
  expect(codeSchema.parse(' k7qm ')).toBe('K7QM');
  for (const bad of ['K7Q', 'K7QMM', 'K7QO', 'K7Q1']) expect(codeSchema.safeParse(bad).success).toBe(false);
});
it('settingsSchema enforces the settings table', () => {
  const base = defaultSettings();
  const withRound = (r: Partial<RoundConfig>) => ({ ...base, rounds: [{ ...base.rounds[0], ...r }, base.rounds[1], base.rounds[2]] });
  expect(settingsSchema.safeParse(base).success).toBe(true);
  for (const t of [60, 90, 600]) expect(settingsSchema.safeParse(withRound({ timerSec: t })).success).toBe(true);
  for (const t of [30, 75, 630]) expect(settingsSchema.safeParse(withRound({ timerSec: t })).success).toBe(false);
  expect(settingsSchema.safeParse({ ...base, roundCount: 11 }).success).toBe(false);
  expect(settingsSchema.safeParse({ ...base, roundCount: 2 }).success).toBe(false); // rounds.length ≠ roundCount
  expect(settingsSchema.safeParse({ ...base, turnSec: 25 }).success).toBe(false);
  expect(settingsSchema.safeParse(withRound({ pair: { start: 'Nasi_goreng', target: 'nasi goreng' } })).success).toBe(false);
  expect(settingsSchema.safeParse(withRound({ pair: { start: 'Rendang', target: 'Albert Einstein' } })).success).toBe(true);
});
it('moveSchema accepts a link with a title or a bare back', () => {
  expect(moveSchema.safeParse({ via: 'back' }).success).toBe(true);
  expect(moveSchema.safeParse({ via: 'link', toTitle: 'Beta' }).success).toBe(true);
  for (const bad of [{ via: 'link', toTitle: '' }, { via: 'link', toTitle: 'x'.repeat(256) }, { via: 'jump' }]) expect(moveSchema.safeParse(bad).success).toBe(false);
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `npm test -- packages/shared` · Expected: FAIL.

- [ ] **Step 3: Implementasikan `view.ts` dan `messages.ts`**

`selectView` di tugas ini memakai aturan Balapan untuk semua mode: baris pemain lain selalu `current: null, route: null`; baris sendiri berisi lengkap; `board` berisi satu baris per peserta ronde. `settings.rounds[i].pair` hanya terisi untuk host. `outcomes` = `history`. Panjang nama dihitung dengan `[...name].length`; karakter kendali ditolak. `titleSchema`: 1–255 karakter setelah dipangkas.

- [ ] **Step 4: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck` · Expected: lulus.

- [ ] **Step 5: Commit**

```bash
git add packages/shared package-lock.json && git commit -m "feat(shared): add per-player views and message schemas"
```

### Task 5: Server — konfigurasi, ruang, daftar pasangan

**Files:**
- Create: `packages/server/package.json`, `packages/server/tsconfig.json`, `packages/server/src/config.ts`, `src/rooms/codes.ts`, `src/rooms/room-store.ts`, `src/pools/pools.ts`, `e2e/fixtures/pools.e2e.json`
- Test: `packages/server/src/config.test.ts`, `src/rooms/room-store.test.ts`, `src/pools/pools.test.ts`

**Interfaces:**
- Consumes: mesin (Task 2–3), `ROOM_CODE_ALPHABET` (Task 4).
- Produces:
  - `type ServerConfig = { port: number; basePath: string; apiContact: string; poolsFile: string; clientDir: string | null }`
  - `loadConfig(env: NodeJS.ProcessEnv): ServerConfig`
  - `generateCode(rng: Rng, taken: (code: string) => boolean): string`
  - `uniqueName(name: string, taken: readonly string[]): string`
  - `type PoolPair = { start: string; target: string; startGroup: string; targetGroup: string; inbound: number }`
  - `type Pools = { generatedAt: string; pairs: Record<Difficulty, PoolPair[]> }`
  - `loadPools(file: string): Pools` (melempar dengan pesan jelas bila berkas tidak ada atau bentuknya salah)
  - `pickPair(pools: Pools, difficulty: Difficulty, used: readonly string[], rng: Rng): ArticlePair`
  - `class RoomStore` dengan `constructor(deps: { now: () => number; rng: Rng; newId: () => string })`, `create(name: string): { code: string; playerId: PlayerId; secret: string }`, `join(code: string, name: string): { ok: true; code: string; playerId: PlayerId; secret: string } | { ok: false; reason: 'room-not-found' | 'room-full' }`, `authenticate(code: string, playerId: PlayerId, secret: string): boolean`, `get(code: string): SessionState | undefined`, `update(code: string, fn: (s: SessionState) => SessionState): boolean`, `tickAll(): string[]`, `sweep(): string[]`

- [ ] **Step 1: Tulis `e2e/fixtures/pools.e2e.json`**

Empat pasangan per kesulitan dari graf tiruan, tidak ada yang bertaut langsung. Easy: Alfa→Epsilon, Alfa→Delta, Beta→Epsilon, Gama→Epsilon. Medium: Alfa→Zeta, Beta→Zeta, Zeta→Alfa, Epsilon→Delta. Hard: Delta→Alfa, Epsilon→Gama, Zeta→Beta, Delta→Zeta. Professional: Epsilon→Beta, Zeta→Delta, Beta→Gama, Delta→Gama. `startGroup` dan `targetGroup` diisi `"uji-a"` dan `"uji-b"`.

- [ ] **Step 2: Tulis uji yang gagal**

```ts
it('loadConfig applies defaults and normalises the base path', () => {
  expect(loadConfig({})).toMatchObject({ port: 3001, basePath: '/', apiContact: 'https://booster.id' });
  expect(loadConfig({ PORT: '8080', BASE_PATH: 'play/sprint-wiki', API_CONTACT: 'x@y.id' })).toMatchObject({ port: 8080, basePath: '/play/sprint-wiki/', apiContact: 'x@y.id' });
  expect(loadConfig({}).poolsFile).toMatch(/packages\/server\/data\/pools\.json$/);
});

it('generateCode returns 4 characters from the safe alphabet and skips taken codes', () => {
  const code = generateCode(seqRng([0.1, 0.5, 0.9, 0.3]), () => false);
  expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
  let calls = 0;
  generateCode(Math.random, () => calls++ < 2);
  expect(calls).toBe(3);
});

it('uniqueName numbers duplicates', () => {
  expect(uniqueName('Rani', ['Bimo'])).toBe('Rani');
  expect(uniqueName('Rani', ['Rani'])).toBe('Rani 2');
  expect(uniqueName('rani', ['Rani', 'Rani 2'])).toBe('rani 3');
  expect([...uniqueName('x'.repeat(16), ['x'.repeat(16)])]).toHaveLength(16);
});

it('pickPair avoids used pairs and starts over when the pool is exhausted', () => {
  const pools = loadPools('e2e/fixtures/pools.e2e.json');
  const used: string[] = [];
  for (let i = 0; i < 4; i++) used.push(pairKey(pickPair(pools, 'easy', used, seqRng([0]))));
  expect(new Set(used).size).toBe(4);
  expect(pickPair(pools, 'easy', used, seqRng([0]))).toEqual({ start: 'Alfa', target: 'Epsilon' });
});

it('loadPools explains a missing file', () => {
  expect(() => loadPools('tidak-ada.json')).toThrow(/pools:build|tidak-ada\.json/);
});

describe('RoomStore', () => {
  it('creates a room, lets others join by code, and never shares secrets', () => {
    const { rooms } = makeStore();
    const host = rooms.create('Rani');
    const guest = rooms.join(host.code, 'Rani');
    expect(guest).toMatchObject({ ok: true, code: host.code });
    expect(rooms.get(host.code)!.players.map((p) => p.name)).toEqual(['Rani', 'Rani 2']);
    expect(JSON.stringify(rooms.get(host.code))).not.toContain(host.secret);
    expect(rooms.authenticate(host.code, host.playerId, host.secret)).toBe(true);
    expect(rooms.authenticate(host.code, host.playerId, 'salah')).toBe(false);
  });
  it('rejects unknown rooms and the ninth player', () => {
    const { rooms } = makeStore();
    expect(rooms.join('ZZZZ', 'X')).toEqual({ ok: false, reason: 'room-not-found' });
    const { code } = rooms.create('P1');
    for (let i = 2; i <= 8; i++) rooms.join(code, `P${i}`);
    expect(rooms.join(code, 'P9')).toEqual({ ok: false, reason: 'room-full' });
  });
  it('tickAll reports rooms whose state changed', () => {
    const { rooms, clock } = makeStore();
    const { code } = rooms.create('Rani');
    rooms.update(code, (s) => ok(startRound(s, s.hostId, PAIR, clock.now, seqRng())).state);
    expect(rooms.tickAll()).toEqual([]);
    clock.now += 5_000;
    expect(rooms.tickAll()).toEqual([code]);
  });
  it('removes a room after 30 minutes without client activity', () => {
    const { rooms, clock } = makeStore();
    const { code } = rooms.create('Rani');
    clock.now += 30 * 60_000 - 1;
    expect(rooms.sweep()).toEqual([]);
    clock.now += 1;
    expect(rooms.sweep()).toEqual([code]);
    expect(rooms.get(code)).toBeUndefined();
  });
});
```

`makeStore()` adalah pembantu lokal: `clock = { now: T0 }`, `rooms = new RoomStore({ now: () => clock.now, rng: seqRng(), newId: penghitung })`.

- [ ] **Step 3: Jalankan, pastikan gagal**

Run: `npm test -- packages/server` · Expected: FAIL.

- [ ] **Step 4: Implementasikan**

Pasang `zod` di `packages/server`. `loadPools` membaca berkas dengan `fs`, memeriksa bentuknya dengan zod. `secret` dibuat dengan `crypto.randomBytes(16).toString('hex')` dan disimpan di luar `SessionState`. `update` mencatat waktu kegiatan terakhir; `tickAll` tidak. `sweep` memakai `ROOM_IDLE_MS`.

- [ ] **Step 5: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck` · Expected: lulus.

- [ ] **Step 6: Commit**

```bash
git add packages/server e2e/fixtures/pools.e2e.json package.json package-lock.json
git commit -m "feat(server): add config, room store and pair pools"
```

### Task 6: Server — Socket.IO dan aplikasi Fastify

**Files:**
- Create: `packages/server/src/transport/socket.ts`, `src/app.ts`, `src/main.ts`
- Modify: `package.json` (skrip `dev`, `build`, `start`), `packages/server/package.json`
- Test: `packages/server/src/app.test.ts`

**Interfaces:**
- Consumes: Task 2–5.
- Produces:
  - `type AppDeps = { config: ServerConfig; pools: Pools; now?: () => number; rng?: Rng }`
  - `buildApp(deps: AppDeps): Promise<{ fastify: FastifyInstance; rooms: RoomStore; tick(): void; listen(): Promise<string>; close(): Promise<void> }>`
  - Peristiwa Socket.IO sesuai `clientMessages` dan `ServerEvents`; tiap pesan klien dibalas lewat ack.
  - `GET <basePath>health` → `200 { "ok": true }`.
  - Skrip akar: `dev` (server `tsx watch` di port 3001), `build` (`tsc -b` untuk `shared` dan `server` ke `dist/`), `start` = `node packages/server/dist/main.js`.

- [ ] **Step 1: Tulis uji integrasi yang gagal**

Uji memakai `socket.io-client` terhadap `buildApp` di port acak dengan jam palsu (`now: () => clock.now`), `pools` dari `e2e/fixtures/pools.e2e.json`, dan `basePath: '/play/sprint-wiki/'`. Pembantu lokal `connect()` mengembalikan klien dengan `emit(name, payload): Promise<Ack>`, `next(event)`, `nextView()`, `viewWhere(pred): Promise<ClientView>`, dan `disconnect()`. `beforeEach` membuat ruang dengan host Rani dan tamu Bimo, menyimpan `code`, `guestId`, `guestSecret`; `stranger` tersambung tanpa masuk ruang.

```ts
it('serves health under the base path', async () => {
  const res = await app.fastify.inject({ method: 'GET', url: '/play/sprint-wiki/health' });
  expect([res.statusCode, res.json()]).toEqual([200, { ok: true }]);
});
it('greets a new connection with the API contact', async () => {
  expect(await (await connect()).next('hello')).toEqual({ apiContact: 'https://booster.id' });
});
it('create → join → both receive the lobby', async () => {
  const [host, guest] = [await connect(), await connect()];
  const created = (await host.emit('room:create', { name: 'Rani' })) as JoinAck & { ok: true };
  expect(created).toMatchObject({ ok: true, code: expect.stringMatching(/^[A-Z2-9]{4}$/) });
  expect(await guest.emit('room:join', { code: created.code.toLowerCase(), name: 'Bimo' })).toMatchObject({ ok: true });
  const view = await host.viewWhere((v) => v.players.length === 2);
  expect(view.players.map((p) => p.name)).toEqual(['Rani', 'Bimo']);
  expect(JSON.stringify(view)).not.toContain(created.secret);
});
it('rejects malformed and unauthorised messages', async () => {
  expect(await host.emit('room:join', { code: '??', name: '' })).toEqual({ ok: false, reason: 'invalid-message' });
  expect(await stranger.emit('host:start', {})).toEqual({ ok: false, reason: 'not-in-room' });
  expect(await guest.emit('host:start', {})).toEqual({ ok: false, reason: 'not-host' });
  expect(await guest.emit('room:join', { code: 'ZZZZ', name: 'X' })).toEqual({ ok: false, reason: 'room-not-found' });
});
it('plays a Balapan round over the wire without leaking positions', async () => {
  await host.emit('host:start', {});
  const intro = await guest.viewWhere((v) => v.phase === 'intro');
  clock.now += 5_000; app.tick();
  await guest.viewWhere((v) => v.phase === 'playing');
  expect(await guest.emit('move', { via: 'link', toTitle: 'Beta' })).toEqual({ ok: true });
  const seen = await host.viewWhere((v) => v.round?.board.some((r) => r.steps === 1) ?? false);
  expect(JSON.stringify(seen.round!.board)).not.toContain('Beta');
  clock.now += intro.round!.timerSec * 1000; app.tick();
  expect((await host.viewWhere((v) => v.phase === 'round-result')).outcomes[0].endedBy).toBe('timeout');
});
it('host:next starts the next round with an unused pair, then finishes after the last', async () => { /* 3 ronde: pasangan berbeda tiap ronde, lalu fase 'final' */ });
it('ends the round within 1 s of the configured timer', async () => { /* timer 60 dtk: masih 'playing' di +59.9 dtk, 'round-result' di +60.25 dtk setelah app.tick() */ });
it('reconnect within the grace period resumes the same player', async () => {
  guest.disconnect();
  expect((await host.viewWhere((v) => v.players[1].connected === false)).players).toHaveLength(2);
  const back = await connect();
  expect(await back.emit('room:resume', { code, playerId: guestId, secret: guestSecret })).toEqual({ ok: true });
  expect((await back.nextView()).you.id).toBe(guestId);
  expect(await back.emit('room:resume', { code, playerId: guestId, secret: 'salah' })).toEqual({ ok: false, reason: 'unknown-player' });
});
it('a second connection for the same player replaces the first', async () => { /* soket lama menerima 'replaced' dan tidak menerima 'view' lagi */ });
it('resuming a room that no longer exists says so', async () => {
  expect(await host.emit('room:resume', { code: 'ZZZZ', playerId: 'x', secret: 'y' })).toEqual({ ok: false, reason: 'room-not-found' });
});
it('a player who joins mid-round watches until the next round', async () => { /* masuk saat 'playing': you.participating false, round.me null; ronde berikut: true */ });
it('moves the host after the grace period', async () => { /* host putus, clock += 20_000, app.tick(): tamu menerima view dengan you.isHost === true */ });
it('limits a connection to 20 messages per second', async () => {
  clock.now += 1_000;
  const acks = await Promise.all(Array.from({ length: 25 }, () => guest.emit('player:watch', { targetId: guestId, watching: false })));
  expect(acks.filter((a) => !a.ok && a.reason === 'rate-limited')).toHaveLength(5);
});
it('logs room and round events without player names', async () => { /* tangkap keluaran logger: memuat kode ruang, tidak memuat 'Rani' maupun 'Bimo' */ });
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `npm test -- packages/server/src/app.test.ts` · Expected: FAIL.

- [ ] **Step 3: Implementasikan**

Pasang `fastify`, `socket.io`, `@fastify/static`; dev: `socket.io-client`, `tsx`, `concurrently`. Jalur Socket.IO = `` `${basePath}socket.io` ``. Tiap pesan: batas kecepatan (K10) → zod (`invalid-message`) → harus sudah di ruang kecuali `room:create`, `room:join`, `room:resume` (`not-in-room`) → fungsi mesin → ack → bila keadaan berubah, kirim `selectView` ke tiap soket di ruang itu. Putus sambungan: `setConnected(false)`. `host:start` dan `host:next`:

```ts
const cfg = effectiveRoundConfig(state.settings, state.history.length);
if (state.phase === 'round-result' && state.history.length >= state.settings.roundCount) return finishSession(state, actorId);
const pair = cfg.pair ?? pickPair(pools, cfg.difficulty, state.usedPairs, rng);
return startRound(state, actorId, pair, now(), rng);
```

`main.ts` memanggil `loadConfig`, `loadPools`, `buildApp`, lalu `setInterval` 250 ms untuk `tick()` dan 60 detik untuk `rooms.sweep()`. Bila `clientDir` ada, `@fastify/static` menyajikannya di bawah `basePath`. Log (logger Fastify): `room.created`, `room.closed`, `round.started`, `round.ended` dengan kode ruang, mode, indeks ronde, jumlah pemain.

- [ ] **Step 4: Jalankan semua pemeriksaan, lalu coba build**

Run: `npm test && npm run lint && npm run typecheck && npm run build && POOLS_FILE=e2e/fixtures/pools.e2e.json PORT=3999 node packages/server/dist/main.js & sleep 2; curl -s localhost:3999/health; kill %1` · Expected: uji lulus; `curl` mencetak `{"ok":true}`.

- [ ] **Step 5: Commit**

```bash
git add packages/server package.json package-lock.json
git commit -m "feat(server): add Socket.IO transport and Fastify app"
```

### Task 7: Daftar pasangan dari Wikipedia

**Files:**
- Create: `data/seed-articles.json`, `scripts/build-pools.ts`, `scripts/lib/pool-builder.ts`, `scripts/lib/wiki-client.ts`, `packages/server/data/pools.json` (hasil skrip)
- Modify: `packages/shared/src/engine/defaults.ts`, `package.json` (skrip `pools:build`)
- Test: `scripts/lib/pool-builder.test.ts`, `packages/server/src/pools/pools-data.test.ts`

**Interfaces:**
- Consumes: `PoolPair`, `Pools`, `loadPools` (Task 5), `normalizeTitle` (Task 1).
- Produces:
  - `INBOUND_BANDS = { easy: [2000, Infinity], medium: [300, 1999], hard: [50, 299] }` dan `difficultyBand(inbound: number): 'easy' | 'medium' | 'hard' | null` di `defaults.ts`
  - `type SeedInfo = { title: string; group: string; inbound: number; links: string[] }` (`links` = judul baku artikel yang ditautkan, pengalihan sudah diselesaikan)
  - `buildPairs(seeds: SeedInfo[], opts: { perDifficulty: number; maxUsePerTitle: number; seed: number }): Record<Difficulty, PoolPair[]>`
  - `data/seed-articles.json`: `{ "groups": { "<kelompok>": ["<judul>", …] } }`

- [ ] **Step 1: Tulis uji yang gagal**

```ts
// pool-builder.test.ts — data buatan, tanpa jaringan. SEEDS: 60 seed di 3 kelompok, inbound tersebar di tiga rentang;
// OPTS = { perDifficulty: 10, maxUsePerTitle: 2, seed: 1 }; seedsWhere(patch) menimpa seed tertentu (Target: inbound 5.000).
it('difficultyBand follows the spec thresholds', () => {
  expect([49, 50, 299, 300, 1999, 2000, 152_847].map(difficultyBand)).toEqual([null, 'hard', 'hard', 'medium', 'medium', 'easy', 'easy']);
});
it('never pairs a start that links straight to the target', () => {
  const pairs = buildPairs(seedsWhere({ Alfa: { links: ['Target'] } }), OPTS);
  expect(pairs.easy.some((p) => p.start === 'Alfa' && p.target === 'Target')).toBe(false);
});
it('puts each target in the band of its inbound count', () => {
  for (const p of buildPairs(SEEDS, OPTS).medium) expect(p.inbound).toBeGreaterThanOrEqual(300), expect(p.inbound).toBeLessThanOrEqual(1999);
});
it('Professional uses the Hard band and always crosses topic groups', () => {
  for (const p of buildPairs(SEEDS, OPTS).professional) {
    expect(difficultyBand(p.inbound)).toBe('hard');
    expect(p.startGroup).not.toBe(p.targetGroup);
  }
});
it('uses no title more than maxUsePerTitle times per difficulty and is deterministic', () => {
  const a = buildPairs(SEEDS, OPTS), b = buildPairs(SEEDS, OPTS);
  expect(a).toEqual(b);
  const uses = count(a.hard.map((p) => p.target));
  expect(Math.max(...Object.values(uses))).toBeLessThanOrEqual(OPTS.maxUsePerTitle);
});

// pools-data.test.ts — membaca packages/server/data/pools.json yang di-commit
it.each(['easy', 'medium', 'hard', 'professional'] as const)('%s has at least 30 valid pairs', (d) => {
  const pairs = loadPools(loadConfig({}).poolsFile).pairs[d];
  expect(pairs.length).toBeGreaterThanOrEqual(30);
  expect(new Set(pairs.map(pairKey)).size).toBe(pairs.length);
  for (const p of pairs) {
    expect(difficultyBand(p.inbound)).toBe(d === 'professional' ? 'hard' : d);
    expect(sameTitle(p.start, p.target)).toBe(false);
    if (d === 'professional') expect(p.startGroup).not.toBe(p.targetGroup);
  }
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `npm test -- scripts packages/server/src/pools` · Expected: FAIL.

- [ ] **Step 3: Implementasikan `buildPairs`**

Untuk tiap kesulitan: tujuan = seed di rentang (Professional memakai rentang Hard); calon = semua (awal, tujuan) dengan awal ≠ tujuan, `links` awal tidak memuat tujuan, dan untuk Professional kelompok berbeda. Acak calon dengan pembangkit berbenih tetap (mulberry32, `opts.seed`), lalu ambil berurutan selama tujuan dan awal masing-masing belum dipakai `maxUsePerTitle` kali, sampai `perDifficulty` pasangan.

- [ ] **Step 4: Tulis `wiki-client.ts` dan `build-pools.ts`**

`wiki-client.ts`: satu permintaan pada satu waktu, jeda minimal 2 detik, header `User-Agent: WikiSprint-pools/1.0 (<API_CONTACT>)`; pada HTTP 429 (badannya teks biasa, bukan JSON) tunggu `Retry-After` atau 30 detik lalu gandakan sampai 5 menit, maksimal 8 kali; tiap jawaban disimpan di `data/.cache/` supaya skrip bisa dilanjutkan. Panggilan (`https://id.wikipedia.org/w/api.php`, `format=json&formatversion=2`):

| Keperluan | Parameter |
|---|---|
| Ada, judul baku, bukan disambiguasi (50 judul per panggilan) | `action=query&titles=A\|B&redirects=1&prop=pageprops&ppprop=disambiguation` |
| Jumlah tautan masuk | `action=query&list=search&srsearch=linksto:"Judul"&srnamespace=0&srinfo=totalhits&srlimit=1` → `query.searchinfo.totalhits` |
| Tautan keluar, pengalihan diselesaikan | `action=query&generator=links&titles=Judul&gplnamespace=0&gpllimit=max&redirects=1` (ikuti `continue`) |

Periksa nama dan bentuk parameter ke dokumentasi API MediaWiki sebelum menulis; panggilan ketiga belum pernah dicoba. `build-pools.ts`: baca seed → buang yang tidak ada atau disambiguasi (cetak peringatan) → kumpulkan `SeedInfo` → `buildPairs(seeds, { perDifficulty: 40, maxUsePerTitle: 2, seed: 20261206 })` → cetak jumlah seed per rentang dan pasangan per kesulitan → tulis `packages/server/data/pools.json`; keluar dengan kode 1 bila ada kesulitan di bawah 30. Skrip `pools:build` = `tsx scripts/build-pools.ts`.

- [ ] **Step 5: Tulis `data/seed-articles.json`**

Minimal 150 judul artikel yang dikenal umum dan pantas untuk kantor, dalam sembilan kelompok: `geografi`, `tokoh`, `makanan`, `sains`, `sejarah`, `olahraga`, `budaya`, `teknologi`, `alam`. Campur judul sangat populer (negara, kota besar, agama, bahasa) dengan yang sedang dan yang khusus, supaya tiap rentang mendapat minimal 20 tujuan. Hindari: tokoh politik yang masih hidup, konflik, SARA, kesehatan sensitif.

- [ ] **Step 6: Jalankan skrip**

Run: `npm run pools:build` · Expected: laporan dengan ≥ 30 pasangan di keempat kesulitan dan berkas `packages/server/data/pools.json`. Bila sebuah rentang kurang, tambah seed untuk rentang itu dan jalankan lagi (jawaban lama diambil dari tembolok). Bila Wikipedia terus menolak dari mesin ini (429), berhenti dan laporkan: skrip perlu dijalankan dari mesin lain.

- [ ] **Step 7: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck` · Expected: lulus, termasuk `pools-data.test.ts`.

- [ ] **Step 8: Commit**

```bash
git add data/seed-articles.json scripts packages/server/data/pools.json packages/server/src/pools packages/shared package.json
git commit -m "feat(pools): build validated article pairs from a curated seed list"
```

### Task 8: Klien — modul artikel

**Files:**
- Create: `packages/client/package.json`, `packages/client/tsconfig.json`, `packages/client/src/article/api.ts`, `links.ts`, `prepare.ts`, `cache.ts`, `namespaces.json`, `scripts/fetch-namespaces.ts`, `packages/client/src/article/fixtures/nasi-goreng.parse.json`, `packages/client/src/article/fixtures/README.md`
- Modify: `vitest.config.ts` (proyek `client` memakai lingkungan `jsdom`)
- Test: `packages/client/src/article/api.test.ts`, `links.test.ts`, `prepare.test.ts`, `cache.test.ts`

**Interfaces:**
- Consumes: `titleFromHref`, `isArticleTitle`, `sameTitle`, `normalizeTitle` (Task 1).
- Produces:
  - `type Article = { title: string; displayTitle: string; html: string }` (`title` = judul baku; `html` mentah)
  - `class ArticleError extends Error { kind: 'missing' | 'rate-limited' | 'network' | 'bad-response'; constructor(kind: ArticleError['kind'], message?: string) }`
  - `type ApiDeps = { apiContact: string; fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; signal?: AbortSignal }`
  - `fetchArticle(title: string, deps: ApiDeps): Promise<Article>`
  - `searchTitles(query: string, deps: ApiDeps): Promise<string[]>`
  - `type LinkKind = { kind: 'article'; title: string } | { kind: 'anchor'; fragment: string } | { kind: 'off' }`
  - `classifyLink(link: { href: string | null; className: string }, currentTitle: string, namespaces: readonly string[]): LinkKind`
  - `prepareArticle(rawHtml: string, currentTitle: string, namespaces: readonly string[]): string`
  - `createArticleCache(load: (title: string) => Promise<Article>): { get(title: string): Promise<Article> }`
  - `namespaces.json`: larik string (nama dan alias semua namespace bukan artikel).

- [ ] **Step 1: Ambil daftar namespace dan contoh artikel**

`scripts/fetch-namespaces.ts` memanggil `action=query&meta=siteinfo&siprop=namespaces|namespacealiases&format=json&formatversion=2` sekali, mengambil semua `name` dan `alias` yang tidak kosong, lalu menulis larik terurut ke `packages/client/src/article/namespaces.json`. Run: `npx tsx scripts/fetch-namespaces.ts` · Expected: berkas memuat antara lain `"Kategori"`, `"Berkas"`, `"Templat"`, `"Wikipedia"`, `"WP"`, `"Bantuan"`, `"Portal"`, `"Istimewa"`, `"Pembicaraan"`, `"Gambar"`. Simpan jawaban `action=parse&page=Nasi goreng&prop=text|displaytitle&redirects=1&format=json&formatversion=2` sebagai `fixtures/nasi-goreng.parse.json`; `fixtures/README.md` mencatat sumber (URL artikel), tanggal ambil, dan lisensi CC BY-SA 4.0.

- [ ] **Step 2: Tulis uji yang gagal**

```ts
// links.test.ts
it.each([
  [{ href: '/wiki/Beta', className: '' }, { kind: 'article', title: 'Beta' }],
  [{ href: '/wiki/Beta_lama', className: 'mw-redirect' }, { kind: 'article', title: 'Beta lama' }],
  [{ href: '/wiki/C%2B%2B', className: '' }, { kind: 'article', title: 'C++' }],
  [{ href: '/wiki/Star_Wars:_Episode_IV', className: '' }, { kind: 'article', title: 'Star Wars: Episode IV' }],
  [{ href: '#Sejarah', className: '' }, { kind: 'anchor', fragment: 'Sejarah' }],
  [{ href: '/wiki/Alfa#Sejarah', className: '' }, { kind: 'anchor', fragment: 'Sejarah' }],
  [{ href: '/wiki/Alfa', className: 'mw-selflink' }, { kind: 'off' }],
  [{ href: '/w/index.php?title=Omega&action=edit&redlink=1', className: 'new' }, { kind: 'off' }],
  [{ href: 'https://example.com/', className: 'external text' }, { kind: 'off' }],
  [{ href: '//en.wikipedia.org/wiki/Beta', className: 'extiw' }, { kind: 'off' }],
  [{ href: '/wiki/Kategori:Huruf', className: '' }, { kind: 'off' }],
  [{ href: '/wiki/Berkas:A.svg', className: 'mw-file-description' }, { kind: 'off' }],
  [{ href: null, className: '' }, { kind: 'off' }],
])('classifyLink(%j) → %j', (link, out) => expect(classifyLink(link, 'Alfa', NAMESPACES)).toEqual(out));

// prepare.test.ts
const html = (s: string) => new DOMParser().parseFromString(prepareArticle(s, 'Alfa', NAMESPACES), 'text/html');
it('removes scripts, event handlers, style tags and inline styles', () => {
  const out = prepareArticle('<p onclick="x()" style="color:red">Halo<script>alert(1)</script><style>p{}</style><img src="x" onerror="y()"></p>', 'Alfa', NAMESPACES);
  expect(out).not.toMatch(/<script|<style|onclick|onerror|style=/);
  expect(out).toContain('Halo');
});
it('turns article links into in-game links and everything else into plain text', () => {
  const doc = html('<p><a href="/wiki/Beta" title="Beta">Beta</a> <a href="/w/index.php?title=Omega&action=edit&redlink=1" class="new">Omega</a> <a class="external text" href="https://x.id">luar</a> <a href="#Sejarah">ke bawah</a></p><h2 id="Sejarah">Sejarah</h2>');
  const links = [...doc.querySelectorAll('a')];
  expect(links.map((a) => [a.textContent, a.dataset.wikiTitle ?? null, a.dataset.wikiAnchor ?? null, a.getAttribute('href'), a.getAttribute('role')]))
    .toEqual([['Beta', 'Beta', null, null, 'link'], ['ke bawah', null, 'Sejarah', null, 'link']]);
  expect(doc.body.textContent).toContain('Omega');
  expect(doc.body.textContent).toContain('luar');
});
it('hides edit links, references, navigation boxes, categories and the contents box', () => {
  const doc = html('<span class="mw-editsection">[sunting]</span><sup class="reference"><a href="#cite_note-1">[1]</a></sup><div class="reflist">r</div><div class="navbox"><a href="/wiki/Epsilon">Epsilon</a></div><div class="catlinks">k</div><div id="toc" class="toc">isi</div><table class="ambox"><tr><td>x</td></tr></table><p>teks</p>');
  expect(doc.body.textContent?.trim()).toBe('teks');
});
it('keeps Wikimedia images and drops others', () => {
  const doc = html('<a href="/wiki/Berkas:A.png" class="mw-file-description"><img src="//upload.wikimedia.org/a.png" srcset="//upload.wikimedia.org/a2.png 2x"></a><img src="https://evil.example/x.png">');
  const imgs = [...doc.querySelectorAll('img')];
  expect(imgs.map((i) => [i.getAttribute('src'), i.getAttribute('loading')])).toEqual([['//upload.wikimedia.org/a.png', 'lazy']]);
  expect(doc.querySelector('a')).toBeNull();
});
it('handles a real article', () => {
  const doc = html(fixture.parse.text);
  expect(doc.querySelectorAll('script, style, [style], .navbox, .mw-editsection, .reflist, sup.reference, a[href]').length).toBe(0);
  const titles = [...doc.querySelectorAll<HTMLElement>('a[data-wiki-title]')].map((a) => a.dataset.wikiTitle!);
  expect(titles.length).toBeGreaterThan(20);
  expect(titles.every((t) => isArticleTitle(t, NAMESPACES))).toBe(true);
  expect(titles).toContain('Nasi');
});

// api.test.ts — deps(fetchImpl) = { apiContact: 'https://booster.id', fetchImpl, sleep: async () => {} }
it('asks id.wikipedia.org for the parsed article and identifies itself', async () => {
  const fetchImpl = vi.fn(async () => json({ parse: { title: 'Apa Itu?', displaytitle: '<i>Apa Itu?</i>', text: '<p>x</p>' } }));
  const article = await fetchArticle('apa_Itu?', { apiContact: 'https://booster.id', fetchImpl });
  const [url, init] = fetchImpl.mock.calls[0];
  const q = new URL(url as string).searchParams;
  expect(new URL(url as string).origin + new URL(url as string).pathname).toBe('https://id.wikipedia.org/w/api.php');
  expect(Object.fromEntries(q)).toMatchObject({ action: 'parse', page: 'apa_Itu?', prop: 'text|displaytitle', redirects: '1', format: 'json', formatversion: '2', origin: '*' });
  expect(new Headers(init!.headers).get('Api-User-Agent')).toBe('WikiSprint/1.0 (https://booster.id)');
  expect(article).toEqual({ title: 'Apa Itu?', displayTitle: 'Apa Itu?', html: '<p>x</p>' });
});
it('reports a missing article without retrying', async () => {
  const fetchImpl = vi.fn(async () => json({ error: { code: 'missingtitle' } }));
  await expect(fetchArticle('Tidak Ada', deps(fetchImpl))).rejects.toMatchObject({ kind: 'missing' });
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});
it('retries a plain-text 429 after 1 s, 2 s and 4 s, then gives up', async () => {
  const sleeps: number[] = [];
  const fetchImpl = vi.fn(async () => new Response('You are making too many requests', { status: 429 }));
  await expect(fetchArticle('Beta', { ...deps(fetchImpl), sleep: async (ms) => void sleeps.push(ms) })).rejects.toMatchObject({ kind: 'rate-limited' });
  expect(sleeps).toEqual([1000, 2000, 4000]);
  expect(fetchImpl).toHaveBeenCalledTimes(4);
});
it('honours Retry-After, retries network errors, and recovers', async () => { /* 429 dengan Retry-After: 7 → sleep 7000; TypeError → sleep 1000; lalu sukses */ });
it('does not retry an aborted request', async () => { /* signal dibatalkan → menolak dengan AbortError, 1 panggilan */ });
it('searchTitles returns article titles and skips empty queries', async () => {
  const fetchImpl = vi.fn(async () => json({ query: { prefixsearch: [{ ns: 0, title: 'Nasi goreng' }, { ns: 0, title: 'Nasi goreng Jawa' }] } }));
  expect(await searchTitles('nasi gor', deps(fetchImpl))).toEqual(['Nasi goreng', 'Nasi goreng Jawa']);
  expect(Object.fromEntries(new URL(fetchImpl.mock.calls[0][0] as string).searchParams)).toMatchObject({ action: 'query', list: 'prefixsearch', pssearch: 'nasi gor', psnamespace: '0', pslimit: '8', origin: '*' });
  expect(await searchTitles('  ', deps(fetchImpl))).toEqual([]);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

// cache.test.ts
it('loads each article once, shares in-flight requests, and does not cache failures', async () => { /* get('Beta lama') dan get('Beta') setelahnya → 1 pemuatan bila judul baku 'Beta'; dua get serentak → 1 pemuatan; gagal lalu get lagi → memuat ulang */ });
```

- [ ] **Step 3: Jalankan, pastikan gagal**

Run: `npm test -- packages/client` · Expected: FAIL.

- [ ] **Step 4: Implementasikan**

Pasang `dompurify`; dev: `jsdom`. `prepareArticle`: DOMPurify dengan `FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'object', 'embed']` dan `FORBID_ATTR: ['style']`; lalu buang `.mw-editsection, sup.reference, .reflist, .references, .mw-references-wrap, .navbox, .navbox-styles, .catlinks, .toc, #toc, .ambox, .authority-control`; lalu tiap `<a>` digolongkan `classifyLink`: `article` → atribut `data-wiki-title`, `role="link"`, `tabindex="0"`, tanpa `href`; `anchor` → `data-wiki-anchor`, `role="link"`, `tabindex="0"`, tanpa `href`; `off` → diganti isinya saja. Gambar: hanya host `*.wikimedia.org`, tambah `loading="lazy"`; `srcset` dipertahankan hanya bila semua URL-nya dari host itu. Tabel dibungkus `<div class="wiki-scroll">`. `displayTitle` adalah `displaytitle` tanpa tag. Tautan diri tanpa fragmen (`mw-selflink` atau judul sama dengan artikel ini) → `off`.

- [ ] **Step 5: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck` · Expected: lulus.

- [ ] **Step 6: Commit**

```bash
git add packages/client scripts/fetch-namespaces.ts vitest.config.ts package.json package-lock.json
git commit -m "feat(client): fetch, sanitise and classify Wikipedia articles"
```

### Task 9: Klien — kerangka aplikasi, beranda, lobi

**Files:**
- Create: `packages/client/index.html`, `vite.config.ts`, `src/main.tsx`, `src/App.tsx`, `src/styles.css`, `src/text/id.ts`, `src/state/identity.ts`, `src/state/connection.ts`, `src/state/store.ts`, `src/state/invite.ts`, `src/screens/Home.tsx`, `src/screens/Lobby.tsx`, `playwright.config.ts`, `e2e/fixtures/wiki.ts`, `e2e/helpers/mock-wikipedia.ts`, `e2e/helpers/session.ts`
- Modify: `package.json` (skrip `dev`, `build`, `test:e2e`)
- Test: `packages/client/src/state/invite.test.ts`, `packages/client/src/state/identity.test.ts`, `packages/client/src/style-guard.test.ts`, `e2e/lobby.spec.ts`

**Interfaces:**
- Consumes: protokol (Task 4), server (Task 6).
- Produces:
  - `inviteUrl(code: string, baseUri: string): string` → `new URL('?room=' + code, baseUri).href`
  - `roomFromLocation(search: string): string | null`
  - `socketPath(baseUri: string): string` → `new URL('socket.io', baseUri).pathname`
  - `loadName(): string`, `saveName(name: string): void` (`localStorage`, kunci `wiki-sprint:name`)
  - `loadCredentials(): { code: string; playerId: string; secret: string } | null`, `saveCredentials(c)`, `clearCredentials()` (`sessionStorage`, kunci `wiki-sprint:room`)
  - `useSession` (Zustand): `{ status: 'home' | 'connecting' | 'in-room' | 'replaced'; notice: string | null; apiContact: string; view: ClientView | null; clockOffsetMs: number; createRoom(name): Promise<void>; joinRoom(code, name): Promise<void>; send(name: ClientMessageName, payload: unknown): Promise<Ack> }`
  - `t` di `text/id.ts`: semua teks antarmuka.
  - E2E: `mockWikipedia(context: BrowserContext, opts?: { failOnce?: string[] }): Promise<void>`; `LINKS`, `REDIRECTS`, `parseResponse(title)`, `pathBetween(from, to): string[]`; `createRoom(page, name): Promise<{ code: string; inviteUrl: string }>`; `joinRoom(page, inviteUrl, name): Promise<void>`; `twoPlayers(browser)` (dua konteks dengan `mockWikipedia`), `twoPlayersInLobby(browser)` (host Rani, tamu Bimo), `threeInLobby(browser, names): Promise<{ pages: Page[]; code: string; inviteUrl: string }>`.
  - `noticeText(reason: AckReason): string` (memetakan alasan penolakan ke `t.notice`).
  - `playwright.config.ts`: `webServer` menjalankan `npm run build && npm start` dengan `PORT=4173 BASE_PATH=/play/sprint-wiki/ POOLS_FILE=e2e/fixtures/pools.e2e.json`; `baseURL` `http://127.0.0.1:4173/play/sprint-wiki/`; `launchOptions.executablePath` dari `PLAYWRIGHT_CHROMIUM_EXECUTABLE` bila ada.

- [ ] **Step 1: Tulis uji unit yang gagal**

```ts
it('builds invite links and socket paths under the base path', () => {
  const base = 'https://games.booster.id/play/sprint-wiki/';
  expect(inviteUrl('K7QM', base)).toBe('https://games.booster.id/play/sprint-wiki/?room=K7QM');
  expect(inviteUrl('K7QM', base + '?room=ABCD')).toBe('https://games.booster.id/play/sprint-wiki/?room=K7QM');
  expect(socketPath(base)).toBe('/play/sprint-wiki/socket.io');
  expect(socketPath('http://localhost:5173/')).toBe('/socket.io');
  expect(roomFromLocation('?room=k7qm')).toBe('K7QM');
  expect(roomFromLocation('?room=!!')).toBeNull();
});
it('remembers the nickname on the device and the room per tab', () => {
  saveName('Rani'); expect(loadName()).toBe('Rani');
  saveCredentials({ code: 'K7QM', playerId: 'p1', secret: 's' });
  expect(loadCredentials()).toEqual({ code: 'K7QM', playerId: 'p1', secret: 's' });
  clearCredentials(); expect(loadCredentials()).toBeNull();
  sessionStorage.setItem('wiki-sprint:room', '{rusak'); expect(loadCredentials()).toBeNull();
});
// style-guard.test.ts — membaca semua berkas di packages/client/src (kecuali *.test.* dan fixtures/)
it('keeps the look flat: no gradients, shadows, blur or emoji', () => {
  for (const file of clientSources()) {
    expect(file.text, file.path).not.toMatch(/gradient\(|box-shadow|backdrop-filter|drop-shadow|\bshadow-|\bbg-gradient-|\bblur-/);
    expect(file.text, file.path).not.toMatch(/\p{Extended_Pictographic}/u);
  }
});
it('defines every colour token from the visual direction', () => {
  const css = readFileSync('packages/client/src/styles.css', 'utf8');
  for (const [token, value] of Object.entries({ paper: '#FFFFFF', surface: '#F3F4F6', ink: '#14171A', muted: '#5B6470', line: '#D5D9DF', signal: '#FFD60A', go: '#1F7A45', stop: '#B42318', link: '#1A4FB5', 'team-a': '#1E5BD8', 'team-b': '#C2500A' })) {
    expect(css.toUpperCase()).toContain(`--COLOR-${token.toUpperCase()}: ${value}`);
  }
});
it('turns rejection reasons into messages', () => {
  expect(noticeText('room-full')).toBe(t.notice.roomFull);
  expect(noticeText('room-not-found')).toBe(t.notice.roomNotFound);
  expect(noticeText('rate-limited')).toBe(t.notice.generic);
});
```

- [ ] **Step 2: Tulis graf tiruan, tiruan API, dan uji alur yang gagal**

`e2e/fixtures/wiki.ts` membuat jawaban `action=parse` dengan markup Wikipedia untuk graf di "Kontrak bersama". Artikel **Alfa** juga memuat: tautan merah "Omega" (`class="new"`), tautan luar "Situs luar" (`class="external text"`), tautan `Kategori:Huruf`, tautan `#Sejarah` beserta `<h2 id="Sejarah">`, tautan pengalihan "Beta lama" (`class="mw-redirect"`), `<span class="mw-editsection">`, `<div class="navbox">` yang berisi tautan ke Epsilon, `<script>window.__xss = 1</script>`, atribut `onclick`, gambar `//upload.wikimedia.org/x.png` di dalam `a.mw-file-description`, dan tabel selebar 1.200 px. `mockWikipedia` memasang `context.route` untuk `https://id.wikipedia.org/**` (parse, prefixsearch, `missingtitle` untuk judul lain) dan `https://*.wikimedia.org/**` (PNG 1×1); permintaan lain ke luar `127.0.0.1` digagalkan.

```ts
test('host creates a room; a guest joins from the invite link in two actions', async ({ browser }) => {
  const [host, guest] = await twoPlayers(browser);
  const { code, inviteUrl } = await createRoom(host, 'Rani');
  expect(code).toMatch(/^[A-Z2-9]{4}$/);
  await guest.goto(inviteUrl);
  await guest.getByLabel(t.home.nameLabel).fill('Bimo');
  await guest.keyboard.press('Enter');
  for (const page of [host, guest]) await expect(page.getByTestId('player')).toContainText(['Rani', 'Bimo']);
  await expect(host.getByRole('button', { name: t.lobby.start })).toBeEnabled();
  await expect(guest.getByRole('button', { name: t.lobby.start })).toHaveCount(0);
});
test('joining by typing the code works in lower case with spaces', async ({ browser }) => { /* ' k7qm ' → masuk lobi */ });
test('an invite link for a room that is gone explains itself and offers a new room', async ({ page }) => {
  await page.goto('?room=ZZZZ');
  await page.getByLabel(t.home.nameLabel).fill('Sari');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText(t.notice.roomNotFound);
  await expect(page.getByRole('button', { name: t.home.create })).toBeVisible();
});
test('reloading in the lobby keeps the same player', async ({ browser }) => { /* muat ulang tamu → daftar tetap 2 nama, tidak ada baris ganda */ });
test('stale credentials for a dead room are dropped on load', async ({ page }) => { /* isi sessionStorage dengan ruang ZZZZ → beranda + pesan roomNotFound, sessionStorage kosong */ });
test('names are shown as text and remembered', async ({ browser }) => {
  /* nama '<b>Rani</b>' tampil apa adanya, tidak ada elemen <b> di daftar pemain; buka beranda lagi → kolom nama terisi */
});
test('a player can mark themselves as watching', async ({ browser }) => { /* tombol Menonton → label "(menonton)" di kedua layar */ });
```

- [ ] **Step 3: Jalankan, pastikan gagal**

Run: `npm test -- packages/client/src/state && npm run test:e2e -- --trace off e2e/lobby.spec.ts` · Expected: FAIL.

- [ ] **Step 4: Implementasikan**

Pasang `react`, `react-dom`, `zustand`, `socket.io-client`, `tailwindcss`; dev: `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `@playwright/test`, `@types/react`, `@types/react-dom`. Vite: `base: './'`; proxy dev `/socket.io` → `http://localhost:3001` (`ws: true`); alias `@wiki-sprint/shared` ke sumber. Pasang juga `@fontsource/ibm-plex-sans` dan `@fontsource/ibm-plex-mono`. Token, huruf, dan aturan bentuk dari "Arah visual" masuk ke `styles.css`; beranda dan lobi sudah harus mengikutinya (pita kepala, tanda kata, tombol, tabel pemain). Alur muat halaman: ada kredensial → `room:resume` (gagal `room-not-found` atau `unknown-player` → buang kredensial, tampilkan beranda dengan pesan); setelah buat atau masuk → simpan kredensial, `history.replaceState` ke `?room=KODE`. Peristiwa `view` menyimpan `clockOffsetMs = view.serverNow - Date.now()`. Peristiwa `replaced` → status `replaced` dengan layar "Sesi ini dibuka di tab lain". Lobi: kode ruang, tombol Salin tautan (`inviteUrl`), jumlah pemain (`data-testid="player-count"`, `n/8`), daftar pemain (tiap baris `data-testid="player"`; tanda host, terputus, menonton), tombol Menonton untuk diri sendiri dan, bagi host, untuk pemain lain, ringkasan pengaturan (hanya baca), tombol Mulai untuk host (mati bila `view.startBlocked`, dengan alasannya). Skrip akar `dev` menjalankan server dan Vite bersamaan; `build` ditambah `vite build`; server menyajikan `packages/client/dist`.

- [ ] **Step 5: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck && npm run test:e2e -- --trace off` · Expected: lulus.

- [ ] **Step 6: Commit**

```bash
git add packages/client e2e playwright.config.ts package.json package-lock.json
git commit -m "feat(client): add app shell, home and lobby"
```

### Task 10: Klien — layar bermain dan hasil (Balapan dari awal sampai akhir)

**Files:**
- Create: `packages/client/src/state/clock.ts`, `src/article/navigator.ts`, `src/article/ArticleView.tsx`, `src/components/Board.tsx`, `src/screens/Intro.tsx`, `src/screens/Playing.tsx`, `src/screens/RoundResult.tsx`, `src/screens/FinalResult.tsx`, `e2e/helpers/play.ts`
- Modify: `packages/client/src/App.tsx`, `src/text/id.ts`, `src/styles.css`
- Test: `packages/client/src/state/clock.test.ts`, `src/article/navigator.test.ts`, `e2e/balapan.spec.ts`

**Interfaces:**
- Consumes: Task 8 (`fetchArticle`, `prepareArticle`, `createArticleCache`), Task 9 (`useSession`).
- Produces:
  - `remainingMs(endsAt: number, clockOffsetMs: number, localNow: number): number`
  - `formatClock(ms: number): string` (`m:ss`, detik dibulatkan ke atas)
  - `type NavState = { article: Article | null; pending: string | null; error: ArticleError | null }`
  - `createNavigator(deps: { load: (title: string) => Promise<Article>; sendMove: (move: Move) => Promise<Ack>; onChange: (s: NavState) => void }): { show(title: string): Promise<void>; follow(title: string): Promise<void>; back(previousTitle: string): Promise<void>; retry(): Promise<void> }`
  - `ArticleView` props: `{ article: Article; onFollow(title: string): void; disabled: boolean }`
  - E2E: `walkTo(page, target: string): Promise<void>` (membaca artikel yang terbuka dari `data-testid="article-title"`, lalu mengeklik tautan sepanjang `pathBetween`); `waitForPhase(page, phase)`.

- [ ] **Step 1: Tulis uji unit yang gagal**

```ts
it('remainingMs uses server time, whatever the device clock says', () => {
  const serverNow = 1_700_000_000_000, endsAt = serverNow + 134_000;
  for (const skew of [0, 10 * 60_000, -3 * 3_600_000]) {
    const localNow = serverNow + skew;
    expect(remainingMs(endsAt, serverNow - localNow, localNow)).toBe(134_000);
    expect(remainingMs(endsAt, serverNow - localNow, localNow + 200_000)).toBe(0);
  }
});
it.each([[134_000, '2:14'], [133_001, '2:14'], [60_000, '1:00'], [999, '0:01'], [0, '0:00']])('formatClock(%d) = %s', (ms, out) => expect(formatClock(ms)).toBe(out));

it('follow loads the article first, then reports the move with the canonical title', async () => {
  const nav = makeNav({ articles: { 'Beta lama': article('Beta') } });
  await nav.follow('Beta lama');
  expect(nav.moves).toEqual([{ via: 'link', toTitle: 'Beta' }]);
  expect(nav.state.article?.title).toBe('Beta');
});
it('ignores a second click while the first is still loading', async () => {
  const nav = makeNav({ articles: { Beta: article('Beta'), Gama: article('Gama') } });
  await Promise.all([nav.follow('Beta'), nav.follow('Gama')]);
  expect(nav.moves).toEqual([{ via: 'link', toTitle: 'Beta' }]);
  expect(nav.loads).toEqual(['Beta']);
});
it('a failed load counts no step, keeps the current article, and can be retried', async () => {
  const nav = makeNav({ current: article('Alfa'), failOnce: ['Gama'], articles: { Gama: article('Gama') } });
  await nav.follow('Gama');
  expect(nav.moves).toEqual([]);
  expect(nav.state).toMatchObject({ article: { title: 'Alfa' }, error: { kind: 'network' } });
  await nav.retry();
  expect(nav.moves).toEqual([{ via: 'link', toTitle: 'Gama' }]);
  expect(nav.state).toMatchObject({ article: { title: 'Gama' }, error: null });
});
it('a move the server rejects leaves the article unchanged', async () => { /* sendMove → { ok: false, reason: 'not-playing' } → article tetap 'Alfa' */ });
it('back reports a back move and shows the previous article', async () => { /* back('Alfa') → moves [{ via: 'back' }], article 'Alfa' */ });
```

- [ ] **Step 2: Tulis uji alur yang gagal**

```ts
test('two players finish the default three-round Balapan session', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await host.getByRole('button', { name: t.lobby.start }).click();
  for (let round = 1; round <= 3; round++) {
    for (const page of [host, guest]) {
      await expect(page.getByTestId('intro-start')).toBeVisible();
      await expect(page.getByTestId('intro-target')).toBeVisible();
      await expect(page.getByTestId('intro-difficulty')).toHaveText('Medium');
    }
    const target = await host.getByTestId('intro-target').innerText();
    await waitForPhase(host, 'playing');
    await expect(host.getByTestId('target')).toHaveText(target);
    await expect(host.getByTestId('timer')).toHaveText(/^[23]:\d\d$/);
    await walkTo(host, target);
    await expect(host.getByTestId('arrived')).toBeVisible();
    await expect(guest.getByTestId('board')).toContainText('Rani');
    await walkTo(guest, target);
    for (const page of [host, guest]) await waitForPhase(page, 'round-result');
    await expect(guest.getByTestId('routes').getByRole('link').first()).toHaveAttribute('href', /^https:\/\/id\.wikipedia\.org\/wiki\//);
    await expect(guest.getByText(t.attribution)).toBeVisible();
    await host.getByRole('button', { name: round < 3 ? t.result.next : t.result.toFinal }).click();
  }
  await waitForPhase(guest, 'final');
  await expect(guest.getByTestId('standings').getByRole('row').nth(1)).toContainText('Rani');
  await host.getByRole('button', { name: t.final.again }).click();
  await waitForPhase(guest, 'lobby');
});
test('only article links can be followed; in-page links and blocked links cost nothing', async ({ browser }) => {
  /* ronde berawal di Alfa (pakai pasangan easy); di halaman host:
     - getByRole('link', { name: 'Omega' | 'Situs luar' | 'Kategori:Huruf' }) → 0 elemen; teks "Omega" tetap terlihat
     - tautan Epsilon di navbox tidak ada; window.__xss undefined
     - klik "ke bawah" (#Sejarah) → langkah tetap 0
     - klik "Beta lama" → judul artikel "Beta", langkah 1
     - klik Kembali → judul "Alfa", langkah 2, remah roti kembali "Alfa" */
});
test('the board shows opponents\' steps but never their article', async ({ browser }) => { /* tamu ke Beta → papan host: "Bimo 1"; teks 'Beta' tidak muncul di [data-testid=board] host */ });
test('a failed article load shows Coba lagi and costs no step', async ({ browser }) => { /* mockWikipedia({ failOnce: ['Gama'] }); klik Gama → role=alert + tombol t.article.retry; langkah 0; klik → artikel Gama, langkah 1 */ });
test('host can end a round early and end the session after any round', async ({ browser }) => { /* Akhiri ronde → round-result; Akhiri sesi → final dengan poin ronde 1 */ });
test('attribution is visible while reading an article', async ({ browser }) => { /* getByText(t.attribution) terlihat di layar bermain */ });
```

- [ ] **Step 3: Jalankan, pastikan gagal**

Run: `npm test -- packages/client && npm run test:e2e -- --trace off e2e/balapan.spec.ts` · Expected: FAIL.

- [ ] **Step 4: Implementasikan**

`Playing`: kepala lengket berisi tujuan (`data-testid="target"`), timer (`timer`), langkah (`steps`); tombol Kembali (tidak ada bila `!round.backAllowed` atau `trail.length < 2`) dan remah roti dari `me.trail`; `ArticleView` (`data-testid="article-title"` untuk judul); papan (`board`) di bawah, bisa diringkas di ponsel; baris atribusi. `ArticleView` memasang HTML hasil `prepareArticle` dan satu penangan klik dan Enter pada wadah: `data-wiki-title` → `onFollow`, `data-wiki-anchor` → gulir ke elemen ber-id itu. Saat ronde mulai atau halaman dimuat ulang, `navigator.show(me.trail.at(-1))`. Pemain yang sudah sampai, penonton, dan yang masuk terlambat melihat papan saja. `RoundResult`: poin ronde, rute tiap pemain (tiap judul bertaut ke `articleUrl`, `target="_blank" rel="noopener"`), klasemen sementara, atribusi; tombol host "Ronde berikutnya" (di ronde terakhir berlabel `t.result.toFinal`) dan "Akhiri sesi". `FinalResult`: klasemen (`data-testid="standings"`), tombol host "Main lagi". Timer memakai `remainingMs` dan diperbarui 4 kali per detik.

- [ ] **Step 5: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck && npm run test:e2e -- --trace off` · Expected: lulus.

- [ ] **Step 6: Coba dengan Wikipedia asli**

Run: `npm run dev`, buka `http://localhost:5173` di dua jendela, mainkan satu ronde Medium. Expected: artikel tampil rapi (tanpa kotak navigasi, tanpa tautan sunting), tautan artikel berpindah, sampai di tujuan terdeteksi.

- [ ] **Step 7: Commit**

```bash
git add packages/client e2e && git commit -m "feat(client): play Balapan from intro to final standings"
```

### Checkpoint A (setelah Task 10)

- [ ] `npm test`, `npm run lint`, `npm run typecheck`, `npm run test:e2e -- --trace off` lulus.
- [ ] Dua browser bisa memainkan sesi Balapan 3 ronde melawan Wikipedia asli.
- [ ] Tangkapan layar tiap layar pada 360 px dan 1280 px diperiksa terhadap "Arah visual".
- [ ] Tinjau bersama pemilik produk sebelum lanjut.

---

## Tahap 3–4: pengaturan, presenter

### Task 11: Pengaturan ronde dan ronde buatan host

**Files:**
- Create: `packages/client/src/state/settings-draft.ts`, `src/screens/lobby/SettingsPanel.tsx`, `src/screens/lobby/RoundTable.tsx`, `src/screens/lobby/PairPicker.tsx`
- Modify: `packages/client/src/screens/Lobby.tsx`, `src/screens/RoundResult.tsx`, `src/text/id.ts`
- Test: `packages/client/src/state/settings-draft.test.ts`, `e2e/settings.spec.ts`

**Interfaces:**
- Consumes: `SettingsView`, `host:settings` (Task 4), `searchTitles`, `fetchArticle` (Task 8).
- Produces:
  - `toSettings(view: SettingsView): SessionSettings`
  - `withRoundCount(s: SessionSettings, n: number): SessionSettings` (menambah ronde dengan `{ difficulty: 'medium', timerSec: null, pair: null }`, memotong dari belakang)
  - `withRound(s: SessionSettings, index: number, patch: Partial<RoundConfig>): SessionSettings` (bila `!s.perRound`, berlaku ke semua ronde)
  - `timerOptions(): number[]`
  - `formatTimer(sec: number): string`
  - `validatePair(start: string, target: string, load: (title: string) => Promise<Article>): Promise<{ ok: true; pair: ArticlePair } | { ok: false; reason: 'same' | 'start-missing' | 'target-missing' | 'unreachable' }>`

- [ ] **Step 1: Tulis uji unit yang gagal**

```ts
it('timerOptions lists 1:00 to 10:00 in 30-second steps', () => {
  const opts = timerOptions();
  expect([opts.length, opts[0], opts[1], opts.at(-1)]).toEqual([19, 60, 90, 600]);
  expect([60, 150, 600].map(formatTimer)).toEqual(['1:00', '2:30', '10:00']);
});
it('withRoundCount pads with defaults and truncates', () => {
  const five = withRoundCount(defaultSettings(), 5);
  expect([five.roundCount, five.rounds.length]).toEqual([5, 5]);
  expect(withRoundCount(five, 1).rounds).toHaveLength(1);
  expect(settingsSchema.safeParse(five).success).toBe(true);
});
it('withRound edits one round, or all of them when rounds share one configuration', () => {
  const shared = withRound(defaultSettings(), 0, { difficulty: 'hard' });
  expect(shared.rounds.map((r) => r.difficulty)).toEqual(['hard', 'hard', 'hard']);
  const each = withRound({ ...defaultSettings(), perRound: true }, 2, { timerSec: 90 });
  expect(each.rounds.map((r) => r.timerSec)).toEqual([null, null, 90]);
});
it('validatePair resolves canonical titles and explains rejections', async () => {
  const load = loaderFor({ rendang: 'Rendang', Einstein: 'Albert Einstein' });
  expect(await validatePair('rendang', 'Einstein', load)).toEqual({ ok: true, pair: { start: 'Rendang', target: 'Albert Einstein' } });
  expect(await validatePair('rendang', 'Rendang', load)).toEqual({ ok: false, reason: 'same' });
  expect(await validatePair('Xyzzy', 'Einstein', load)).toEqual({ ok: false, reason: 'start-missing' });
  expect(await validatePair('rendang', 'Xyzzy', load)).toEqual({ ok: false, reason: 'target-missing' });
  expect(await validatePair('rendang', 'Einstein', async () => { throw new ArticleError('network'); })).toEqual({ ok: false, reason: 'unreachable' });
});
```

- [ ] **Step 2: Tulis uji alur yang gagal**

```ts
test('host sets rounds one by one; guests see the plan but not a custom pair', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await host.getByLabel(t.settings.roundCount).selectOption('2');
  await host.getByLabel(t.settings.perRound).check();
  await round(host, 1).getByLabel(t.settings.difficulty).selectOption('easy');
  await round(host, 1).getByLabel(t.settings.timer).selectOption('60');
  await round(host, 2).getByLabel(t.settings.difficulty).selectOption('professional');
  await round(host, 2).getByRole('button', { name: t.settings.choosePair }).click();
  await host.getByLabel(t.settings.startArticle).fill('alf');
  await host.getByRole('option', { name: 'Alfa' }).click();
  await host.getByLabel(t.settings.targetArticle).fill('zet');
  await host.getByRole('option', { name: 'Zeta' }).click();
  await host.getByRole('button', { name: t.settings.usePair }).click();
  await expect(round(host, 2)).toContainText('Alfa → Zeta');
  for (const text of ['Easy', '1:00', t.settings.randomPair]) await expect(round(guest, 1)).toContainText(text);
  for (const text of ['Professional', '5:00', t.settings.hostPair]) await expect(round(guest, 2)).toContainText(text);
  await expect(guest.getByTestId('settings')).not.toContainText('Zeta');
  await expect(guest.getByLabel(t.settings.roundCount)).toBeDisabled();
  // ronde 1: timer mulai dari 1:00; ronde 2: awal Alfa, tujuan Zeta, tanpa tombol Kembali
});
test('an invalid custom pair is rejected with a message', async ({ browser }) => { /* awal = tujuan → t.settings.pairSame; judul yang tidak ada → t.settings.pairMissing; pasangan tidak tersimpan */ });
test('host can change an unplayed round between rounds', async ({ browser }) => { /* di hasil ronde 1: ubah kesulitan ronde 2 menjadi hard → pembukaan ronde 2 menampilkan Hard; pemilih mode tidak ada */ });
test('round count offers 1 to 10 and the timer 19 values', async ({ browser }) => { /* jumlah <option> */ });
```

- [ ] **Step 3: Jalankan, pastikan gagal**

Run: `npm test -- packages/client/src/state && npm run test:e2e -- --trace off e2e/settings.spec.ts` · Expected: FAIL.

- [ ] **Step 4: Implementasikan**

Panel pengaturan (`data-testid="settings"`): pemilih mode (hanya di lobi), jumlah ronde, "Sama untuk semua ronde" / "Atur per ronde", tabel ronde (kesulitan, timer dengan pilihan pertama "Ikut kesulitan (m:ss)", artikel). Tiap perubahan host langsung dikirim sebagai `host:settings` dengan pengaturan lengkap. Bukan host: tampilan yang sama, semua kendali mati. `PairPicker`: dua kotak pencarian (`searchTitles`, jeda 300 ms, `role="listbox"`), lalu `validatePair`; hanya tersedia dalam mode "Atur per ronde". Di `RoundResult` host mendapat panel yang sama untuk ronde yang belum dimainkan.

- [ ] **Step 5: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck && npm run test:e2e -- --trace off` · Expected: lulus.

- [ ] **Step 6: Commit**

```bash
git add packages/client e2e && git commit -m "feat(client): add round settings and host-made rounds"
```

### Task 12: Mode presenter — mesin dan server

**Files:**
- Modify: `packages/shared/src/engine/session.ts`, `round.ts`, `view.ts`, `packages/shared/src/protocol/messages.ts`, `packages/server/src/transport/socket.ts`
- Test: `packages/shared/src/engine/presenter.test.ts`, `packages/server/src/app.test.ts`

**Interfaces:**
- Consumes: Task 2–6.
- Produces:
  - `setPresenter(state, actorId: PlayerId, on: boolean, rng: Rng): EngineResult`
  - Pesan `'host:presenter': z.object({ on: z.boolean() })`

- [ ] **Step 1: Tulis uji yang gagal**

```ts
it('only the host can become the presenter, and only outside a round', () => {
  const s = lobby(['A', 'B']);
  expect(ok(setPresenter(s, 'a', true, seqRng())).state.players[0]).toMatchObject({ role: 'presenter', team: null, watching: false });
  expect(setPresenter(s, 'b', true, seqRng())).toEqual({ ok: false, reason: 'not-host' });
  expect(setPresenter(playing(['A', 'B']), 'a', true, seqRng())).toEqual({ ok: false, reason: 'wrong-phase' });
  const between = ok(endRoundNow(playing(['A', 'B']), 'a', NOW)).state;
  expect(setPresenter(between, 'a', true, seqRng()).ok).toBe(true);
});
it('the presenter is not a player: no seat, no round, no score', () => {
  let s = ok(setPresenter(lobby(['H', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7']), 'h', true, seqRng())).state;
  s = ok(addPlayer(s, { id: 'p8', name: 'P8' }, T0, seqRng())).state;
  expect(addPlayer(s, { id: 'p9', name: 'P9' }, T0, seqRng())).toEqual({ ok: false, reason: 'room-full' });
  expect(setPresenter(s, 'h', false, seqRng())).toEqual({ ok: false, reason: 'room-full' });
  s = ok(startRound(s, 'h', PAIR, T0, seqRng())).state;
  expect(s.round!.participants).not.toContain('h');
});
it('a round with a presenter host ends when every player has arrived', () => {
  let s = ok(setPresenter(lobby(['H', 'A', 'B']), 'h', true, seqRng())).state;
  s = tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
  s = link(link(s, 'a', 'Epsilon'), 'b', 'Epsilon');
  expect(s.history[0]).toMatchObject({ endedBy: 'complete', points: { a: 2, b: 1 } });
  expect(standings(s).map((r) => r.playerId)).toEqual(['a', 'b']);
  expect(startRound(s, 'h', { start: 'Beta', target: 'Zeta' }, NOW, seqRng()).ok).toBe(true);
});
it('the presenter receives exactly what a spectator without a team receives', () => {
  let s = ok(setPresenter(lobby(['H', 'A', 'B', 'W']), 'h', true, seqRng())).state;
  s = ok(setWatching(s, 'h', 'w', true)).state;
  s = link(tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS), 'a', 'Beta');
  expect(selectView(s, 'h', NOW).round).toEqual(selectView(s, 'w', NOW).round);
  expect(JSON.stringify(selectView(s, 'h', NOW).round)).not.toContain('Beta');
});
it('a presenter gone for 20 s is removed and the room gets a new host', () => {
  let s = ok(setPresenter(lobby(['H', 'A', 'B']), 'h', true, seqRng())).state;
  s = tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
  s = tick(setConnected(s, 'h', false, NOW), NOW + 20_000);
  expect([s.hostId, s.players.map((p) => p.id)]).toEqual(['a', ['a', 'b']]);
});
// app.test.ts
it('host:presenter switches the host device to the presenter view', async () => { /* ack ok; view.you.role === 'presenter'; tamu melihat players[0].role === 'presenter'; host:start dari presenter diterima */ });
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `npm test -- packages/shared/src/engine/presenter.test.ts packages/server` · Expected: FAIL.

- [ ] **Step 3: Implementasikan**

`setPresenter` sah di `lobby`, `round-result`, `final`. `on: false` → `role: 'player'` bila kursi masih ada. `tick`: presenter yang terputus `>= GRACE_MS` dihapus dari `players` di fase apa pun, setelah host dipindah. `selectView` untuk presenter: `you.role: 'presenter'`, `you.participating: false`, `round.me: null`, papan seperti penonton tanpa tim.

- [ ] **Step 4: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck` · Expected: lulus.

- [ ] **Step 5: Commit**

```bash
git add packages/shared packages/server && git commit -m "feat(engine): add presenter role for the host"
```

### Task 13: Mode presenter — layar dan kode QR

**Files:**
- Create: `packages/client/src/components/QrCode.tsx`, `src/presenter/PresenterScreen.tsx`, `src/presenter/PresenterLobby.tsx`, `src/presenter/PresenterBoard.tsx`
- Modify: `packages/client/src/App.tsx`, `src/screens/Lobby.tsx`, `src/screens/RoundResult.tsx`, `src/text/id.ts`
- Test: `packages/client/src/components/qr.test.ts`, `e2e/presenter.spec.ts`

**Interfaces:**
- Consumes: `inviteUrl` (Task 9), `host:presenter` (Task 12), panel pengaturan (Task 11).
- Produces:
  - `qrMatrix(text: string): boolean[][]` (memakai `qrcode-generator`, koreksi galat `M`; hanya modul, tanpa tepi kosong; `QrCode` yang menambah tepi 4 modul)
  - `QrCode` props: `{ url: string; size: number }` → SVG dengan `data-invite-url={url}`
  - `PresenterScreen` props: `{ view: ClientView }`

- [ ] **Step 1: Tulis uji yang gagal**

```ts
it('qrMatrix builds a square matrix that depends on the text', () => {
  const a = qrMatrix('https://games.booster.id/play/sprint-wiki/?room=K7QM');
  expect(a.length).toBeGreaterThanOrEqual(21);
  expect(a.every((row) => row.length === a.length)).toBe(true);
  expect(a).not.toEqual(qrMatrix('https://games.booster.id/play/sprint-wiki/?room=K7QN'));
  expect([a[0][0], a[0][6], a[6][0], a[3][3], a[1][1]]).toEqual([true, true, true, true, false]); // pola penanda sudut
});

test.use({ viewport: { width: 1280, height: 720 } });
test('host runs a whole session from the presenter screen', async ({ browser }) => {
  const { pages: [screen, a, b], code, inviteUrl: inviteLink } = await threeInLobby(browser, ['Layar', 'Rani', 'Bimo']);
  await screen.getByLabel(t.lobby.presenterMode).check();
  await expect(screen.getByTestId('presenter-code')).toHaveText(code);
  await expect(screen.getByTestId('qr')).toHaveAttribute('data-invite-url', inviteLink);
  await screen.getByRole('button', { name: t.lobby.copyLink }).click();
  expect(await screen.evaluate(() => navigator.clipboard.readText())).toBe(inviteLink);
  await expect(a.getByTestId('player-count')).toHaveText('2/8');
  await screen.getByRole('button', { name: t.lobby.start }).click();
  for (let round = 1; round <= 3; round++) {
    await expect(screen.getByTestId('presenter-target')).toBeVisible();
    const target = await screen.getByTestId('presenter-target').innerText();
    await waitForPhase(a, 'playing');
    await expect(screen.getByTestId('article-title')).toHaveCount(0);
    await walkTo(a, target);
    await expect(screen.getByTestId('presenter-board')).toContainText('Rani');
    await walkTo(b, target);
    await expect(screen.getByTestId('routes')).toBeVisible();
    await screen.getByRole('button', { name: round < 3 ? t.result.next : t.result.toFinal }).click();
  }
  await expect(screen.getByTestId('standings')).toBeVisible();
  await expect(screen.getByTestId('standings')).not.toContainText('Layar');
});
test('presenter text is large enough to read across a room', async ({ browser }) => { /* font-size terhitung: kode ruang ≥ 96 px; tujuan dan timer ≥ 56 px; nama pemain ≥ 28 px; tanpa gulir mendatar di 1280×720 */ });
test('host can switch back to playing in the lobby and between rounds', async ({ browser }) => { /* centang "Ikut main" → tampilan pemain biasa; di hasil ronde → kembali presenter */ });
test('players also get the QR code in the lobby', async ({ browser }) => { /* tombol Kode QR di lobi pemain → [data-testid=qr] dengan data-invite-url yang sama */ });
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `npm test -- packages/client/src/components && npm run test:e2e -- --trace off e2e/presenter.spec.ts` · Expected: FAIL.

- [ ] **Step 3: Implementasikan**

Pasang `qrcode-generator`. `QrCode` menggambar modul sebagai `<rect>` SVG, tanpa `innerHTML`. Lobi host mendapat pilihan "Ikut main" / "Layar presenter" (`host:presenter`); `RoundResult` host juga. `App` menampilkan `PresenterScreen` bila `view.you.role === 'presenter'`. Isi per tahap mengikuti tabel "Mode presenter" di spek: lobi (kode besar, QR, tautan, daftar pemain, panel pengaturan, Mulai); pembukaan (awal, tujuan, kesulitan, hitung mundur); bermain (timer, tujuan, papan semua pemain, tombol Akhiri ronde; tanpa artikel); hasil ronde dan hasil akhir memakai komponen yang sama dengan pemain, diperbesar, dengan tombol host. Jumlah pemain di lobi (`n/8`) tidak menghitung presenter. Izin clipboard di uji diberikan lewat `context.grantPermissions`.

- [ ] **Step 4: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck && npm run test:e2e -- --trace off` · Expected: lulus.

- [ ] **Step 5: Commit**

```bash
git add packages/client e2e package.json package-lock.json
git commit -m "feat(client): add presenter screen and invite QR code"
```

### Checkpoint B (setelah Task 13) — layak dipakai di retro

- [ ] Semua pemeriksaan lulus.
- [ ] Uji manual: laptop sebagai layar presenter, dua ponsel masuk lewat pindai kode QR, satu sesi Balapan 3 ronde melawan Wikipedia asli.
- [ ] Tangkapan layar tiap layar pada 360 px dan 1280 px diperiksa terhadap "Arah visual".
- [ ] Tinjau bersama pemilik produk.

---

## Tahap 5–7: mode tim

### Task 14: Tim Lawan Waktu

**Files:**
- Modify: `packages/shared/src/engine/round.ts`, `scoring.ts`, `view.ts`, `packages/client/src/components/Board.tsx`, `src/presenter/PresenterBoard.tsx`, `src/screens/RoundResult.tsx`, `src/screens/FinalResult.tsx`, `src/text/id.ts`
- Test: `packages/shared/src/engine/tim-lawan-waktu.test.ts`, `e2e/tim-lawan-waktu.spec.ts`

**Interfaces:**
- Consumes: Task 3–4, 10, 13.
- Produces: `RoundOutcome.success` terisi; `sessionResult` cabang `tim-lawan-waktu`; `selectView` mengisi `current` (semua peserta) dan `route` (yang sudah sampai) untuk semua penonton di mode ini.

- [ ] **Step 1: Tulis uji yang gagal**

```ts
const TLW = { settings: { mode: 'tim-lawan-waktu' } } as const;
it('succeeds only when every active player arrives before the timer', () => {
  let s = link(link(playing(['A', 'B', 'C'], TLW), 'a', 'Epsilon'), 'b', 'Epsilon');
  expect(s.phase).toBe('playing');
  expect(tick(s, s.round!.endsAt!).history[0]).toMatchObject({ success: false, endedBy: 'timeout', points: {} });
  s = link(s, 'c', 'Epsilon', NOW + 1_000);
  expect(s.history[0]).toMatchObject({ success: true, endedBy: 'complete', timeLeftMs: T0 + 185_000 - (NOW + 1_000) });
});
it('a player gone past the grace period does not block success', () => {
  let s = setConnected(playing(['A', 'B', 'C'], TLW), 'c', false, NOW);
  s = link(link(tick(s, NOW + 20_000), 'a', 'Epsilon', NOW + 20_001), 'b', 'Epsilon', NOW + 20_002);
  expect(s.history[0].success).toBe(true);
});
it('a room where everyone left never succeeds', () => {
  let s = playing(['A', 'B'], TLW);
  s = tick(setConnected(setConnected(s, 'a', false, NOW), 'b', false, NOW), NOW + 20_000);
  expect(s.history[0]).toMatchObject({ success: false, endedBy: 'timeout' });
});
it('everyone sees every current article, and the routes of those who arrived', () => {
  let s = link(link(playing(['A', 'B', 'C'], TLW), 'b', 'Beta'), 'c', 'Epsilon');
  s = ok(addPlayer(s, { id: 'd', name: 'D' }, NOW, seqRng())).state;
  for (const viewer of ['a', 'd']) {
    const board = selectView(s, viewer, NOW).round!.board;
    expect(board.find((r) => r.playerId === 'b')).toMatchObject({ current: 'Beta', route: null });
    expect(board.find((r) => r.playerId === 'c')).toMatchObject({ current: 'Epsilon', route: ['Alfa', 'Epsilon'], arrived: true });
  }
});
it('session result counts successful rounds and adds up the time left', () => {
  expect(sessionResult(threeRounds([true, false, true]))).toEqual({ mode: 'tim-lawan-waktu', successes: 2, rounds: 3, timeLeftMs: expect.any(Number) });
});

test('a team of two completes three rounds together', async ({ browser }) => {
  /* mode Tim Lawan Waktu; ronde 1: host sampai → papan tamu menampilkan rute host (Alfa › … › tujuan) dan artikel yang sedang dibuka tamu tampil di papan host; tamu sampai → "Berhasil";
     ronde 2: host Akhiri ronde → "Belum berhasil"; ronde 3 berhasil → hasil akhir "Berhasil 2 dari 3 ronde" dan total sisa waktu */
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `npm test -- packages/shared/src/engine/tim-lawan-waktu.test.ts && npm run test:e2e -- --trace off e2e/tim-lawan-waktu.spec.ts` · Expected: FAIL.

- [ ] **Step 3: Implementasikan**

Syarat akhir ronde sama dengan Balapan; `success = endedBy === 'complete'`. Papan (pemain dan presenter) menampilkan artikel yang sedang dibuka tiap pemain dan rute yang sudah sampai. Hasil ronde: "Berhasil" atau "Belum berhasil", sisa waktu. Hasil akhir: `t.final.coopResult(successes, rounds)` → "Berhasil 2 dari 3 ronde", dan total sisa waktu.

- [ ] **Step 4: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck && npm run test:e2e -- --trace off` · Expected: lulus.

- [ ] **Step 5: Commit**

```bash
git add packages/shared packages/client e2e && git commit -m "feat: add Tim Lawan Waktu mode"
```

### Task 15: Tim Lawan Tim — mesin

**Files:**
- Create: `packages/shared/src/engine/teams.ts`
- Modify: `packages/shared/src/engine/session.ts`, `round.ts`, `scoring.ts`, `view.ts`, `packages/shared/src/protocol/messages.ts`, `packages/server/src/transport/socket.ts`
- Test: `packages/shared/src/engine/tim-lawan-tim.test.ts`, `packages/server/src/app.test.ts`

**Interfaces:**
- Consumes: Task 2–4, 12.
- Produces:
  - `assignTeams(players: Player[], rng: Rng): Player[]`
  - `smallerTeam(players: Player[]): TeamId` (seri → `'a'`)
  - `setTeam(state, actorId: PlayerId, targetId: PlayerId, team: TeamId): EngineResult`
  - Pesan `'team:set': z.object({ targetId: z.string().min(1).max(64), team: z.enum(['a', 'b']) })`
  - `RoundOutcome.winner` dan `.teams` terisi; `sessionResult` cabang `tim-lawan-tim`.

- [ ] **Step 1: Tulis uji yang gagal**

```ts
const TLT = { ...defaultSettings(), mode: 'tim-lawan-tim' } as SessionSettings;
const teams = (s: SessionState, t: Record<string, TeamId>) => Object.entries(t).reduce((acc, [id, team]) => ok(setTeam(acc, acc.hostId, id, team)).state, s);
const tlt = (t: Record<string, TeamId>) => tick(ok(startRound(teams(ok(updateSettings(lobby(Object.keys(t).map((k) => k.toUpperCase())), 'a', TLT, seqRng())).state, t), 'a', PAIR, T0, seqRng())).state, T0 + INTRO_MS);

it('switching to this mode splits players into two balanced teams', () => {
  const s = ok(updateSettings(lobby(['A', 'B', 'C', 'D', 'E']), 'a', TLT, seqRng([0.3, 0.7, 0.1]))).state;
  const sizes = ['a', 'b'].map((t) => s.players.filter((p) => p.team === t).length).sort();
  expect(sizes).toEqual([2, 3]);
  expect(ok(updateSettings(s, 'a', defaultSettings(), seqRng())).state.players.every((p) => p.team === null)).toBe(true);
});
it('players move themselves in the lobby; the host moves anyone, also between rounds', () => {
  const s = ok(updateSettings(lobby(['A', 'B', 'C']), 'a', TLT, seqRng())).state;
  expect(setTeam(s, 'b', 'b', 'a').ok).toBe(true);
  expect(setTeam(s, 'b', 'c', 'a')).toEqual({ ok: false, reason: 'not-host' });
  const running = tlt({ a: 'a', b: 'b' });
  expect(setTeam(running, 'a', 'b', 'a')).toEqual({ ok: false, reason: 'wrong-phase' });
  const between = ok(endRoundNow(running, 'a', NOW)).state;
  expect(setTeam(between, 'a', 'b', 'a').ok).toBe(true);
  expect(setTeam(between, 'b', 'b', 'b')).toEqual({ ok: false, reason: 'not-host' });
});
it('a round cannot start while a team has no active player', () => {
  const s = teams(ok(updateSettings(lobby(['A', 'B']), 'a', TLT, seqRng())).state, { a: 'a', b: 'a' });
  expect(startBlockedReason(s)).toBe('team-empty');
  expect(startRound(s, 'a', PAIR, T0, seqRng())).toEqual({ ok: false, reason: 'team-empty' });
});
it('the round ends the moment one whole team has arrived, and that team wins', () => {
  let s = link(tlt({ a: 'a', b: 'a', c: 'b', d: 'b' }), 'c', 'Epsilon');
  s = link(s, 'a', 'Epsilon');
  expect(s.phase).toBe('playing');
  s = link(s, 'b', 'Epsilon');
  expect(s.history[0]).toMatchObject({ endedBy: 'complete', winner: 'a', teams: { a: 'a', b: 'a', c: 'b', d: 'b' }, points: {} });
});
it.each([
  [{ a: 'a', b: 'a', c: 'b', d: 'b', e: 'b' }, ['a', 'c', 'd'], 'b'],  // 1/2 lawan 2/3
  [{ a: 'a', b: 'a', c: 'b', d: 'b', e: 'b', f: 'b' }, ['a', 'c', 'd'], 'draw'], // 1/2 lawan 2/4
  [{ a: 'a', b: 'b' }, [], 'draw'],
] as const)('on timeout the larger arrived share wins: %j %j → %s', (t, arrivers, winner) => {
  let s = tlt(t);
  for (const id of arrivers) s = link(s, id, 'Epsilon');
  expect(tick(s, s.round!.endsAt!).history[0]).toMatchObject({ endedBy: 'timeout', winner });
});
it('players who dropped before arriving leave the denominator', () => {
  let s = link(link(tlt({ a: 'a', b: 'a', c: 'b', d: 'b', e: 'b' }), 'a', 'Epsilon'), 'c', 'Epsilon');
  s = tick(setConnected(s, 'e', false, NOW), NOW + 20_000); // B: 1 dari 2
  expect(tick(s, s.round!.endsAt!).history[0].winner).toBe('draw');
});
it('a team whose players all left without arriving never wins', () => {
  let s = tlt({ a: 'a', b: 'a', c: 'b' });
  s = tick(setConnected(setConnected(s, 'a', false, NOW), 'b', false, NOW), NOW + 20_000);
  expect(s.phase).toBe('playing');
  expect(tick(s, s.round!.endsAt!).history[0].winner).toBe('draw'); // 0 lawan 0/1
  expect(link(s, 'c', 'Epsilon', NOW + 20_001).history[0].winner).toBe('b');
});
it('the session goes to the team with more round wins; equal is a draw; no double round', () => {
  expect(sessionResult(sessionWithWinners(['a', 'b', 'a']))).toEqual({ mode: 'tim-lawan-tim', wins: { a: 2, b: 1 }, draws: 0, winner: 'a' });
  expect(sessionResult(sessionWithWinners(['a', 'b', 'draw'])).winner).toBe('draw');
});
it('a late joiner lands on the smaller team and watches', () => {
  const s = ok(addPlayer(tlt({ a: 'a', b: 'a', c: 'b' }), { id: 'd', name: 'D' }, NOW, seqRng())).state;
  expect(s.players.at(-1)).toMatchObject({ id: 'd', team: 'b' });
  expect(s.round!.participants).not.toContain('d');
});
it('team-mates share positions; opponents and team-less spectators do not', () => {
  let s = ok(setPresenter(ok(updateSettings(lobby(['H', 'A', 'B', 'C', 'D', 'W']), 'h', TLT, seqRng())).state, 'h', true, seqRng())).state;
  s = ok(setWatching(teams(s, { a: 'a', b: 'a', c: 'b', d: 'b', w: 'a' }), 'h', 'w', true)).state;
  s = tick(ok(startRound(s, 'h', PAIR, T0, seqRng())).state, T0 + INTRO_MS);
  s = link(link(link(s, 'b', 'Beta'), 'c', 'Gama'), 'd', 'Epsilon');
  const row = (viewer: string, id: string) => selectView(s, viewer, NOW).round!.board.find((r) => r.playerId === id)!;
  expect(row('a', 'b')).toMatchObject({ current: 'Beta', steps: 1 });
  expect(row('c', 'd')).toMatchObject({ current: 'Epsilon', route: ['Alfa', 'Epsilon'], arrived: true });
  expect(row('w', 'b')).toMatchObject({ current: 'Beta' });
  for (const viewer of ['a', 'w', 'h']) {
    expect(row(viewer, 'c')).toMatchObject({ current: null, route: null, steps: 1 });
    expect(row(viewer, 'd')).toMatchObject({ current: null, route: null, arrived: true });
    expect(JSON.stringify(selectView(s, viewer, NOW))).not.toContain('Gama');
  }
  expect(row('h', 'b')).toMatchObject({ current: null, route: null });
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `npm test -- packages/shared/src/engine/tim-lawan-tim.test.ts` · Expected: FAIL.

- [ ] **Step 3: Implementasikan**

`updateSettings`: masuk ke mode ini → `assignTeams` (acak pemain `role: 'player'`, lalu selang-seling a/b); keluar → semua `team: null`. `addPlayer` dan `setPresenter(on: false)` di mode ini → `smallerTeam`. `setTeam`: diri sendiri hanya di `lobby` (di fase lain bukan host → `not-host`); host di `lobby`, `round-result`, `final`; selama ronde → `wrong-phase`. `startBlockedReason`: `'team-empty'` bila salah satu tim tidak punya calon peserta. Akhir ronde: tim "lengkap" bila anggotanya yang ikut ronde dan tidak `dropped` semuanya sudah sampai dan minimal satu anggota sudah sampai → tim itu menang, `complete`. Tidak ada lagi peserta aktif yang belum sampai di kedua tim tanpa ada tim lengkap → `timeout`. Saat `timeout` atau `host`: bagian tim = jumlah sampai ÷ (peserta tim − yang `dropped`); pembagi 0 → bagian 0; lebih besar menang, sama → `'draw'`. Daftarkan `team:set` di server.

- [ ] **Step 4: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck` · Expected: lulus.

- [ ] **Step 5: Commit**

```bash
git add packages/shared packages/server && git commit -m "feat(engine): add Tim Lawan Tim mode"
```

### Task 16: Tim Lawan Tim — layar

**Files:**
- Create: `packages/client/src/screens/lobby/TeamColumns.tsx`
- Modify: `packages/client/src/screens/Lobby.tsx`, `src/components/Board.tsx`, `src/presenter/PresenterLobby.tsx`, `src/presenter/PresenterBoard.tsx`, `src/screens/RoundResult.tsx`, `src/screens/FinalResult.tsx`, `src/text/id.ts`
- Test: `e2e/tim-lawan-tim.spec.ts`

**Interfaces:**
- Consumes: `team:set`, `startBlocked`, `PlayerView.team` (Task 15).
- Produces: `TeamColumns` props `{ view: ClientView; onSetTeam(targetId: PlayerId, team: TeamId): void }`.

- [ ] **Step 1: Tulis uji alur yang gagal**

```ts
test('two teams play three rounds; the first complete team takes each round', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await host.getByRole('radio', { name: t.mode.timLawanTim }).check();
  // Rani dan Bimo masing-masing muncul di tepat satu kolom tim
  // tamu pindah ke tim host → Mulai mati dengan alasan t.blocked.teamEmpty; tamu pindah lagi → Mulai hidup
  // ronde 1: host sampai → ronde langsung berakhir untuk keduanya; hasil: tim host menang
  // selama ronde: papan tamu menampilkan langkah host tetapi bukan artikelnya
  // ronde 2: tamu sampai dulu → timnya menang; ronde 3: host Akhiri ronde tanpa ada yang sampai → Seri
  // hasil akhir: 1–1 dengan satu seri → t.final.draw
});
test('host moves a player between rounds', async ({ browser }) => { /* tiga pemain; di hasil ronde host memindah pemain ketiga; pembukaan ronde berikut menampilkan susunan baru */ });
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `npm run test:e2e -- --trace off e2e/tim-lawan-tim.spec.ts` · Expected: FAIL.

- [ ] **Step 3: Implementasikan**

Lobi di mode ini: dua kolom (`data-testid="team-a"`, `team-b`) berwarna `team-a` dan `team-b` (ditambah label teks "Tim A" dan "Tim B", warna bukan satu-satunya pembeda), tombol "Pindah tim" untuk diri sendiri, kendali pindah untuk host di tiap baris. Papan dikelompokkan per tim; rekan setim menampilkan artikel dan rute, lawan hanya langkah dan status. Hasil ronde: tim pemenang atau Seri, rute semua pemain per tim, skor tim sementara. Hasil akhir: skor tim, pemenang atau Seri. Presenter: kolom tim di lobi, papan per tim. `RoundResult` host mendapat kendali pindah tim; tombol "Ronde berikutnya" mati dengan alasan `t.blocked.teamEmpty` selama `view.startBlocked`, sedangkan "Akhiri sesi" tetap hidup.

- [ ] **Step 4: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck && npm run test:e2e -- --trace off` · Expected: lulus.

- [ ] **Step 5: Commit**

```bash
git add packages/client e2e && git commit -m "feat(client): add Tim Lawan Tim screens"
```

### Task 17: Estafet — mesin

**Files:**
- Create: `packages/shared/src/engine/relay.ts`
- Modify: `packages/shared/src/engine/round.ts`, `scoring.ts`, `view.ts`, `packages/shared/src/protocol/messages.ts`, `packages/server/src/transport/socket.ts`
- Test: `packages/shared/src/engine/estafet.test.ts`, `packages/server/src/app.test.ts`

**Interfaces:**
- Consumes: Task 2–4.
- Produces:
  - `suggest(state, playerId: PlayerId, title: string): EngineResult`
  - Pesan `'relay:suggest': z.object({ title: titleSchema })`
  - `RoundState.relay`, `RoundView.relay`, `RoundOutcome.relayRoute` dan `.success` terisi; `sessionResult` cabang `estafet`; `SessionState.relayOrder` terisi.

- [ ] **Step 1: Tulis uji yang gagal**

```ts
const EST = { settings: { mode: 'estafet', turnSec: 20 } } as const;
const START = T0 + INTRO_MS;
const holder = (s: SessionState) => s.round!.relay!.turnOrder[s.round!.relay!.turnIndex];

it('the turn order is shuffled once per session; the opener shifts by one each round', () => {
  let s = playing(['A', 'B', 'C'], EST);
  const order = s.relayOrder;
  expect([...order].sort()).toEqual(['a', 'b', 'c']);
  expect(s.round!.relay!.turnOrder).toEqual(order);
  s = nextRound(s);
  expect(s.relayOrder).toEqual(order);
  expect(s.round!.relay!.turnOrder).toEqual([order[1], order[2], order[0]]);
  s = nextRound(ok(addPlayer(s, { id: 'd', name: 'D' }, NOW, seqRng())).state);
  expect(s.relayOrder).toEqual([...order, 'd']);
  expect(s.round!.relay!.turnOrder[0]).toBe(order[2]);
});
it('only the player whose turn it is can move; then the turn passes', () => {
  const s = playing(['A', 'B'], EST);
  const [first, second] = s.round!.relay!.turnOrder;
  expect(s.round!.relay!.turnEndsAt).toBe(START + 20_000 + 2_000);
  expect(applyMove(s, second, { via: 'link', toTitle: 'Beta' }, NOW)).toEqual({ ok: false, reason: 'not-your-turn' });
  const moved = ok(applyMove(s, first, { via: 'link', toTitle: 'Beta' }, NOW)).state;
  expect(moved.round!.relay).toMatchObject({ traveler: { route: ['Alfa', 'Beta'] }, turnEndsAt: NOW + 22_000 });
  expect(holder(moved)).toBe(second);
});
it('a turn that runs out passes on without a step', () => {
  const s = playing(['A', 'B'], EST);
  const next = tick(s, START + 22_000);
  expect(holder(next)).toBe(s.round!.relay!.turnOrder[1]);
  expect(next.round!.relay).toMatchObject({ traveler: { route: ['Alfa'] }, turnEndsAt: START + 42_000 });
});
it('others suggest one article each; suggestions clear when the team moves', () => {
  let s = playing(['A', 'B', 'C'], EST);
  const [h, x, y] = s.round!.relay!.turnOrder;
  s = ok(suggest(ok(suggest(ok(suggest(s, x, 'Beta')).state, x, 'Gama')).state, y, 'Beta')).state;
  expect(s.round!.relay!.suggestions).toEqual({ [x]: 'Gama', [y]: 'Beta' });
  expect(suggest(s, h, 'Beta')).toEqual({ ok: false, reason: 'own-turn' });
  expect(suggest(s, 'zzz', 'Beta')).toEqual({ ok: false, reason: 'inactive' });
  expect(tick(s, START + 22_000).round!.relay!.suggestions).toEqual({ [x]: 'Gama', [y]: 'Beta' });
  expect(ok(applyMove(s, h, { via: 'link', toTitle: 'Gama' }, NOW)).state.round!.relay!.suggestions).toEqual({});
});
it('disconnected and dropped players are skipped', () => {
  let s = playing(['A', 'B', 'C'], EST);
  const [h, x, y] = s.round!.relay!.turnOrder;
  s = setConnected(s, x, false, NOW);
  expect(holder(ok(applyMove(s, h, { via: 'link', toTitle: 'Beta' }, NOW)).state)).toBe(y);
  expect(holder(tick(setConnected(s, h, false, NOW), NOW + 250))).toBe(y);
});
it('reaching the target succeeds; the timer fails the round; an empty room fails it', () => {
  let s = playing(['A'], EST);
  for (const title of ['Beta', 'Delta']) s = ok(applyMove(s, 'a', { via: 'link', toTitle: title }, NOW)).state;
  const done = ok(applyMove(s, 'a', { via: 'link', toTitle: 'Epsilon' }, NOW)).state;
  expect(done.history[0]).toMatchObject({ success: true, endedBy: 'complete', relayRoute: { route: ['Alfa', 'Beta', 'Delta', 'Epsilon'], steps: 3, arrived: true }, routes: {} });
  expect(tick(s, s.round!.endsAt!).history[0]).toMatchObject({ success: false, endedBy: 'timeout' });
  expect(tick(setConnected(s, 'a', false, NOW), NOW + 20_000).history[0]).toMatchObject({ success: false, endedBy: 'timeout' });
});
it('Back is a turn like any other, and unavailable on Professional', () => {
  let s = playing(['A', 'B'], EST);
  s = ok(applyMove(s, holder(s), { via: 'link', toTitle: 'Beta' }, NOW)).state;
  s = ok(applyMove(s, holder(s), { via: 'back' }, NOW)).state;
  expect(s.round!.relay!.traveler).toMatchObject({ route: ['Alfa', 'Beta', 'Alfa'], trail: ['Alfa'] });
  let pro = playing(['A'], { settings: { mode: 'estafet', roundCount: 1, rounds: [{ difficulty: 'professional', timerSec: null, pair: null }] } });
  pro = ok(applyMove(pro, 'a', { via: 'link', toTitle: 'Beta' }, NOW)).state;
  expect(applyMove(pro, 'a', { via: 'back' }, NOW)).toEqual({ ok: false, reason: 'back-disabled' });
});
it('uses the Estafet default timers', () => {
  expect(playing(['A'], EST).round!.timerSec).toBe(300);
});
it('everyone receives the shared position, turn and suggestions', () => {
  let s = ok(addPlayer(playing(['A', 'B'], EST), { id: 'w', name: 'W' }, NOW, seqRng())).state;
  const [h, x] = s.round!.relay!.turnOrder;
  s = ok(suggest(s, x, 'Beta')).state;
  for (const viewer of [h, x, 'w']) {
    expect(selectView(s, viewer, NOW).round).toMatchObject({ me: null, board: [], relay: { current: 'Alfa', route: ['Alfa'], steps: 0, turnPlayerId: h, suggestions: [{ playerId: x, title: 'Beta' }] } });
  }
});
it('session result counts successes and total team steps', () => {
  expect(sessionResult(estafetSession([{ steps: 3, success: true }, { steps: 5, success: false }]))).toEqual({ mode: 'estafet', successes: 1, rounds: 2, totalSteps: 8 });
});
```

`nextRound(s)` adalah pembantu lokal: `endRoundNow` → `startRound` dengan pasangan baru → `tick` melewati pembukaan.

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `npm test -- packages/shared/src/engine/estafet.test.ts` · Expected: FAIL.

- [ ] **Step 3: Implementasikan**

`startRound` di mode ini: bila `relayOrder` kosong, acak peserta (Fisher–Yates dengan `rng`); peserta yang belum ada di `relayOrder` ditambahkan di ujung menurut `joinedAt`; `turnOrder` = `relayOrder` diputar sebanyak `round.index % relayOrder.length`, disaring ke peserta ronde; `travelers` kosong. Saat `tick` membawa fase ke `playing`: `turnEndsAt = startedAt + turnSec * 1000 + RELAY_LOAD_BUFFER_MS`. Yang boleh memegang giliran: peserta, bukan `dropped`, `disconnectedAt === null`. Pindah giliran = pemain berikutnya di `turnOrder` yang boleh. Setelah langkah: `turnEndsAt = now + turnSec * 1000 + RELAY_LOAD_BUFFER_MS`, saran dikosongkan. Di `tick` (fase `playing`): pemegang giliran yang tidak lagi boleh → pindah giliran bila ada yang boleh; `now >= turnEndsAt` → pindah giliran, `turnEndsAt += turnSec * 1000`; semua peserta `dropped` → `timeout`. Akhir ronde: posisi tim sama dengan tujuan → `complete`, `success: true`. `playAgain` dan pergantian mode mengosongkan `relayOrder`. Daftarkan `relay:suggest` di server.

- [ ] **Step 4: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck` · Expected: lulus.

- [ ] **Step 5: Commit**

```bash
git add packages/shared packages/server && git commit -m "feat(engine): add Estafet mode with turns and suggestions"
```

### Task 18: Estafet — layar

**Files:**
- Create: `packages/client/src/components/RelayPanel.tsx`
- Modify: `packages/client/src/screens/Playing.tsx`, `src/presenter/PresenterScreen.tsx`, `src/screens/lobby/SettingsPanel.tsx`, `src/screens/RoundResult.tsx`, `src/screens/FinalResult.tsx`, `src/text/id.ts`
- Test: `e2e/estafet.spec.ts`

**Interfaces:**
- Consumes: `RelayView`, `relay:suggest` (Task 17), `navigator.show` (Task 10).
- Produces: `RelayPanel` props `{ relay: RelayView; players: PlayerView[]; youId: PlayerId; clockOffsetMs: number; onPick(title: string): void }`.

- [ ] **Step 1: Tulis uji alur yang gagal**

```ts
test('a team of two relays through three rounds', async ({ browser }) => {
  const [host, guest] = await twoPlayersInLobby(browser);
  await host.getByRole('radio', { name: t.mode.estafet }).check();
  await host.getByLabel(t.settings.turnSec).selectOption('10');
  await host.getByRole('button', { name: t.lobby.start }).click();
  await waitForPhase(host, 'playing');
  const [holder, other] = await byTurn(host, guest);            // siapa yang melihat t.relay.yourTurn
  await expect(other.getByTestId('turn')).toContainText(await nameOf(holder));
  const next = await nextHop(holder);                           // tautan pertama di pathBetween(artikel, tujuan)
  await other.getByRole('link', { name: next }).click();        // bukan giliran → saran
  await expect(other.getByTestId('steps')).toHaveText('0');
  for (const text of [next, await nameOf(other)]) await expect(holder.getByTestId('suggestions')).toContainText(text);
  await holder.getByTestId('suggestions').getByRole('button', { name: next }).click();
  for (const page of [holder, other]) {
    await expect(page.getByTestId('article-title')).toHaveText(next);
    await expect(page.getByTestId('steps')).toHaveText('1');
    await expect(page.getByTestId('suggestions')).toBeEmpty();
  }
  await expect(other.getByText(t.relay.yourTurn)).toBeVisible();
  await relayTo(host, guest);                                   // bergantian sampai tujuan
  for (const page of [host, guest]) await expect(page.getByText(t.result.success)).toBeVisible();
  // ronde 2: pembuka adalah pemain yang satunya; biarkan satu giliran habis (tunggu ≤ 14 dtk) → giliran pindah, langkah tetap
  // ronde 3 → hasil akhir "Berhasil … dari 3 ronde" dan total langkah
});
test('the presenter shows the shared article, whose turn it is and the suggestions', async ({ browser }) => { /* 1280×720: [data-testid=article-title], [data-testid=turn] dengan nama dan sisa detik, [data-testid=suggestions] */ });
test('a click that lands after the turn ended is explained, not applied', async ({ browser }) => { /* tahan jawaban tiruan Wikipedia sampai giliran habis → pesan t.relay.turnOver, langkah tetap */ });
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `npm run test:e2e -- --trace off e2e/estafet.spec.ts` · Expected: FAIL.

- [ ] **Step 3: Implementasikan**

Di mode ini `Playing` menampilkan artikel `relay.current` untuk semua orang (`navigator.show` setiap kali berubah), remah roti dari `relay.trail`, langkah tim, dan `RelayPanel`: siapa yang bergiliran dan sisa waktunya (`data-testid="turn"`), urutan giliran, daftar saran (`suggestions`: judul dan nama pengusul; untuk pemegang giliran berupa tombol yang memanggil `follow`). Klik tautan: pemegang giliran → `navigator.follow`; peserta lain → `relay:suggest` dan tautan itu ditandai "saranmu"; bukan peserta → tidak terjadi apa-apa. Kembali hanya untuk pemegang giliran. Langkah yang ditolak `not-your-turn` → pesan `t.relay.turnOver`. Panel pengaturan menampilkan "Waktu per giliran" hanya di mode ini. Hasil ronde: Berhasil atau Belum berhasil, rute tim, langkah. Hasil akhir: jumlah ronde berhasil dan total langkah. Presenter: artikel bersama di kiri, giliran dan saran di kanan.

- [ ] **Step 4: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck && npm run test:e2e -- --trace off` · Expected: lulus.

- [ ] **Step 5: Commit**

```bash
git add packages/client e2e && git commit -m "feat(client): add Estafet screens"
```

### Checkpoint C (setelah Task 18)

- [ ] Semua pemeriksaan lulus; keempat mode punya uji alur 3 ronde.
- [ ] Uji manual tiap mode tim dengan minimal tiga perangkat melawan Wikipedia asli.
- [ ] Tangkapan layar tiap layar pada 360 px dan 1280 px diperiksa terhadap "Arah visual".
- [ ] Tinjau bersama pemilik produk.

---

## Tahap 8: ketahanan dan penutup

### Task 19: Muat ulang, ponsel, dan keadaan gagal

**Files:**
- Modify: `packages/client/src/screens/Playing.tsx`, `src/article/ArticleView.tsx`, `src/styles.css`, `src/App.tsx`, `src/text/id.ts`
- Test: `e2e/resilience.spec.ts`

**Interfaces:**
- Consumes: semua layar.
- Produces: tidak ada antarmuka baru.

- [ ] **Step 1: Tulis uji alur yang gagal**

```ts
test('reloading mid-round restores article, trail, steps and time', async ({ browser }) => {
  const [host, guest] = await inRound(browser, 'balapan');
  await guest.getByRole('link', { name: 'Beta', exact: true }).click();
  await guest.getByRole('link', { name: 'Delta' }).click();
  await guest.reload();
  await expect(guest.getByTestId('article-title')).toHaveText('Delta');
  await expect(guest.getByTestId('steps')).toHaveText('2');
  await expect(guest.getByTestId('trail')).toHaveText(/Alfa.*Beta.*Delta/);
  expect(Math.abs(seconds(await guest.getByTestId('timer').innerText()) - seconds(await host.getByTestId('timer').innerText()))).toBeLessThanOrEqual(2);
  await expect(host.getByTestId('board')).toContainText('Bimo');
});
test('reloading restores the shared article in Estafet and team views in the team modes', async ({ browser }) => { /* tiap mode: muat ulang → layar yang sama */ });
test.describe('360 px phone', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('home, lobby, play and results fit without sideways scrolling', async ({ browser }) => {
    /* di tiap layar: document.documentElement.scrollWidth <= 360;
       di layar bermain setelah menggulir ke bawah artikel Alfa (yang memuat tabel 1.200 px):
       [data-testid=target], [timer], [steps] tetap di dalam viewport; tautan bisa diklik */
  });
});
test('a second tab with the same player takes over, and the first says so', async ({ browser }) => { /* halaman kedua di konteks yang sama dengan sessionStorage disalin → halaman pertama menampilkan t.notice.replaced */ });
test('when the room disappears mid-game the player is told and sent home', async ({ browser }) => { /* tiruan: server membalas room-not-found pada pesan berikutnya (mulai ulang webServer tidak perlu; pakai rute uji soket atau hapus ruang lewat kedaluwarsa) */ });
test('links work from the keyboard', async ({ browser }) => { /* Tab ke tautan Beta, Enter → artikel Beta */ });
```

Uji "room disappears": bila tidak ada cara bersih memicunya dari Playwright tanpa menambah kode khusus uji di server, pindahkan ke uji integrasi server (`sweep` lalu pesan berikutnya dibalas `not-in-room`) dan uji store klien (ack `not-in-room` → beranda dengan pesan). Jangan menambah titik masuk khusus uji di server.

- [ ] **Step 2: Jalankan, catat yang gagal**

Run: `npm run test:e2e -- --trace off e2e/resilience.spec.ts` · Expected: sebagian gagal; daftar yang gagal menjadi daftar kerja Step 3.

- [ ] **Step 3: Perbaiki sampai lulus**

Yang biasanya perlu: `.wiki-scroll { overflow-x: auto }`, `img { max-width: 100%; height: auto }`, kotak info menjadi lebar penuh di ponsel, kepala bermain `position: sticky`, papan diringkas menjadi satu baris yang bisa dibuka. Pemulihan setelah muat ulang memakai `me.trail` atau `relay.current` dari `view` pertama.

- [ ] **Step 4: Jalankan semua pemeriksaan**

Run: `npm test && npm run lint && npm run typecheck && npm run test:e2e -- --trace off` · Expected: lulus.

- [ ] **Step 5: Commit**

```bash
git add packages e2e && git commit -m "fix(client): survive reloads, small screens and lost rooms"
```

### Task 20: Dokumen dan verifikasi akhir

**Files:**
- Create: `docs/adr/0001-browser-mengambil-artikel.md`, `docs/adr/0002-mesin-aturan-murni-dan-tick.md`, `docs/adr/0003-kesulitan-dari-tautan-masuk.md`
- Modify: `README.md`, `CLAUDE.md` (bagian Patterns bila contoh berubah), `SPEC.md` (status)

**Interfaces:**
- Consumes: semuanya.
- Produces: dokumen pemasangan untuk pemilik produk.

- [ ] **Step 1: Tulis README**

Isi: apa game ini; cara menjalankan untuk pengembangan; semua perintah; cara memasang (`npm ci && npm run build`, lalu `PORT=… BASE_PATH=/play/sprint-wiki/ API_CONTACT=https://booster.id npm start`; proxy di depan harus meneruskan `/play/sprint-wiki/` termasuk peningkatan WebSocket untuk `/play/sprint-wiki/socket.io`; periksa `GET /play/sprint-wiki/health`); entri arsip yang diusulkan spek; cara memperbarui daftar pasangan (`npm run pools:build`) dan meninjau `data/seed-articles.json`; atribusi Wikipedia.

- [ ] **Step 2: Tulis tiga ADR**

Masing-masing: konteks, keputusan, alternatif yang ditolak (dari tabel "Pendekatan yang dipertimbangkan" dan "Tingkat kesulitan" di spek, serta K4 di rencana ini), akibat.

- [ ] **Step 3: Verifikasi 18 kriteria keberhasilan**

Jalankan `npm test && npm run lint && npm run typecheck && npm run test:e2e -- --trace off` dan catat keluarannya. Untuk tiap kriteria di `SPEC.md`, tunjuk uji yang membuktikannya (tabel "Cakupan spek" di bawah). Kriteria tanpa uji yang lulus berarti tugas belum selesai.

- [ ] **Step 4: Periksa teks antarmuka**

Run: `make text-inspect FILE=packages/client/src/text/id.ts` · Expected: tidak ada karakter tersembunyi. Baca seluruh `id.ts` sekali lagi terhadap aturan "Teks" di "Arah visual"; perbaiki yang berbunyi seperti templat.

- [ ] **Step 5: Uji manual melawan Wikipedia asli**

`BASE_PATH=/play/sprint-wiki/ npm start` setelah build; satu laptop sebagai presenter, dua ponsel masuk lewat pindai QR; mainkan satu ronde di tiap mode dan satu ronde Professional. Catat apa pun yang canggung (artikel yang tampil rusak, pasangan yang terlalu mudah atau mustahil) sebagai temuan untuk pemilik produk.

- [ ] **Step 6: Perbarui status spek dan commit**

Baris status `SPEC.md` menjadi "Status: dibangun; lihat tasks/plan.md."

```bash
git add README.md CLAUDE.md SPEC.md docs && git commit -m "docs: add install guide and architecture decisions"
```

### Checkpoint D (akhir)

- [ ] 18 kriteria keberhasilan terbukti.
- [ ] `data/seed-articles.json` ditinjau pemilik produk.
- [ ] Pemilik produk memutuskan cara menggabung cabang dan kapan push.

---

## Cakupan spek

| Kriteria spek | Tugas dan uji |
|---|---|
| 1. Sesi 3 ronde di tiap mode | 10, 14, 16, 18 (uji alur) |
| 2. Masuk dalam dua tindakan | 9 |
| 3. Poin Balapan 4,3,2,0 dan 8,6,4,0 | 3 |
| 4. Tim Lawan Waktu | 14 |
| 5. Estafet | 17, 18 |
| 6. Tim Lawan Tim | 15, 16 |
| 7. Kerahasiaan `selectView` | 4, 12, 15; lewat jaringan di 6 |
| 8. Daftar pasangan, Professional | 7 (data), 3 (`back-disabled`) |
| 9. Timer ±1 detik | 3, 6 |
| 10. Ronde kustom | 4 (zod), 11 |
| 11. Penggolongan tautan | 8, 10 |
| 12. Pembersihan HTML | 8, 10 |
| 13. Muat ulang | 6 (resume), 19 |
| 14. Ponsel 360 px | 19 |
| 15. Atribusi | 10 |
| 16. Mode presenter | 12, 13, 18 |
| 17. Kode QR | 13 |
| 18. Semua pemeriksaan lulus | tiap tugas, 20 |

Aturan lain: masa tenggang dan pindah host (3, 6); menonton dan masuk terlambat (2, 3, 4, 9); ruang penuh (2, 5); kedaluwarsa ruang (5); host mengakhiri ronde dan sesi (3, 10); gagal memuat dan coba lagi (8, 10); kontrak deployment (5, 6, 9, 20).

## Risiko

| Risiko | Akibat | Penanganan |
|---|---|---|
| API Wikipedia membatasi permintaan dari mesin pembangun (teramati: HTTP 429 walau berjeda 4 detik) | `npm run pools:build` lambat atau gagal | Skrip berjeda, mundur bertahap, dan menyimpan tembolok sehingga bisa dilanjutkan. Bila tetap ditolak, pemilik produk menjalankannya dari mesinnya sendiri (Task 7 Step 6). |
| HTML artikel asli lebih beragam daripada contoh | Artikel tampil janggal | Uji dengan satu artikel asli tersimpan (Task 8) dan uji manual di Checkpoint A–C. |
| Parameter `generator=links` belum pernah dicoba | Pemeriksaan "tidak bertaut langsung" keliru | Task 7 Step 4 mewajibkan cek ke dokumentasi; uji data memeriksa hasil akhirnya. |
| Proxy di depan server tidak meneruskan WebSocket di bawah jalur dasar | Game tidak tersambung di produksi | README memuat syaratnya; Socket.IO tetap bisa jatuh ke long-polling. |
| Versi Chromium bawaan lingkungan berbeda dengan `@playwright/test` yang dipasang | Uji alur tidak bisa jalan | `PLAYWRIGHT_CHROMIUM_EXECUTABLE` di konfigurasi (Task 9). |

## Pertanyaan terbuka

1. Mode presenter: perangkat host dalam mode presenter tidak ikut bermain (spek, butir 10). Rencana ini mengikuti itu.
2. Nama "Wiki Sprint" belum diperiksa terhadap produk lain.
