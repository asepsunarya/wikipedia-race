# ADR-0009: Akun Google opsional dan riwayat permainan di SQLite bawaan Node

## Status

Diterima. Berlaku di kode sekarang.

## Konteks

Sampai sekarang game tidak punya basis data dan tidak punya akun: ruang hidup
di memori, pemain masuk dengan mengetik nama. Pemilik produk memutuskan tiga
hal: masuk dengan Google (akun Google mana pun), SQLite sebagai penyimpanan,
dan sesi permainan beserta riwayatnya ikut dicatat. Dua syarat menyertainya:
permainan langsung harus tetap secepat sekarang, dan semuanya harus berjalan
ketika variabel client Google belum diisi. Tema buatan pengguna menyusul di
tugas lain dan akan merujuk tabel pengguna.

## Keputusan

1. **`node:sqlite`, bukan paket npm.** Modul bawaan Node sudah memuat SQLite,
   jadi tidak ada dependensi native yang harus dikompilasi di image. Modul itu
   ada tanpa flag sejak Node.js 22.13 dan masih berstatus eksperimental di
   Node 22: saat dimuat ia mencetak satu `ExperimentalWarning`. Server memuat
   modul lewat `process.getBuiltinModule` dan membuang peringatan yang satu
   itu saja (`storage/database.ts`); peringatan lain tetap tercetak. Image
   dasar tetap `node:22-slim`. Bila modulnya tidak ada (Node lebih tua),
   server berjalan tanpa penyimpanan, seperti butir 5.
2. **Skema dan migrasi.** Satu berkas di `DATABASE_PATH`, mode WAL,
   `foreign_keys` menyala. Migrasi adalah daftar SQL di kode, hanya maju,
   dijalankan satu per satu dalam transaksi; tabel `schema_version` mencatat
   langkah terakhir. Basis data dari server yang lebih baru ditolak, tidak
   ditebak. Tabel: `users`, `auth_sessions`, `game_sessions`, `game_rounds`,
   `game_players`. `users.id` adalah UUID buatan server, bukan ID Google,
   supaya tabel lain (riwayat sekarang, tema nanti) punya kunci yang tetap.
3. **Alur authorization code di server, tanpa pustaka.** `GET auth/google`
   membuat `state` dan PKCE (`S256`), menyimpannya bersama alamat kembali di
   cookie bertanda tangan HMAC yang berumur 10 menit, lalu mengalihkan ke
   Google. `GET auth/google/callback` mencocokkan `state`, menolak `state`
   yang sudah pernah dipakai, menukar kode di titik token Google dengan
   `fetch`, lalu membaca klaim `id_token`. Tanda tangan `id_token` tidak
   diperiksa: token itu datang sebagai jawaban atas permintaan TLS server
   sendiri ke Google, yang disertai client secret, jadi tidak ada pihak lain
   yang bisa menulisnya. Yang tetap diperiksa: `aud` sama dengan client ID,
   `iss` milik Google, `exp` belum lewat, dan `email_verified` benar. Tidak
   ada skrip Google di halaman; tombolnya tautan biasa. Alamat Google bisa
   diganti lewat `AppDeps.google` hanya dari kode (dipakai uji), tidak lewat
   variabel lingkungan.
4. **Cookie sesi.** Isinya 32 byte acak; basis data hanya menyimpan SHA-256
   dari nilai itu, jadi berkas basis data yang bocor tidak bisa dipakai untuk
   masuk. `HttpOnly`, `SameSite=Lax`, `Path` sama dengan `BASE_PATH` (host
   yang sama dipakai game lain), umur 30 hari yang digulirkan paling sering
   sehari sekali. `Secure` dipasang bila `PUBLIC_URL` berskema `https`:
   server tidak memercayai `X-Forwarded-Proto` (tidak ada `trustProxy`), jadi
   skema tidak ditebak dari permintaan, dan `PUBLIC_URL` menjadi syarat masuk
   dengan Google. Keluar (`POST auth/logout`) butuh header `X-Wiki-Sprint: 1`,
   yang tidak bisa ditambahkan situs lain tanpa izin CORS, dan menolak
   `Origin` yang bukan milik `PUBLIC_URL`. Alamat kembali sesudah masuk hanya
   boleh jalur di bawah `BASE_PATH`; selain itu pemain dibawa ke beranda.
5. **Penyimpanan opsional.** Bila berkas tidak bisa dibuka, server mencatat
   satu peringatan dan berjalan tanpa akun dan tanpa riwayat. Masuk dengan
   Google hanya aktif bila client ID, client secret, `PUBLIC_URL`, dan
   penyimpanan semuanya ada; kalau tidak, rute `auth/…` menjawab 404 dan
   klien tidak menampilkan tombol. Bermain tidak pernah membutuhkan akun.
