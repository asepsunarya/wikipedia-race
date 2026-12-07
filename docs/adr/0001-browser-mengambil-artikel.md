# ADR-0001: Browser pemain mengambil artikel, server hanya mengurus ruang

## Status

Diterima. Berlaku di kode sekarang.

## Konteks

Wiki Sprint dimainkan 2 sampai 8 orang yang berbagi satu ruang dan satu
sesi. Isi artikel datang dari Wikipedia bahasa Indonesia. Pertanyaannya: siapa
yang mengambil artikel itu, browser pemain atau server game?

Mode Tim Lawan Waktu, Estafet, dan Tim Lawan Tim butuh keadaan bersama (giliran,
waktu, siapa sudah sampai), jadi harus ada server. Yang belum jelas adalah
apakah server juga harus ikut membaca artikel.

## Keputusan

Setiap browser mengambil artikel langsung dari API Wikipedia bahasa Indonesia
(`https://id.wikipedia.org/w/api.php`, `origin=*`). Server Node (Fastify dan
Socket.IO) menyimpan ruang, giliran, waktu, dan skor, dan tidak pernah
menyentuh isi Wikipedia.

Akibat langsung di kode:

- Klien membersihkan HTML artikel sebelum tampil (`packages/client/src/article/prepare.ts`)
  dan menggolongkan tautan (`links.ts`). Yang bisa diklik hanya tautan ke
  artikel.
- Klien memuat artikel dulu, baru melapor langkah ke server dengan judul baku
  dari Wikipedia. Artikel yang gagal dimuat tidak menghasilkan langkah.
- Server memberi tahu klien kontak untuk header `Api-User-Agent` lewat pesan
  `hello` (dari variabel `API_CONTACT`), supaya kontaknya bisa diganti tanpa
  membangun ulang klien.
- Server tidak memeriksa bahwa sebuah langkah benar-benar tautan yang sah.
  Pengawasannya satu: rute semua pemain dibuka di layar hasil ronde, dengan
  tautan ke artikel aslinya.

## Alternatif yang ditolak

| Pendekatan                                                                                       | Alasan ditolak                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tanpa server: tautan memuat pasangan artikel, tiap orang main sendiri, hasil dibandingkan manual | Paling ringan, tetapi tidak ada papan langsung, giliran, atau mode tim. Tiga dari empat mode tidak mungkin.                                                               |
| Server menyalurkan isi Wikipedia dan memeriksa tiap klik                                         | Paling tahan curang, tetapi server jadi berat dan bergantung penuh pada jaringan keluar. Untuk permainan antar rekan kerja, tahan curang tidak sebanding dengan bebannya. |

## Akibat

- Server ringan: tidak ada lalu lintas artikel, tidak ada tembolok, dan satu
  proses Node cukup.
- Balapan terasa langsung karena tiap pemain membaca dari Wikipedia sendiri.
- Pembatasan kecepatan Wikipedia (HTTP 429) dirasakan per perangkat pemain,
  bukan per server. Klien mencoba ulang dengan jeda bertahap, lalu menawarkan
  "Coba lagi" tanpa menghitung langkah.
- Curang secara teknis mungkin (pemain bisa mengirim judul apa saja). Spek
  menerima ini sebagai non-goal.
- Keamanan isi artikel sepenuhnya di tangan klien. Pembersihan HTML adalah
  satu-satunya penjaga, jadi ia diuji ketat (`prepare.test.ts`).
- Perangkat pemain harus bisa menjangkau Wikipedia dan server gambar
  Wikimedia. Hanya gambar dari `*.wikimedia.org` yang ditampilkan.
- Butuh satu proses Node di host dan proxy yang meneruskan WebSocket.
