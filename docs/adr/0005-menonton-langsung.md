# ADR-0005: Menonton langsung meneruskan posisi baca, bukan isi artikel

## Status

Diterima. Berlaku di kode sekarang. Siapa yang menerima judul artikel diperluas
untuk penonton di ADR-0016.

## Konteks

Pemain yang sudah sampai hanya melihat papan sampai ronde selesai. Di Balapan
ia sudah menerima judul artikel yang sedang dibuka pemain lain; di mode tim,
rekan setim saling melihat judul itu sejak awal. Kami ingin layar yang
menganggur itu menonton satu pemain yang masih berjalan: artikel yang sama,
digulir ke tempat yang sama, dengan tautan yang diklik terlihat.

Tiga hal perlu diputuskan: apa yang lewat server, bagaimana posisi gulir
dinyatakan antara layar yang ukurannya berbeda, dan siapa yang menerimanya.

## Keputusan

1. **Browser penonton memuat artikelnya sendiri** lewat cache dan navigator
   yang sama dengan artikel pemain (lihat ADR-0001). Server tidak pernah
   membawa isi artikel.
2. **Satu pesan baru, `watch:scroll`, ke dua arah.** Klien pemain yang sedang
   berjalan mengirim `{ step, block, offset }`; server meneruskannya sebagai
   `{ playerId, step, block, offset }`. Pesan ini tidak punya jawaban, tidak
   masuk ke `SessionState`, dan tidak ikut di `view`. Dikirim dan diteruskan
   sebagai pesan yang boleh hilang: posisi berikutnya menggantikannya.
3. **Posisi dinyatakan sebagai jangkar, bukan piksel.** `block` adalah nomor
   urut (urutan dokumen) blok teratas yang masih terlihat di badan artikel;
   `offset` bagian blok itu yang sudah lewat di atas garis baca, 0 sampai 1.
   Lebar kolom, ukuran huruf, dan tinggi gambar berbeda di tiap layar, jadi
   piksel atau persentase halaman menunjuk kalimat yang berbeda; blok yang
   sama dengan pecahan yang sama menunjuk kalimat yang sama. Blok dihitung
   setelah pembungkus Wikipedia (`section`, `.mw-parser-output`) dibuka.
   Awal artikel (blok pertama di layar, offset 0) berarti puncak halaman.
4. **`step` mengikat posisi ke artikel.** Klien hanya melaporkan posisi saat
   artikel yang terbuka adalah artikel menurut server, dengan jumlah langkah
   dari server. Penonton mengabaikan posisi yang jumlah langkahnya bukan
   jumlah langkah pemain itu sekarang, sehingga posisi artikel lama tidak
   menggulir artikel baru.
5. **Klik tidak punya pesan sendiri.** Penonton sudah menerima judul baru
   lewat `view`. Bila artikel yang sedang ditampilkan punya tautan ke judul
   itu dan langkahnya maju satu, tautan itu ditandai 700 ms lalu artikel baru
   dibuka. Kembali (judul yang sama dengan dua langkah sebelumnya) dan judul
   tanpa tautan yang cocok langsung dibuka.
6. **Server menyaring dengan aturan `view`.** Aturan "siapa menerima judul
   artikel siapa" dipindah dari `selectView` ke fungsi murni
   `canSeeArticleOf(state, viewerId, targetId)` di `shared/engine`, dipakai
   `selectView` dan penerus `watch:scroll`. Penerus menambah dua syarat yang
   hanya mempersempit: pengirim sedang berjalan di ronde yang sedang dimainkan
   (`isRacing`), dan penerima tidak sedang berjalan sendiri.
7. **Server tidak percaya pada isi pesan.** `playerId` selalu diambil dari
   kursi soket pengirim; medan lain di luar skema dibuang zod. `step` dibatasi
   batas langkah ronde, `block` 0 sampai 20.000, `offset` 0 sampai 1. Tiap
   soket dibatasi 8 pesan per detik, terpisah dari batas 20 pesan biasa;
   kelebihannya dibuang tanpa jawaban.
8. **Rute pemain yang ditonton tidak dikirim.** Panel "Rute sejauh ini"
   disusun klien dari judul-judul yang pernah muncul di `view`-nya sendiri.

## Akibat

- Tidak ada informasi baru yang bocor: orang yang menerima posisi baca seorang
  pemain sudah menerima judul artikel pemain itu. Posisi baca sendiri hanya
  angka; tanpa judul ia tidak berarti apa-apa. Karena saringan dan `view`
  memakai fungsi yang sama, keduanya tidak bisa bergeser sendiri-sendiri.
- Beban server kecil dan terbatas: paling banyak 8 pesan kecil per detik per
  pengirim, dikalikan jumlah penonton yang berhak. Pesan yang tidak sempat
  terkirim ke penonton yang lambat dibuang, tidak diantrekan.
- Posisi hanya dikirim saat berubah. Penonton yang baru mulai menonton pemain
  yang sedang diam membaca melihat artikelnya dari atas sampai pemain itu
  menggulir lagi.
- Jangkar bergantung pada kedua layar menyusun blok yang sama. Blok yang
  disembunyikan di satu layar (tingginya nol) dilewati: penonton tetap di
  posisinya sampai jangkar berikutnya. Gambar yang baru selesai dimuat
  menggeser teks, jadi penonton memasang ulang jangkar terakhir saat tinggi
  artikel berubah.
- Tautan yang diklik ditebak dari judul. Tautan lewat pengalihan (judul
  tautan berbeda dari judul artikel yang dituju) tidak ditandai, dan Kembali
  tidak bisa dibedakan dari tautan ke artikel dua langkah sebelumnya; di kedua
  kasus artikel baru tetap dibuka, hanya tanpa tanda.
- Klien dengan sambungan polling bisa kehilangan lebih banyak posisi daripada
  klien WebSocket, karena pesan yang boleh hilang dibuang saat sambungan
  sedang tidak bisa menulis.