6. **Riwayat ditulis di lapisan server, sesudah keadaan berubah.** Mesin
   aturan tetap murni. `HistoryRecorder` diberi keadaan ruang setelah setiap
   perubahan (pesan pemain dan tick) dan menulis hanya ketika ada yang baru:
   baris sesi saat ronde pertama dimulai, satu baris per ronde yang selesai,
   dan hasil akhir saat sesi sampai di layar akhir. Tiap peristiwa satu
   transaksi sinkron berisi beberapa pernyataan; pada jalur biasa (tidak ada
   yang baru) biayanya satu pencarian di `Map`. Penulisan yang gagal dicatat
   sekali, sisa sesi itu tidak direkam, dan permainan tidak terpengaruh.
   "Main lagi" membuat baris sesi baru; sesi yang ditinggalkan sebelum layar
   akhir menyimpan rondenya dengan `ended_at` kosong.
7. **Foto profil tidak ditampilkan.** Alamat foto disimpan, tetapi beranda
   memakai inisial (`Avatar`) seperti daftar pemain. CSP tidak perlu
   mengizinkan `lh3.googleusercontent.com`, dan browser pemain tidak pernah
   menghubungi Google hanya karena membuka beranda.
8. **Koneksi realtime.** Saat sebuah socket tersambung, server membaca cookie
   sesi dari handshake dan mengingat pengguna itu untuk socket tersebut;
   kursi yang dibuat, dimasuki, atau dilanjutkan lewat socket itu ditautkan
   ke akunnya. Dari tautan itulah `host_user_id` dan `game_players.user_id`
   diisi.
9. **Batas permintaan.** Rute `auth/…` dibatasi 30 per menit per alamat, di
   memori. Karena server tidak memercayai header proxy, di belakang proxy
   batas itu berlaku bersama untuk semua pengunjung; pembatasan per
   pengunjung tetap tugas proxy, seperti untuk koneksi realtime.

## Apa yang disimpan, dan privasi

- **Akun:** ID akun Google (`sub`), **email**, nama, nama depan, alamat foto,
  waktu pertama dan terakhir masuk. Email disimpan untuk mengenali akun bila
  pemilik produk perlu menghubungi atau menghapusnya; tidak ditampilkan ke
  pemain lain dan tidak pernah masuk log.
- **Sesi masuk:** hash cookie, waktu dibuat, digulirkan, dan berakhir.
- **Riwayat:** kode ruang, waktu, pengaturan sesi, hasil akhir; tiap ronde
  dengan artikel awal dan tujuan, kesulitan, timer, dan hasil ronde utuh
  (rute tiap pemain atau tim, skor, urutan sampai, sebab berakhir); nama
  panggilan tiap pemain dan akunnya bila sedang masuk. Nama panggilan pemain
  yang tidak masuk ikut tersimpan: ini perubahan dari versi pertama, yang
  tidak menyimpan apa pun setelah ruang ditutup.
- **Tidak disimpan:** posisi baca di dalam artikel (rekaman gulir untuk
  menonton langsung dan tayangan ulang), alamat IP, token Google. Server
  tidak meminta dan tidak menyimpan access token atau refresh token.
- Belum ada penghapusan otomatis maupun cara bagi pengguna menghapus akunnya
  sendiri; menghapus baris `users` mengosongkan tautan di riwayat
  (`ON DELETE SET NULL`) dan menghapus sesi masuknya.

## Alternatif yang ditolak

- **`better-sqlite3`.** Matang dan cepat, tetapi dependensi native: perlu
  toolchain atau biner siap pakai yang cocok dengan image, dan menambah
  permukaan rantai pasok untuk hal yang sudah ada di Node.
- **Pustaka OAuth atau Google Identity Services di browser.** Alurnya cukup
  pendek untuk ditulis dan diuji sendiri; skrip Google di halaman berarti
  melonggarkan CSP dan memuat kode pihak ketiga di samping artikel.
- **Memeriksa tanda tangan `id_token` dengan JWKS.** Perlu mengambil dan
  menyimpan kunci Google serta kode verifikasi RSA, tanpa menambah jaminan
  pada alur ini (lihat butir 3). Harus ditinjau ulang bila suatu saat token
  diterima dari browser.
- **JWT sebagai cookie sesi.** Tidak bisa dicabut satu per satu tanpa daftar
  di server; dengan basis data yang sudah ada, baris sesi lebih sederhana.
- **Menulis riwayat secara asinkron atau lewat antrean.** Satu transaksi
  kecil per ronde selesai tidak terasa dibanding tick 250 ms; antrean
  menambah keadaan yang bisa hilang saat proses berhenti.

## Konsekuensi

- Host membutuhkan volume yang bertahan di `/data`; tanpa itu akun dan
  riwayat hilang pada setiap deploy.
- Server sekarang membuat koneksi keluar (ke `oauth2.googleapis.com`) saat
  seseorang masuk; sebelumnya ia tidak menghubungi siapa pun.
- Konfigurasi sekarang memuat dua rahasia (`GOOGLE_CLIENT_SECRET`,
  `SESSION_SECRET`).
- `node:sqlite` masih eksperimental di Node 22: API-nya bisa berubah di
  versi mayor berikutnya. Pemakaiannya terkumpul di `storage/database.ts` dan
  tiga modul yang menjalankan SQL.
- Selama sebuah ruang hidup, socket yang tersambung sebelum pengguna keluar
  tetap tertaut ke akunnya sampai tersambung ulang; klien memuat ulang
  halaman sesudah keluar.
