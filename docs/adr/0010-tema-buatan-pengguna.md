# ADR-0010: Tema buatan pengguna disimpan di SQLite, terbuka untuk umum, dan pasangannya diundi saat ronde dimulai

## Status

Diterima. Berlaku di kode sekarang. Melanjutkan ADR-0007 (tema) dan ADR-0009
(akun dan penyimpanan).

## Konteks

Tema bawaan hanya sembilan. Pemilik produk memutuskan dua hal: siapa pun yang
masuk dengan Google boleh membuat tema, dan setiap tema buatan pengguna
terbuka untuk umum, sehingga host mana pun, masuk atau tidak, bisa mencari dan
memakainya.

Tiga batasan sudah ada sebelum tugas ini. Server tidak pernah menghubungi
Wikipedia (ADR-0001): pencarian dan pemeriksaan artikel dilakukan browser.
`ThemeSource` bersifat sinkron dan mesin aturan hanya mengenal tema lewat
`ThemeLookup` (ADR-0007). Penyimpanan bersifat opsional: tanpa basis data,
game harus sama persis seperti sebelumnya (ADR-0009).

## Keputusan

1. **Model.** Migrasi kedua menambah tabel `themes`: `id` (UUID buatan
   server), `owner_user_id` (ke `users`, ikut terhapus bila akunnya dihapus),
   `name`, `description`, `articles` (larik JSON berisi judul), `created_at`,
   `updated_at`, dan `deleted_at`. Menghapus tema hanya mengisi `deleted_at`;
   baris seperti itu tidak pernah dibaca lagi oleh rute mana pun maupun oleh
   permainan. Id tema yang dilihat klien dan disimpan di pengaturan sesi
   adalah `u:<uuid>`; tema bawaan tetap `bawaan:<kelompok>`.
2. **Batas.** Nama 3 sampai 40 karakter, keterangan 0 sampai 120, 8 sampai 60
   judul, tiap judul 1 sampai 255 karakter, paling banyak 30 tema hidup per
   akun. Teks dirapikan (spasi tepi dibuang, spasi beruntun jadi satu), lalu
   karakter kendali ditolak; nama dan keterangan juga menolak karakter format
   yang tak terlihat, seperti nama pemain. Judul disimpan dalam bentuk
   `normalizeTitle`, yaitu bentuk yang dipakai permainan untuk membandingkan
   judul, dan judul ganda ditolak dalam bentuk itu. Judul yang bukan judul
   artikel biasa ditolak sebelum disimpan: yang memuat `|`, `#`, `<`, `>`,
   `[`, `]`, `{`, `}`, `../` atau karakter format, yang diawali `:` atau `/`,
   yang diawali nama ruang nama, dan yang diawali kode bahasa dua atau tiga
   huruf yang langsung disambung titik dua tanpa spasi. Daftar ruang nama
   yang dipakai sama dengan milik klien; skrip `fetch-namespaces` menulis
   keduanya dan satu tes menjaga keduanya tetap sama. Skema zod dan angkanya ada
   di `packages/shared/src/protocol/user-themes.ts`, dipakai server dan
   penyunting di klien. Batas bawah 8 membuat tema punya 56 pasangan, cukup
   untuk sesi 10 ronde tanpa pengulangan; batas atas menjaga ukuran permintaan
   dan daftar di layar ponsel.
3. **Rute.** Di bawah `{BASE_PATH}api/themes`, semuanya `no-store`:
   `GET` (daftar tema hidup, terbaru dulu, 20 per halaman, `q` untuk mencari
   nama, `mine=1` untuk tema sendiri, `cursor` untuk halaman berikutnya),
   `GET /:id` (ditambah daftar judul), `POST`, `PUT /:id`, `DELETE /:id`.
   Membaca terbuka untuk siapa saja. Menulis butuh sesi masuk dan mengikuti
   aturan keluar di ADR-0009: header `X-Wiki-Sprint: 1`, dan `Origin`, bila
   dikirim, harus milik `PUBLIC_URL`. Bila `PUBLIC_URL` tidak diisi, `Origin`
   dibandingkan dengan header `Host` permintaan itu. Mengubah hanya boleh
   pemilik; menghapus boleh pemilik atau admin. Tanpa penyimpanan semua rute
   menjawab 503.
