# Wiki Sprint — daftar tugas

Rincian tiap tugas (berkas, antarmuka, uji, langkah) ada di `tasks/plan.md`.
Spesifikasi: `SPEC.md`. Centang tugas setelah commit-nya dibuat.

Setiap tugas baru selesai kalau `npm test`, `npm run lint`, dan
`npm run typecheck` lulus; tugas yang menyentuh `e2e/` juga
`npm run test:e2e -- --trace off`.

## Tahap 1–2: fondasi, ruang, Balapan

- [x] **Task 1: Kerangka proyek dan normalisasi judul**
  - Diterima bila: isi `project-starter` tersalin dan `CLAUDE.md` terisi; workspace npm jalan; judul seperti `AC/DC`, `C++`, `Apa Itu?` bolak-balik dari href tanpa berubah.
  - Bukti: `npm test -- packages/shared/src/titles/titles.test.ts`
- [x] **Task 2: Mesin aturan — sesi, pemain, pengaturan**
  - Diterima bila: timer dan pengaturan bawaan sama dengan tabel spek; pemain kesembilan ditolak; hanya host yang mengubah pengaturan.
  - Bukti: `npm test -- packages/shared/src/engine`
- [x] **Task 3: Mesin aturan — ronde Balapan, timer, skor**
  - Diterima bila: poin 4, 3, 2, 0 dan 8, 6, 4, 0 di ronde terakhir; Kembali dihitung langkah dan ditolak di Professional; masa tenggang 20 detik; host pindah; ronde berakhir tepat saat timer habis.
  - Bukti: `npm test -- packages/shared/src/engine`
- [x] **Task 4: `selectView` dan protokol pesan**
  - Diterima bila: di Balapan data untuk seorang pemain tidak memuat artikel atau rute pemain lain; pasangan buatan host tersembunyi sampai pembukaan; skema zod menolak nama, kode, timer, dan pasangan yang tidak sah.
  - Bukti: `npm test -- packages/shared`
- [x] **Task 5: Server — konfigurasi, ruang, daftar pasangan**
  - Diterima bila: kode ruang 4 karakter dari abjad aman; nama kembar diberi angka; ruang dihapus setelah 30 menit; pasangan tidak diulang dalam satu ruang.
  - Bukti: `npm test -- packages/server`
- [x] **Task 6: Server — Socket.IO dan aplikasi Fastify**
  - Diterima bila: dua klien bisa membuat ruang, masuk, dan memainkan satu ronde lewat jaringan; pesan tidak sah ditolak; sambung ulang dalam masa tenggang melanjutkan pemain yang sama; `GET <BASE_PATH>health` membalas 200.
  - Bukti: `npm test -- packages/server/src/app.test.ts`, lalu `npm run build` dan `curl` ke `/health`
- [ ] **Task 7: Daftar pasangan dari Wikipedia**
  - Diterima bila: `packages/server/data/pools.json` berisi minimal 30 pasangan per kesulitan yang memenuhi ambang, tidak bertaut langsung, dan (Professional) beda kelompok topik.
  - Bukti: `npm run pools:build`, `npm test -- packages/server/src/pools`
- [ ] **Task 8: Klien — modul artikel**
  - Diterima bila: skrip dan atribut event terbuang; tautan luar, merah, dan bukan artikel tidak bisa diklik; permintaan yang ditolak 429 diulang dengan jeda 1, 2, 4 detik.
  - Bukti: `npm test -- packages/client`
- [ ] **Task 9: Klien — kerangka aplikasi, beranda, lobi**
  - Diterima bila: tamu masuk dari tautan undangan dalam dua tindakan; tautan ke ruang yang sudah tidak ada memberi pesan jelas; muat ulang di lobi tidak membuat pemain ganda.
  - Bukti: `npm run test:e2e -- --trace off e2e/lobby.spec.ts`
- [ ] **Task 10: Klien — layar bermain dan hasil**
  - Diterima bila: dua pemain menyelesaikan sesi Balapan 3 ronde dari lobi sampai hasil akhir; klik ganda hanya satu langkah; gagal memuat tidak menambah langkah; atribusi tampil.
  - Bukti: `npm run test:e2e -- --trace off e2e/balapan.spec.ts`, lalu satu ronde manual melawan Wikipedia asli

### Checkpoint A

- [ ] Semua pemeriksaan lulus
- [ ] Sesi Balapan 3 ronde berjalan di dua browser melawan Wikipedia asli
- [ ] Ditinjau pemilik produk

## Tahap 3–4: pengaturan, presenter

