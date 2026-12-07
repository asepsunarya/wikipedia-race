# ADR-0006: Tayangan ulang perjalanan direkam server dan diminta saat dibutuhkan

## Status

Diterima. Berlaku di kode sekarang.

## Konteks

Setelah ronde, layar presenter memutar ulang rute semua pemain sebagai deretan
judul. Kami ingin host bisa memilih satu pemain dan memutar ulang seluruh
rondenya: tiap artikel yang ia buka, digulir seperti ia menggulirnya, dengan
tautan yang ia klik ditandai, seperti menonton langsung (ADR-0005) tetapi
sesudah ronde selesai.

Hasil ronde hanya menyimpan urutan judul (`RouteRecord.route`). Ia tidak
menyimpan kapan tiap langkah dibuat, apakah langkah itu Kembali, atau di mana
pemain membaca. Empat hal perlu diputuskan: siapa yang merekam, berapa banyak
yang disimpan, bagaimana rekaman sampai ke layar presenter, dan seberapa cepat
ia diputar.

## Keputusan

1. **Server yang merekam, di samping keadaan ruang.** Tiap ruang punya satu
   `JourneyLog` di objek ruangnya (`RoomStore`), di luar `SessionState`. Mesin
   aturan tetap murni dan tidak berubah; rekaman tidak ikut di `selectView`.
2. **Yang direkam, per pemain, untuk ronde yang sedang dimainkan:**
   - waktu tiap langkah yang diterima mesin, dalam milidetik sejak ronde
     mulai, dan apakah langkah itu Kembali. Judulnya tidak disimpan lagi:
     saat diminta, waktu itu dipasangkan dengan `RouteRecord.route`;
   - posisi baca `{ step, block, offset }` dari `watch:scroll` dengan waktunya,
     ada penonton atau tidak. Posisi direkam setelah batas laju 8 pesan per
     detik, setelah pengirim terbukti sedang berjalan (`isRacing`), dan
     setelah lolos skema; yang `step`-nya bukan jumlah langkah pengirim saat
     itu dibuang, jadi posisi tidak bisa ditempelkan ke artikel lain.
     Estafet dan Estafet antar-tim tidak direkam: tidak ada artikel milik satu
     pemain di sana.
3. **Batas.** Paling banyak 1.500 posisi per pemain per ronde; sisanya
   dibuang (pada empat posisi per detik itu lebih dari enam menit menggulir
   tanpa henti). Langkah sudah dibatasi mesin (300 per ronde). Posisi disimpan
   sebagai empat bilangan bulat 32-bit dalam larik yang tumbuh sesuai isi
   (offset dalam perseribu), jadi satu pemain paling banyak memakan sekitar
   24 kB dan satu ruang penuh sekitar 200 kB. Hanya ronde terakhir yang
   disimpan: rekaman dikosongkan begitu ruang masuk tahap selain bermain dan
   hasil ronde (ronde berikutnya, hasil akhir, kembali ke lobi), dan hilang
   bersama ruangnya.
4. **Diminta dengan pesan berjawab, bukan lewat `view`.** Pesan baru
   `replay:journey { playerId }` dijawab
   `{ ok: true, journey: { steps: [{ title, atMs, back? }], positions: [{ step, atMs, block, offset }] } }`.
   `view` dikirim ke semua orang tiap ada perubahan; rekaman bisa puluhan
   kilobyte dan hanya dibutuhkan satu layar, sekali, kalau host menekan
   tombolnya.
5. **Siapa yang boleh meminta.** Hanya di tahap hasil ronde, saat semua rute
   sudah terbuka untuk seisi ruangan; karena itu anggota mana pun dari ruang
   itu boleh meminta, tidak hanya host. Di tahap lain jawabannya
   `wrong-phase`; untuk pemain yang tidak punya rute di ronde itu
   `unknown-player`; dari soket tanpa kursi `not-in-room`. Ruang dan peminta
   selalu diambil dari kursi soket, jadi ruang lain tidak bisa ditanyakan.
