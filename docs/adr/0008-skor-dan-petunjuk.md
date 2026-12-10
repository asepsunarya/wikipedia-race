# ADR-0008: Skor Balapan dari langkah, waktu, dan petunjuk; petunjuk dicari di browser pemain

## Status

Diterima. Berlaku di kode sekarang, kecuali jangkauan dan batas waktu
pencarian petunjuk di butir 4, yang diubah ADR-0015 (tiga langkah, 8 detik,
permintaan bersamaan).

## Konteks

Skor Balapan sebelumnya hanya urutan sampai: dengan N pemain, yang pertama
mendapat N poin, dan seterusnya. Pemilik produk meminta skor ratusan yang
dibangun dari tiga hal (jumlah langkah, waktu, pemakaian petunjuk) dan sebuah
fitur petunjuk: sekali per ronde, satu tautan di artikel yang sedang dibuka
yang membawa pemain lebih dekat ke tujuan.

Tiga hal perlu diputuskan: rumus dan pembulatannya, di mana tautan petunjuk
dicari, dan apa yang dicatat server.

## Keputusan

1. **Rumus.** Untuk pemain yang sampai: bagian langkah 500 × (langkah paling
   sedikit di antara yang sampai ÷ langkah sendiri), bagian waktu 500 × (sisa
   waktu saat sampai ÷ lama ronde), potongan 150 bila memakai petunjuk; skor =
   maks(50, jumlahnya), dibulatkan ke kelipatan 10, lalu ×2 di ronde terakhir.
   Yang tidak sampai mendapat 0. Fungsinya murni: `balapanScores` di
   `packages/shared/src/engine/scoring.ts`, dipanggil saat ronde ditutup
   dengan waktu sampai (`Traveler.arrivedAt`) yang sudah dicatat mesin dari
   argumen `now`. Klasemen, pemecah seri, dan hasil sesi tidak berubah.
2. **Pembulatan rincian.** Hasil ronde membawa `scores[pemain] = { steps,
time, penalty, total, tookMs }`, `multiplier`, dan `hinted`; `points` tetap
   skor setelah pengali. Supaya angka di layar pas jumlahnya: `steps` adalah
   bagian langkah dibulatkan ke 10; `time` adalah jumlah kedua bagian yang
   dibulatkan ke 10 (minimal 50) dikurangi `steps`; `penalty` adalah yang
   benar-benar dipotong (150, atau kurang bila batas minimal 50 menahannya).
   `steps + time − penalty = total` selalu berlaku, dan `total` selalu sama
   dengan rumus butir 1, karena 150 dan 50 kelipatan 10. Akibatnya `time` bisa
   berbeda sampai 10 dari bagian waktu yang dibulatkan sendiri, dan pada skor
   yang terangkat ke 50 ikut memuat angkatan itu.
3. **Petunjuk dicari di browser pemain, bukan di server.** Server game tidak
   punya jalur keluar ke Wikipedia sama sekali: ADR-0001 menaruh semua
   panggilan Wikipedia di browser, kebijakan CSP hanya mengizinkan browser ke
   `id.wikipedia.org`, kontrak deployment tidak meminta jaringan keluar, dan
   uji alur meniru Wikipedia di browser (`context.route`). Mencari di server
   berarti menambah klien HTTP, konfigurasi alamat API, Wikipedia tiruan kedua
   untuk uji, dan izin jaringan keluar di host produksi. Selain itu hanya
   browser yang tahu tautan mana yang benar-benar bisa diklik: daftar itu
   hasil pembersihan dan penggolongan tautan (`prepareArticle`), dan petunjuk
   diambil dari daftar itu juga (`followableTitles`), sehingga petunjuk tidak
   mungkin menunjuk tautan yang tidak tampil.
