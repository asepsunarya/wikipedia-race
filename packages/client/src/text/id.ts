import type { Difficulty, Mode, RejectReason } from '@wiki-sprint/shared';
import type { FailureReason } from '../state/connection';

export const t = {
  wordmark: 'WIKI SPRINT',
  home: {
    title: 'Wiki Sprint',
    nameLabel: 'Nama panggilan',
    nameHint: '1–16 karakter. Diingat di perangkat ini.',
    createHeading: 'Jadi host',
    createHint: 'Kamu jadi host: atur ronde, lalu bagikan tautan ke tim.',
    create: 'Buat ruang',
    joinHeading: 'Gabung ke ruang',
    codeLabel: 'Kode ruang',
    codeHint: '4 huruf atau angka dari host.',
    join: 'Masuk',
    inviteHeading: 'Masuk ruang',
    otherRoomHeading: 'Bukan ruang ini?',
    rulesHeading: 'Cara main',
    rules: [
      'Semua pemain mulai dari artikel Wikipedia yang sama.',
      'Pindah artikel hanya lewat tautan di dalam artikel.',
      'Sampai di artikel tujuan sebelum waktu habis.',
    ],
  },
  connecting: 'Menyambung ke ruang…',
  connection: {
    reconnecting: 'Menyambung ulang…',
    unreachable: 'Server belum bisa dihubungi. Mencoba lagi…',
  },
  replaced: {
    title: 'Sesi ini dibuka di tab lain',
    body: 'Ruangmu sekarang dipakai di tab atau perangkat lain. Lanjutkan di sini kalau mau pindah lagi.',
    takeOver: 'Lanjutkan di sini',
  },
  lobby: {
    roomLabel: 'Ruang',
    inviteLabel: 'Tautan undangan',
    copy: 'Salin tautan',
    copied: 'Tautan tersalin',
    playersHeading: 'Pemain',
    playerColumn: 'Nama',
    actionColumn: 'Aksi',
    hostTag: '(host)',
    youTag: '(kamu)',
    watchingTag: '(menonton)',
    disconnectedTag: '(terputus)',
    watch: 'Menonton',
    unwatch: 'Batal menonton',
    settingsHeading: 'Pengaturan',
    settingsHint: 'Host yang mengatur ronde.',
    mode: 'Mode',
    roundCount: 'Jumlah ronde',
    turnSec: 'Waktu per giliran',
    seconds: (n: number) => `${n} detik`,
    roundColumn: 'Ronde',
    difficultyColumn: 'Kesulitan',
    timerColumn: 'Timer',
    articleColumn: 'Artikel',
    allRounds: 'Semua',
    randomPair: 'acak',
    hostPair: 'pilihan host',
    start: 'Mulai',
    waitForHost: 'Menunggu host memulai.',
    blocked: {
      'no-players': 'Belum ada pemain yang ikut main.',
      'team-empty': 'Tiap tim perlu minimal satu pemain.',
      'wrong-phase': 'Sesi sedang berjalan.',
    } as Partial<Record<RejectReason, string>>,
  },
  modes: {
    balapan: 'Balapan',
    'tim-lawan-waktu': 'Tim Lawan Waktu',
    estafet: 'Estafet',
    'tim-lawan-tim': 'Tim Lawan Tim',
  } satisfies Record<Mode, string>,
  difficulties: {
    easy: 'Easy',
    medium: 'Medium',
    hard: 'Hard',
    professional: 'Professional',
  } satisfies Record<Difficulty, string>,
  notice: {
    roomNotFound: 'Ruang itu sudah tidak ada. Buat ruang baru atau minta tautan baru dari host.',
    roomFull: 'Ruang sudah penuh (8 pemain). Minta host membuat ruang lain.',
    seatGone: 'Kamu sudah tidak tercatat di ruang itu. Masuk lagi dengan nama dan kode ruang.',
    badName: 'Isi nama panggilan, 1–16 karakter.',
    badCode: 'Kode ruang terdiri dari 4 huruf atau angka.',
    offline: 'Koneksi ke server terputus. Tunggu tersambung lagi, lalu coba sekali lagi.',
    copyFailed: 'Tautan tidak bisa disalin otomatis. Salin dari teks di atas.',
    generic: 'Permintaan gagal. Coba lagi sebentar lagi.',
  },
};

export function noticeText(reason: FailureReason): string {
  switch (reason) {
    case 'room-not-found':
      return t.notice.roomNotFound;
    case 'offline':
      return t.notice.offline;
    case 'room-full':
      return t.notice.roomFull;
    case 'unknown-player':
    case 'not-in-room':
      return t.notice.seatGone;
    default:
      return t.notice.generic;
  }
}
