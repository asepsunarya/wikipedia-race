# ADR-0011: Tombol Kembali dan artikel terlarang sebagai pengaturan per ronde

## Status

Diterima. Berlaku di kode sekarang.

## Konteks

Sampai sekarang hanya kesulitan yang menentukan ada tidaknya tombol Kembali:
Professional tanpa Kembali, yang lain dengan Kembali. Host meminta dua
pengaturan tambahan per ronde: memilih sendiri boleh tidaknya Kembali, dan
melarang sampai tiga artikel (misalnya "Indonesia" yang menautkan ke hampir
semua hal) supaya ronde menuntut jalan lain.

Yang perlu diputuskan: bentuk datanya, siapa yang menegakkan, apa yang
terjadi bila larangan mengenai artikel awal atau tujuan, bagaimana pengalihan
(redirect) ditangani, dan siapa yang melihat daftar larangan.

## Keputusan

1. **Dua kolom di `RoundConfig`.** `back: 'ikut' | 'boleh' | 'tidak'` dan
   `banned: string[]` (0 sampai 3 judul dalam bentuk `normalizeTitle`).
   Keduanya mengikuti "Sama untuk semua ronde" / "Atur per ronde" seperti
   kesulitan dan timer, karena `effectiveRoundConfig` yang membacanya. Skema
   zod memberi bawaan `'ikut'` dan `[]`, jadi pengaturan dari klien lama tetap
   sah dan berperilaku seperti sebelumnya. Skema juga menolak judul keempat,
   judul yang bukan judul, dan judul ganda.
2. **Mesin yang memutuskan.** `backAllowedBy` menurunkan boleh tidaknya
   Kembali dari kesulitan dan `back`; hasilnya masuk ke `RoundState.backAllowed`
   yang sudah ada, jadi aturan Kembali lain (estafet: hanya pemegang giliran)
   tidak tersentuh. `travel` menolak langkah tautan ke judul terlarang dengan
   alasan baru `banned-article`, dibandingkan dengan `sameTitle`; karena
   Balapan, Tim Lawan Waktu, Tim Lawan Tim, Estafet, dan estafet antar-tim
   semuanya melangkah lewat `travel`, satu pemeriksaan berlaku di semua mode.
   Langkah yang ditolak tidak mengubah apa pun: tidak ada langkah, giliran
   estafet tidak berpindah. Saran estafet ke judul terlarang juga ditolak.
3. **Awal dan tujuan tidak pernah terlarang; satu aturan, dua pintu.**
   - `RoundState.banned` adalah daftar yang **berlaku**: `effectiveBans`
     membuang judul yang sama dengan awal atau tujuan pasangan ronde itu saat
     `startRound`. Ini satu-satunya tempat daftar berlaku dibuat, jadi ronde
     tidak mungkin dimulai dengan awal atau tujuan terlarang, dari mana pun
     pasangannya datang.
   - **Pasangan pilihan host:** `updateSettings` menolak pengaturan per ronde
     yang melarang awal atau tujuan pasangan ronde itu dengan alasan
     `banned-endpoint`; host membaca "Artikel awal atau tujuan tidak boleh
     dilarang." Pemilih di lobi sudah menolaknya lebih dulu dengan pesan yang
     sama. Bila ronde berbagi satu konfigurasi, pasangan tersimpan tidak
     dipakai, jadi tidak diperiksa.
   - **Pasangan acak atau dari tema:** server mengundi ulang, paling banyak
     `PAIR_DRAWS` (5) kali, sampai dapat pasangan yang awal dan tujuannya
     tidak terlarang. Bila tidak dapat, undian terakhir dipakai dan larangan
     yang mengenainya gugur untuk ronde itu lewat butir pertama. Pengaturan
     host tidak diubah; ronde berikutnya memakai daftar lengkapnya lagi.
     Undian ulang dipilih, bukan penyaringan daftar pasangan, karena sama
     untuk ketiga sumber (daftar umum, tema bawaan, tema buatan pengguna yang
     mengundi sendiri) tanpa mengubah satu pun, dan tanpa larangan undian
     pertama langsung dipakai sehingga perilaku lama tidak berubah.
4. **Pengalihan ditangani oleh judul baku.** Navigator klien memuat artikel
   dulu (`redirects=1`) dan mengirim `toTitle` dari judul artikel yang
   termuat, bukan dari teks atau alamat tautan. Pemilih larangan di lobi juga
   memuat artikelnya dan menyimpan judul baku. Jadi yang dibandingkan server
   selalu judul baku dengan judul baku, dan tautan pengalihan ke artikel
   terlarang ditolak. Layar tidak bisa mencoret tautan seperti itu sebelum
   diklik (ia hanya tahu judul di tautan), maka penolakan server ditampilkan
   sebagai pemberitahuan "Artikel itu dilarang di ronde ini." dan pemain
   tetap di artikel semula.
5. **Tampilan artikel di satu tempat.** `prepareArticle` menerima daftar
   larangan; tautan artikel yang judulnya terlarang tidak diberi
   `data-wiki-title` melainkan `data-wiki-banned`, `aria-disabled`, dan
   keterangan. `ArticleColumn`, yang dipakai semua layar yang menampilkan
   artikel, mengambil daftar dari `view` (ronde berjalan, atau hasil ronde
   terakhir untuk tayangan ulang). Pencari petunjuk membaca tautan dari hasil
   `prepareArticle` yang sama, jadi tautan terlarang tidak pernah jadi calon,
   dan calon yang ternyata mengalihkan ke artikel terlarang dilewati.
6. **Siapa melihat apa.** `RoundView.banned` (daftar berlaku) sama untuk semua
   orang di ruang sejak pembukaan ronde. Sebelum ronde dimulai, `SettingsView`
   memberi tamu `back` dan jumlah larangan, tetapi judulnya hanya untuk host,
   seperti pasangan pilihan host: larangan bisa membocorkan arah ronde.
7. **Riwayat.** `RoundOutcome` membawa `backAllowed` dan `banned` ronde itu.
   Perekam menyimpan seluruh hasil ronde sebagai JSON di kolom `outcome`,
   jadi tidak ada kolom atau migrasi baru.

## Yang sengaja tidak dibuat

- **Pemeriksaan keterjangkauan.** Larangan bisa membuat tujuan mustahil atau
  sangat sulit dicapai. Itu pilihan host; lobi hanya mengingatkan "Ronde bisa
  jadi jauh lebih sulit." Pemeriksaan pasangan pilihan host yang ada hanya
  membuktikan kedua artikel ada dan tidak menelusuri tautan, jadi tidak ada
  yang murah untuk diperluas.
- **Pemeriksaan ruang nama di server.** Server memeriksa bentuk judul, bukan
  keberadaan artikel, sama seperti pasangan pilihan host. Judul yang tidak
  ada hanya menjadi larangan yang tidak pernah kena.

## Konsekuensi

- Tautan pengalihan ke artikel terlarang tampak biasa sampai diklik; kliknya
  menghabiskan satu pemuatan artikel, bukan satu langkah.
- Artikel terlarang yang dipindahkan di Wikipedia setelah host memilihnya
  tidak lagi cocok dengan judul bakunya yang baru. Rentangnya satu sesi, jadi
  dibiarkan.
- Dengan tema kecil dan banyak larangan, lima undian bisa gagal menghindar;
  larangan itu gugur untuk ronde itu dan semua orang melihat daftar yang
  berlaku di pembukaan.
- Uji lama yang menulis `RoundConfig` atau `RoundOutcome` lengkap mendapat dua
  kolom baru di datanya.
