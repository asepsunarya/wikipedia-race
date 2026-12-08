# ADR-0013: Kapasitas ruang 8, 20, 50, dan 100 pemain

## Status

Diterima. Berlaku di kode sekarang.

## Konteks

Ruang sampai sekarang dibatasi konstanta `MAX_PLAYERS = 8`. Pemilik produk
meminta ruang sampai 100 orang: mode 8 yang sekarang, lalu 20, 50, dan 100.
Angka 8 dipakai diam-diam di banyak tempat: daftar yang menampilkan semua
pemain, layar presenter yang tidak boleh menggulung, siaran tampilan ke semua
anggota tiap ada perubahan, penerusan posisi baca ke semua penonton, dan
memori rekaman perjalanan.

## Keputusan

1. **Kapasitas adalah pengaturan ruang.** `settings.capacity` bernilai 8, 20,
   50, atau 100; bawaan 8; skema zod memberi 8 bila nilainya tidak ada,
   sehingga pengaturan lama tetap sah. `MAX_PLAYERS` dihapus; bergabung dan
   mengembalikan layar menjadi pemain membaca kapasitas ruang. Layar presenter
   tetap di luar hitungan.
2. **Mesin menolak, klien menjelaskan.** `updateSettings` menolak kapasitas di
   bawah jumlah pemain (`capacity-below-players`) dan gabungan mode bergiliran
   dengan kapasitas di atas 20 (`capacity-mode-limit`), ke dua arah. Klien
   mematikan pilihan yang sama dan menulis alasannya, tetapi tidak menjadi
   satu-satunya penjaga.
3. **Estafet berhenti di 20.** Dengan giliran 20 detik, 20 pemain berarti
   satu giliran tiap 6 sampai 7 menit; di atas itu kebanyakan orang tidak
   pernah mendapat giliran dalam satu ronde.
4. **Daftar panjang dilipat di klien, bukan di tampilan.** `selectView` tetap
   memberi semua baris; klien yang memutuskan berapa yang digambar. Layar
   presenter: 8 baris teratas dan satu baris ringkasan. Ponsel di ruang berisi
   lebih dari 20: 10 baris, baris sendiri, dan tombol untuk membuka semuanya.
   Baris papan mendapat `place` (urutan sampai) supaya papan bisa diurutkan
   tanpa menebak. Protokol delta tidak dibuat.
5. **Siaran ruang besar dijarangkan.** Ruang berisi lebih dari 20 anggota
   disiarkan paling sering sekali per detik. Pengirim pesan langsung menerima
   tampilannya sendiri, dan pergantian fase langsung disiarkan. Mesin tidak
   berubah dan tetap murni; penjarangan ada di lapisan transport.
6. **Posisi baca hanya untuk yang menonton.** Layar mengirim `watch:follow`
   berisi pemain yang sedang ditontonnya; server meneruskan `watch:scroll`
   pemain itu hanya ke layar tersebut. Sebelumnya tiap posisi dikirim ke semua
   anggota yang boleh melihat artikelnya, yang di ruang 100 berarti sampai
   8 x 99 x 99 pesan per detik.
7. **Rekaman perjalanan punya anggaran per ruang.** 30.000 posisi per ruang
   (sama dengan 20 pemain kali 1.500 yang lama): 1.500 per pemain sampai 20
   peserta, 600 di 50, 300 di 100.
8. **Artikel.** Pengulangan memakai jeda acak dan menghormati `Retry-After`;
   artikel awal diambil selama hitung mundur, pada saat acak dalam 3 detik
   pertama bila ruang berisi lebih dari 20 pemain.

## Angka terukur

Diukur dengan `scripts/measure-room-load.ts` (mesin dan `selectView` saja,
satu proses, tanpa jaringan), ronde Balapan, semua pemain sudah bergerak:

| Pemain | View lobi | View main | View hasil ronde | Satu siaran saat main | Total byte satu siaran |
| -----: | --------: | --------: | ---------------: | --------------------: | ---------------------: |
|      8 |    2,0 KB |    3,6 KB |           5,8 KB |               ~0,1 ms |                28,5 KB |
|     20 |    3,8 KB |    7,1 KB |          12,7 KB |               ~0,5 ms |               141,2 KB |
|     50 |    8,1 KB |   15,8 KB |          29,8 KB |                 ~2 ms |               789,3 KB |
|    100 |   15,4 KB |   30,3 KB |          58,5 KB |              7 - 8 ms |             3.033,7 KB |

- Ukuran tampilan tumbuh lurus dengan jumlah pemain, total satu siaran tumbuh
  kuadratik. Dengan jeda 250 ms, ruang 100 yang ramai mengirim sampai sekitar
  12 MB per detik; dengan jeda 1 detik paling banyak sekitar 3 MB per detik
  ditambah tampilan milik pengirim pesan (30 KB per pesan).
- Bagian tampilan yang sama untuk semua anggota (daftar pemain, hasil ronde,
  klasemen) dihitung sekali per keadaan. Waktu satu siaran hasil ronde untuk
  100 pemain turun dari sekitar 9,9 ms ke 7,4 ms pada pengukuran yang sama;
  angkanya bergeser 1 sampai 2 ms antar-pengukuran.
- Rekaman perjalanan: satu posisi sekitar 16 byte di memori. Sebelum
  keputusan ini 100 pemain kali 1.500 posisi berarti sekitar 2,4 MB per ruang
  dan 480 MB untuk 200 ruang; dengan anggaran 30.000 posisi paling banyak
  sekitar 480 KB per ruang dan 96 MB untuk 200 ruang penuh. Angka memori ini
  perkiraan dari ukuran isi, bukan hasil ukur tumpukan.
- Uji server menjalankan 100 soket sungguhan di satu ruang sampai hasil
  ronde.

## Akibat

- Ruang sampai 8 pemain tampil dan berjalan seperti sebelumnya.
- Di ruang besar, tampilan pemain lain bisa terlambat sampai 1 detik; jam
  ronde tetap dihitung server dan tidak terpengaruh.
- Layar presenter ruang besar tidak memuat tombol per pemain untuk yang tidak
  tampil; host mengatur dari ponsel, yang bisa membuka seluruh daftar.
- Rekaman perjalanan pemain di ruang 100 lebih pendek (300 posisi); pemain
  yang jujur biasanya jauh di bawah itu karena posisi hanya dikirim saat
  jangkar berubah, tetapi perjalanan yang sangat panjang terpotong di akhir.
- Yang belum terbukti: 100 perangkat sungguhan di satu jaringan, dan
  perilaku Wikipedia saat 100 perangkat di belakang satu alamat IP meminta
  artikel yang sama. Batas laju masuk per alamat IP (30 per menit) bisa
  tercapai bila banyak orang di satu jaringan masuk dengan Google bersamaan;
  bergabung ke ruang tidak melewati batas itu.
- Skor tim tidak diubah. Tim menang bila semua anggota aktifnya sampai, jadi
  tim yang anggotanya terputus lebih mudah "lengkap"; di ruang besar peluang
  ada yang terputus lebih tinggi. Ini dicatat, bukan diperbaiki.
- ADR-0006 menyebut memori "kali 8 pemain" dan ADR-0012 menyebut
  `MAX_PLAYERS`; keduanya kini dibaca dengan kapasitas ruang dan anggaran di
  atas.