4. **Algoritme** (`packages/client/src/article/hint.ts`): (a) bila tujuan ada
   di antara tautan artikel, itulah petunjuknya, tanpa permintaan jaringan;
   (b) bila tidak, tautan diperiksa dari atas dalam kelompok 50 judul lewat
   `prop=links&pltitles=<tujuan>` (`linkingTo` di `api.ts`), sampai dua tautan
   ditemukan atau 300 tautan diperiksa; yang dipilih tautan paling awal yang
   bukan artikel asal pemain, dan artikel asal hanya bila tidak ada yang lain.
   `prop=links` juga menghitung tautan di kotak navigasi, daftar rujukan, dan
   blok tersembunyi, yang dibuang pembaca (`prepare.ts`). Karena itu tiap
   calon dibuka lewat tembolok artikel pembaca dan hanya diterima bila tujuan
   ada di `followableTitles` artikel itu; paling banyak 3 artikel dibuka per
   pencarian, dan bila tidak ada yang lolos jawabannya "tidak ada";
   (c) selain itu "tidak ada". Batas waktu 3 detik untuk seluruh pencarian.
   Dua calon pertama diingat per (artikel, tujuan) di memori halaman, paling
   banyak 50 entri; kegagalan tidak diingat. Bentuk `linkshere` tidak dipakai
   karena tujuan Easy punya ribuan sampai ratusan ribu tautan masuk, sedangkan
   pertanyaan "judul-judul ini, mana yang menautkan ke tujuan" terbatas oleh
   jumlah tautan artikel yang dibuka. Daftar pasangan tidak menyimpan rute,
   jadi langkah "pakai rute yang sudah dihitung" tidak ada.
5. **Server hanya mencatat pemakaian.** Urutannya: browser mencari dulu; bila
   ada tautan, browser mengirim `hint:request { round, step }`; baru setelah
   server menerima, tautan ditampilkan. Mesin (`takeHint`) menolak di luar
   Balapan atau bila host mematikan petunjuk (`hint-disabled`), bagi yang
   tidak ikut, terputus, atau sudah sampai, dan bila sudah dipakai
   (`hint-used`); ronde atau langkah yang sudah lewat ditolak sebagai
   `stale-move`. Pemakaian disimpan di `RoundState.hinted` dan tampil sebagai
   `hinted` di baris papan dan di hasil ronde. Karena pencarian mendahului pencatatan, "tidak ada", gagal, dan kehabisan
   waktu tidak memakai jatah. Selama pencarian dan permintaan berjalan, layar
   mengabaikan klik tautan dan Kembali; permintaan hanya dikirim, dan tautan
   hanya ditampilkan, bila pemain masih di artikel dan langkah yang sama.
   Jawaban `hint-used` (jawaban pertama hilang) tetap menampilkan tautan yang
   ditemukan, dan begitu papan mencatat petunjuk terpakai, tautan yang sudah
   ditemukan ditampilkan walau jawabannya tidak pernah tiba.
   Judul petunjuk tidak pernah dikirim ke server, jadi tidak bisa bocor ke
   pemain lain.
6. **Pengaturan.** `settings.hints` (bawaan `true`, juga untuk pengaturan lama
   tanpa nilai ini). Nilainya disimpan apa adanya di mode lain dan hanya
   berlaku di Balapan.

## Konsekuensi

- Server tidak bisa membuktikan bahwa browser menampilkan petunjuk hanya
  setelah membayar. Browser yang diubah bisa menjalankan pencarian tanpa
  mengirim `hint:request`. Ini setara dengan yang sudah diterima spek: server
  tidak memeriksa klik, dan siapa pun bisa bertanya ke Wikipedia sendiri.
- Tautan yang judulnya pengalihan ke tujuan tidak dikenali sebagai tautan
  langsung: HTML artikel hanya membawa judul tautan, bukan judul kanoniknya.
- Bila lebih dari tiga calon pertama hanya menautkan ke tujuan dari blok yang
  dibuang, jawabannya "tidak ada" walau calon keempat mungkin lolos.
- Petunjuk hanya melihat satu lompatan ke depan. Dari artikel yang jauh dari
  tujuan jawabannya sering "tidak ada"; jatahnya tetap utuh dan bisa dicoba
  lagi dari artikel lain.
- Tanda di artikel disimpan di layar itu saja. Setelah halaman dimuat ulang
  tombol tetap "Petunjuk terpakai", tetapi tandanya tidak muncul lagi.
- Skor bergantung pada jam server saat langkah terakhir diterima, jadi uji
  alur memeriksa rentang dan penjumlahan, bukan angka pasti; angka pasti diuji
  di mesin aturan dengan waktu sebagai argumen.
- Bagian langkah membandingkan dengan pemain lain yang sampai, bukan dengan
  rute terpendek sebenarnya, yang tetap tidak dihitung (non-goal).