4. **Pencarian** memakai `LIKE` dengan `%`, `_`, dan `\` di teks pencarian
   di-escape, dan nilainya selalu lewat parameter. Halaman berikutnya dicari
   dengan kunci `(created_at, id)`, bukan nomor halaman, sehingga tema yang
   dibuat atau dihapus di tengah penelusuran tidak menggeser isi halaman.
5. **Satu sumber gabungan.** `combinedThemes` memilih sumber menurut awalan
   id: `u:` ke basis data, selain itu ke tema bawaan. `list()` hanya berisi
   tema bawaan, jadi peristiwa `hello` tidak berubah; tema pengguna ditemukan
   lewat pencarian. `get` dan `pairs` tetap sinkron karena `node:sqlite`
   sinkron, dan tidak ada yang disimpan di memori: tiap pertanyaan dibaca dari
   basis data, sehingga tidak ada cache yang perlu dibatalkan saat tema diubah
   atau dihapus.
6. **Pasangan acak, bukan pasangan siap pakai.** Pasangan tema pengguna tidak
   pernah disusun sebagai daftar. `ThemeSource` punya `draw(id, terpakai,
rng)` yang opsional; `pickThemePair` menanyainya lebih dulu dan baru
   memakai `pairs` bila jawabannya tidak ada. Untuk tema pengguna `draw`
   membaca tema satu kali, lalu mengundi langsung dari daftar judul dengan
   menghitung nomor urut pasangan, sehingga kerjanya sebanding dengan jumlah
   judul ditambah jumlah pasangan yang sudah terpakai, bukan dengan jumlah
   pasangan. Aturan tanpa pengulangan sama dengan tema bawaan: pasangan baru
   dengan tujuan baru, lalu pasangan baru, lalu mulai dari awal. `pairs` untuk
   tema pengguna kosong, sama untuk semua kesulitan. Kesulitan hanya menentukan aturan dan timer ronde, dan panel
   pengaturan mengatakannya kepada host.
7. **Tema yang hilang.** `get` tidak mengenal tema yang dihapus atau yang
   isinya kurang dari 8 judul. Ronde berikutnya di ruang yang memakainya
   ditolak dengan alasan baru `theme-unavailable`, begitu juga pengaturan yang
   masih menyebut tema itu; host mendapat pesan untuk memilih tema lain, dan
   ruang tetap bisa dipakai. Ronde yang sedang berjalan tidak terpengaruh.
   Nama tema di ruang tetap salinan saat dipilih (ADR-0007).
8. **Kemampuan server diumumkan lewat `api/me`.** Jawabannya mendapat
   `themesAvailable`, benar bila ada penyimpanan, seperti `signInAvailable`.
   Tanpa itu klien tidak menampilkan tab "Buatan pengguna" di dialog tema
   maupun tombol "Tema saya". Panel pengaturan host menanyakan `api/me` sendiri,
   karena lobi yang dibuka lewat muat ulang tidak melewati beranda.
9. **Admin.** `ADMIN_EMAILS` berisi email dipisah koma. Akun yang emailnya
   (sudah diverifikasi Google saat masuk) tercantum, tanpa membedakan huruf
   besar dan kecil, boleh menghapus tema siapa pun. Admin tidak boleh mengubah
   isi tema orang lain. Penghapusan oleh admin dicatat di log
   (`theme.deleted`, `asAdmin: true`) tanpa nama dan email.

## Catatan: ikon tema

Ditambahkan bersama dialog pemilihan tema. Migrasi ketiga menambah kolom
`icon TEXT NOT NULL DEFAULT 'buku'` ke `themes`, sehingga tema yang sudah ada
mendapat ikon buku tanpa diubah satu per satu. Nilainya salah satu dari 18 id
di `THEME_ICONS` (`packages/shared/src/protocol/user-themes.ts`); gambarnya
hanya ada di klien (`components/ThemeIcon.tsx`), dan satu tes menjaga tiap id
punya gambar.

- **Masuk:** `POST` dan `PUT` menerima `icon`. Nilai di luar daftar ditolak
  (400, `shape`). Bila `icon` tidak dikirim, yang disimpan adalah `buku`,
  supaya halaman yang dimuat sebelum ikon ada masih bisa menyimpan. Akibatnya
  `PUT` dari halaman lama mengembalikan ikon tema ke buku.
- **Keluar:** daftar dan rincian tema menyertakan `icon`. Klien membaca nilai
  yang tidak dikenalnya (dari server yang lebih baru) sebagai `buku`, bukan
  menolak seluruh halaman daftar; server melakukan hal yang sama untuk nilai
  di tabel yang tidak dikenalnya.
- Daftar id hanya boleh bertambah: id yang dihapus akan membuat tema lama
  kembali ke buku.
- Warna petak ikon tidak disimpan. Klien menurunkannya dari id tema, jadi
  tema yang sama selalu berwarna sama.
- Tema bawaan tidak punya kolom ini. Klien memetakan id tema bawaan ke ikon,
  dan memakai buku untuk id yang belum dikenalnya, sehingga `hello` tidak
  berubah.
- Pengaturan ruang hanya menyimpan id dan nama tema. Panel host yang dibuka
  ulang menanyakan `GET api/themes/<id>` sekali untuk ikon tema yang sedang
  dipakai.

## Mengapa pasangan acak

Pasangan tema bawaan disaring dengan data tautan masuk dan pemeriksaan tautan
langsung, yang butuh ribuan panggilan ke Wikipedia saat disusun (ADR-0003,
ADR-0007). Untuk tema pengguna itu berarti server harus menghubungi Wikipedia
saat tema disimpan, atau browser pembuat tema mengirim hasil hitungannya,
yang tidak bisa dipercaya. Keduanya ditolak. Akibatnya ronde tema pengguna
bisa jauh lebih mudah atau lebih sulit daripada label kesulitannya, dan
artikel awal bisa menautkan langsung ke tujuan. Itu diterima: tema ini dibuat
orang untuk teman mainnya sendiri, dan host tetap bisa memilih pasangan
sendiri untuk sebuah ronde.

## Judul yang tidak bisa diperiksa server

Browser memeriksa tiap judul saat ditambahkan di penyunting: artikelnya ada,
berada di ruang nama utama, dan yang disimpan adalah judul resminya. Server
hanya memeriksa bentuk. Permintaan yang dipalsukan, atau artikel yang dihapus
dari Wikipedia setelah tema dibuat, bisa meninggalkan judul yang tidak bisa
dimuat. Ronde yang mengundinya berjalan seperti pasangan pilihan host yang
rusak hari ini: browser pemain menampilkan pesan bahwa artikel tidak
ditemukan dengan tombol "Coba lagi", tidak ada langkah yang dihitung, dan
ronde berakhir saat waktu habis atau saat host menekan "Akhiri ronde". Bila
yang rusak adalah artikel tujuan, ronde tetap bisa dimainkan tetapi tidak ada
yang bisa sampai. Ruang tidak macet, jadi tidak ada mekanisme baru. Judul di
tema juga tampil sebagai teks biasa (React meng-escape-nya), jadi judul
buatan tidak bisa menyisipkan markup.

## Keterbukaan dan moderasi

Semua tema terbuka: nama, keterangan, judul-judulnya, dan **nama depan
pemiliknya** bisa dilihat siapa saja yang membuka daftar tema, termasuk yang
tidak masuk. Nama depan itu adalah nama depan dari akun Google atau kata
pertama nama akunnya; bila keduanya kosong atau memuat `@`, yang tampil adalah
"Pengguna", karena Google mengisi nama akun dengan alamat email bila nama tidak
ada. Email tidak pernah dikirim. Tidak ada tema pribadi, tidak ada
pelaporan, tidak ada penyaringan kata. Satu-satunya moderasi adalah
penghapusan oleh admin lewat `DELETE api/themes/<id>`; belum ada tombol admin
di antarmuka. Laju dibatasi di memori: penulisan 20 per menit per akun,
semua permintaan tema 240 per menit per alamat. Seperti di ADR-0009, di
belakang proxy batas per alamat berlaku bersama untuk semua pengunjung.

## Alternatif yang ditolak

| Pendekatan                                             | Alasan ditolak                                                                                                         |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Server memeriksa judul ke Wikipedia saat tema disimpan | Server tidak pernah menghubungi Wikipedia; satu alamat server akan menanggung semua permintaan dan batas lajunya.      |
| Memuat semua tema pengguna ke memori saat mulai        | Perlu pembatalan cache di setiap penulisan; satu pembacaan SQLite per undian jauh lebih murah daripada risiko basinya. |
| Mengirim tema pengguna di peristiwa `hello`            | Daftarnya tidak terbatas dan berubah terus; `hello` dikirim ke setiap sambungan.                                       |
| Menyalin daftar judul ke sesi saat tema dipilih        | Tema yang dihapus admin akan tetap dimainkan di ruang yang sudah memilihnya.                                           |
| Tema pribadi atau tautan rahasia                       | Pemilik produk memutuskan semua tema terbuka; satu aturan lebih mudah dijelaskan dan diuji.                            |
| Menghapus baris tema                                   | Riwayat sesi menyimpan id tema; baris yang ditandai membuat id itu tetap bisa ditelusuri oleh pengelola.               |

## Akibat

- Nama depan pembuat tema menjadi terlihat umum begitu ia membuat tema.
  Sebelumnya nama akun hanya tampil di beranda miliknya sendiri.
- `LIKE` di SQLite hanya mengabaikan beda huruf besar dan kecil untuk huruf
  ASCII; nama dengan huruf beraksen harus diketik persis.
- Tiap undian ronde tema pengguna membaca satu baris dan tidak menyusun
  daftar pasangan; kerjanya dibatasi oleh 60 judul dan jumlah pasangan yang
  sudah dipakai sesi itu.
- Judul yang sah tetapi diawali dua atau tiga huruf dan titik dua tanpa spasi
  (jarang) tidak bisa dimasukkan ke tema.
- Sesi panjang di tema kecil mengulang artikel yang sama sebagai awal atau
  tujuan lebih cepat daripada tema bawaan, walaupun pasangannya belum terulang.
- Uji e2e sekarang memakai berkas basis data sementara per putaran, bukan
  `:memory:`, supaya uji bisa menaruh akun, sesi masuk, dan tema langsung di
  basis data yang dibaca server.
- Belum ada cara bagi pengguna untuk melihat siapa yang memakai temanya, dan
  belum ada antarmuka admin.