- [ ] **Task 11: Pengaturan ronde dan ronde buatan host**
  - Diterima bila: host menyetel 1–10 ronde, kesulitan dan timer per ronde, dan pasangan sendiri lewat pencarian judul; pasangan tidak sah ditolak dengan pesan; tamu tidak melihat pasangan buatan host.
  - Bukti: `npm run test:e2e -- --trace off e2e/settings.spec.ts`
- [ ] **Task 12: Mode presenter — mesin dan server**
  - Diterima bila: layar presenter tidak dihitung pemain, tidak menghalangi ronde, dan menerima data yang sama dengan penonton tanpa tim.
  - Bukti: `npm test -- packages/shared/src/engine/presenter.test.ts packages/server`
- [ ] **Task 13: Mode presenter — layar dan kode QR**
  - Diterima bila: satu sesi penuh dijalankan dari layar presenter 1280×720; kode QR memuat tautan yang sama dengan tombol Salin tautan.
  - Bukti: `npm run test:e2e -- --trace off e2e/presenter.spec.ts`

### Checkpoint B — layak dipakai di retro

- [ ] Semua pemeriksaan lulus
- [ ] Uji manual: laptop sebagai layar presenter, dua ponsel masuk lewat kode QR
- [ ] Ditinjau pemilik produk

## Tahap 5–7: mode tim

- [ ] **Task 14: Tim Lawan Waktu**
  - Diterima bila: ronde berhasil hanya jika semua pemain aktif sampai; pemain yang putus melewati masa tenggang tidak menghalangi; semua orang melihat artikel yang sedang dibuka tiap pemain.
  - Bukti: `npm test -- packages/shared/src/engine/tim-lawan-waktu.test.ts`, `npm run test:e2e -- --trace off e2e/tim-lawan-waktu.spec.ts`
- [ ] **Task 15: Tim Lawan Tim — mesin**
  - Diterima bila: ronde berakhir saat satu tim lengkap sampai; saat timer habis bagian anggota yang sampai menentukan pemenang, sama berarti seri; posisi lawan tidak pernah terkirim.
  - Bukti: `npm test -- packages/shared/src/engine/tim-lawan-tim.test.ts`
- [ ] **Task 16: Tim Lawan Tim — layar**
  - Diterima bila: dua tim memainkan 3 ronde; pemain pindah tim di lobi; ronde tidak bisa dimulai selama ada tim kosong.
  - Bukti: `npm run test:e2e -- --trace off e2e/tim-lawan-tim.spec.ts`
- [ ] **Task 17: Estafet — mesin**
  - Diterima bila: langkah dari pemain yang bukan gilirannya ditolak; giliran yang habis berpindah tanpa langkah; urutan giliran tetap sepanjang sesi dan pembuka bergeser tiap ronde; saran terhapus saat posisi pindah.
  - Bukti: `npm test -- packages/shared/src/engine/estafet.test.ts`
- [ ] **Task 18: Estafet — layar**
  - Diterima bila: tim berdua menyelesaikan 3 ronde bergiliran; saran tampil pada pemain yang bergiliran dan bisa diklik; layar presenter menampilkan artikel bersama.
  - Bukti: `npm run test:e2e -- --trace off e2e/estafet.spec.ts`

### Checkpoint C

- [ ] Semua pemeriksaan lulus; keempat mode punya uji alur 3 ronde
- [ ] Uji manual tiap mode tim dengan minimal tiga perangkat
- [ ] Ditinjau pemilik produk

## Tahap 8: ketahanan dan penutup

- [ ] **Task 19: Muat ulang, ponsel, dan keadaan gagal**
  - Diterima bila: muat ulang di tengah ronde mengembalikan artikel, rute, langkah, dan sisa waktu; pada lebar 360 px tidak ada gulir ke samping dan tujuan, timer, serta langkah selalu terlihat.
  - Bukti: `npm run test:e2e -- --trace off e2e/resilience.spec.ts`
- [ ] **Task 20: Dokumen dan verifikasi akhir**
  - Diterima bila: README memuat cara memasang di `/play/sprint-wiki/`; tiga ADR tertulis; 18 kriteria keberhasilan di `SPEC.md` masing-masing punya uji yang lulus.
  - Bukti: `npm test && npm run lint && npm run typecheck && npm run test:e2e -- --trace off`

### Checkpoint D

- [ ] 18 kriteria keberhasilan terbukti
- [ ] `data/seed-articles.json` ditinjau pemilik produk
- [ ] Pemilik produk memutuskan cara menggabung cabang dan kapan push
