# ADR-0003: Kesulitan diukur dari tautan masuk ke artikel tujuan, pasangan disiapkan sebelum rilis

## Status

Diterima. Berlaku di kode sekarang.

## Konteks

Game punya empat tingkat kesulitan: Easy, Medium, Hard, Professional. Ia perlu
cara mengukur seberapa sulit sebuah pasangan artikel awal dan tujuan, dan cara
memilih pasangan untuk pilihan "acak" yang pantas untuk suasana kantor dan tidak
selesai dalam satu klik.

## Keputusan

- Kesulitan sebuah pasangan ditentukan oleh jumlah artikel lain yang
  menautkan ke artikel tujuan. Makin sedikit tautan masuk, makin sulit
  dicapai. Ambangnya ada di `INBOUND_BANDS`
  (`packages/shared/src/engine/defaults.ts`):

  | Kesulitan    | Tautan masuk     | Aturan tambahan                                                   |
  | ------------ | ---------------- | ----------------------------------------------------------------- |
  | Easy         | 2.000 atau lebih |                                                                   |
  | Medium       | 300 sampai 1.999 |                                                                   |
  | Hard         | 50 sampai 299    |                                                                   |
  | Professional | 50 sampai 299    | Awal dan tujuan dari kelompok topik berbeda; tanpa tombol Kembali |

- Pasangan tidak diacak saat bermain. `npm run pools:build`
  (`scripts/build-pools.ts`) membaca `data/seed-articles.json`, yaitu daftar
  judul yang dikurasi tangan dan diberi kelompok topik, memeriksanya lewat API
  Wikipedia, dan menulis `packages/server/data/pools.json` yang ikut di-commit.
- Skrip memeriksa: artikel ada, bukan halaman disambiguasi, judul sudah baku,
  jumlah tautan masuk sesuai ambang, dan artikel awal tidak menautkan langsung
  ke tujuan. Skrip tidak menulis `pools.json` bila ada kesulitan dengan kurang
  dari 30 pasangan.
- Di server, `pickPair` memilih pasangan yang belum terpakai di sesi itu, dan
  mulai dari awal bila semua pasangan satu kesulitan sudah terpakai.
- Professional memakai ambang yang sama dengan Hard. Bedanya: kelompok topik
  awal dan tujuan berbeda, dan mesin menolak langkah Kembali (`backAllowed`
  salah, jawaban `back-disabled`).

## Alternatif yang ditolak

| Pendekatan                                                 | Alasan ditolak                                                                                                                                                                        |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mengukur kesulitan dari jarak terpendek antara dua artikel | Menghitung rute terpendek adalah non-goal di spek, dan mahal (graf tautan Wikipedia besar).                                                                                           |
| Memilih pasangan acak dari seluruh Wikipedia saat bermain  | Tidak ada jaminan artikelnya pantas untuk suasana kantor, bukan halaman disambiguasi, atau bukan tautan langsung. Mengandalkan Wikipedia saat bermain juga menambah satu titik gagal. |

## Akibat

- Pasangan yang ada sudah diperiksa, jadi ronde tidak macet karena artikel
  hilang dan tidak ada ronde satu klik.
- Isi `data/seed-articles.json` menentukan semua yang akan muncul, jadi pemilik
  produk perlu meninjaunya sebelum rilis. Sampai sekarang belum ditinjau.
- Jumlah tautan masuk bisa berubah seiring waktu. Daftar perlu disusun ulang
  dengan `npm run pools:build` sesekali.
- Menyusun ulang daftar memanggil Wikipedia asli dan bisa kena pembatasan
  kecepatan. Skrip berjeda, mundur bertahap, dan menyimpan tembolok untuk
  dilanjutkan.
- Tidak ada jaminan sebuah pasangan bisa diselesaikan dalam waktunya. Timer yang
  mengakhiri ronde.
- Ambang adalah titik awal dan bisa disetel setelah uji main; mengubahnya
  berarti mengubah `INBOUND_BANDS` dan menyusun ulang `pools.json`.