6. **Batas laju.** Pesan ini divalidasi zod dan ikut dihitung dalam jatah 20
   pesan per detik per soket. Karena jawabannya jauh lebih besar dari jawaban
   lain, ada batas tambahan di dalam jatah itu: 2 permintaan per detik per
   soket; kelebihannya dijawab `rate-limited`.
7. **Browser presenter memuat artikelnya sendiri** lewat cache dan navigator
   yang sama (ADR-0001), dan menampilkannya dengan panel yang sama dengan
   menonton langsung (`WatchPane`): jangkar, penandaan tautan, dan pemasangan
   ulang jangkar saat gambar dimuat tidak disalin. Bedanya hanya sumber
   posisinya: jadwal, bukan pemain.
8. **Jadwal putar adalah fungsi murni** (`journeySchedule`): rekaman masuk,
   daftar kejadian berwaktu keluar (buka artikel, gulir, tandai tautan,
   selesai).
   - Di dalam tiap artikel, jeda tanpa gerakan (antara buka, posisi-posisi,
     dan klik) dipotong menjadi paling lama 600 ms.
   - Lalu waktu baca semua artikel dibagi satu faktor ≥ 1, yang terkecil
     yang membuat seluruh tayangan paling lama 30 detik. Tidak pernah lebih
     lambat dari aslinya.
   - Tiap artikel tampil minimal 1.200 ms; 700 ms terakhirnya tautan yang
     diklik ditandai, dan tanda itu tidak ikut dipercepat. Kalau waktu
     minimal semua artikel saja sudah melebihi 30 detik, faktornya adalah
     yang membuat tiap artikel pas di waktu minimalnya, dan tayangan
     berlangsung selama jumlah waktu minimal itu.
   - Langkah Kembali membuka artikel sebelumnya tanpa tanda. Artikel tanpa
     posisi terekam tampil dari atas selama waktu minimalnya.
   - Jam tayangan berhenti selama artikel yang baru dibuka belum selesai
     dimuat; artikel berikutnya diambil lebih dulu selama artikel sekarang
     tampil.

## Akibat

- Tidak ada yang bocor selama ronde: rekaman tidak pernah dikirim sebelum
  tahap hasil ronde, saat rute setiap pemain memang sudah dibagikan ke seisi
  ruangan. Yang baru terbuka sesudah ronde hanyalah waktu langkah dan posisi
  baca.
- Layar presenter kini bisa menampilkan isi artikel seorang pemain, tetapi
  hanya sesudah ronde. Selama ronde aturannya tidak berubah.
- Memori terbatas dan dilepas cepat: batas per pemain kali 8 pemain kali
  jumlah ruang, hanya untuk ronde terakhir. Pemain yang jujur jauh di bawah
  batas, karena klien hanya mengirim posisi saat jangkar berubah.
- Rekaman tidak bertahan saat server dimulai ulang, sama seperti ruangnya.
- Posisi yang dibuang batas laju atau batas 1.500 tidak direkam; tayangan
  hanya kurang halus di bagian itu. Pemain yang tidak pernah mengirim posisi
  (sambungan buruk, tab di latar belakang) tetap bisa ditayangkan: artikelnya
  tampil dari atas.
- Klien tidak tahu sebelum meminta apakah ada posisi yang terekam, jadi tombol
  "Tonton perjalanan" muncul untuk setiap pemain yang melangkah.
- Seperti menonton langsung, tautan yang diklik dicari dari judul: tautan
  lewat pengalihan tidak ditandai dan artikel berikutnya langsung dibuka.
  Berbeda dari menonton langsung, Kembali di sini diketahui pasti.
- Satu jawaban paling besar sekitar 100 kB. Dengan batas 2 per detik, satu
  soket paling banyak menarik sekitar 200 kB per detik; soket yang tidak
  membaca tetap ditutup oleh batas antrean yang sudah ada.
