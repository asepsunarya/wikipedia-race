# ADR-0012: Perangkat tamu sebagai layar presenter, ditunjuk host

## Status

Diterima. Berlaku di kode sekarang.

## Konteks

Layar presenter sampai sekarang hanya bisa perangkat host: host memilih
"Layar presenter" untuk perangkatnya sendiri, dan karena semua kendali ruang
ikut pindah ke sana, host yang ingin ikut main harus masuk dari perangkat
kedua. Pemilik produk meminta kebalikannya: layar berjalan di browser lain
(laptop di proyektor), sementara host mengatur ruang dari ponselnya.

Yang perlu diputuskan: siapa yang boleh menjadikan sebuah perangkat layar
presenter, berapa banyak, bagaimana kursinya dihitung, dan kendali apa yang
ada di layar yang bukan milik host.

## Keputusan

1. **Peran yang sama, bukan peran baru.** Anggota ruang sudah punya
   `role: 'player' | 'presenter'`. Layar tamu memakai `'presenter'` yang sama,
   jadi semua aturan yang sudah membaca peran itu berlaku tanpa diubah: bukan
   peserta ronde, tanpa tim, tidak masuk urutan estafet, tidak punya baris
   klasemen, tidak ditulis ke riwayat, tidak dihitung dalam `MAX_PLAYERS`.
2. **Hanya host yang menunjuk.** `designatePresenter(state, actorId, targetId,
on)` menolak siapa pun selain host dengan `not-host`, juga bila sasarannya
   diri sendiri. Tampilan presenter memuat lebih banyak daripada tampilan
   pemain (di Estafet antar-tim: artikel, rute, dan giliran kedua tim); kalau
   anggota bisa memilih peran itu sendiri, pemain cukup bergabung dari
   perangkat kedua untuk mengintip. Pilihan host untuk perangkatnya sendiri
   (`setPresenter`) adalah kasus `targetId === actorId` dari fungsi yang sama.
3. **Satu pesan.** `host:presenter` mendapat `targetId` opsional; tanpa itu
   yang dimaksud perangkat pengirim, jadi klien lama tetap sah.
4. **Tahap.** Sama dengan pilihan host selama ini: lobi, hasil ronde, hasil
   akhir. Selama pembukaan dan ronde berjalan ditolak `wrong-phase`, supaya
   peserta ronde tidak berubah di tengah jalan.
5. **Paling banyak 3 layar per ruang** (`MAX_PRESENTERS`), termasuk perangkat
   host; lebih dari itu ditolak dengan alasan baru `presenter-limit`. Kursi
   layar tidak masuk batas 8 pemain, jadi tanpa batas sendiri jumlah koneksi
   per ruang tidak terbatas.
6. **Batas pemain tidak diubah.** `addPlayer` tetap menghitung anggota
   berperan pemain, penonton termasuk. Perangkat tamu bergabung sebagai
   pemain, jadi perlu kursi kosong saat bergabung; setelah ditunjuk, kursinya
   bebas. Mengembalikannya menjadi pemain ditolak `room-full` bila ruang sudah
   berisi 8 pemain.
7. **Kendali ruang tetap pada host.** Mesin sudah memeriksa `hostId` untuk
   setiap tindakan yang mengubah ruang, dan klien menurunkan tombolnya dari
   `you.isHost`, bukan dari peran presenter. Layar tamu karena itu tampil
   tanpa Mulai, Akhiri ronde, Ronde berikutnya, Akhiri sesi, Main lagi,
   pengaturan, menonton, dan penunjukan layar. Kendali tayangan ulang (Lewati,
   Putar ulang, Tonton perjalanan, Tutup) tetap ada: itu keadaan layar itu
   sendiri, dan permintaan perjalanan memang terbuka untuk setiap anggota
   setelah ronde selesai (ADR-0006).
8. **Tampilan.** `selectView` memberi setiap kursi presenter tampilan
   presenter. Yang khusus host tetap khusus host: pasangan artikel dan
   artikel terlarang ronde yang belum dimainkan tidak dikirim ke layar tamu.
   Tampilan host yang ikut main atau menonton tidak berubah.
9. **Terputus.** Aturan yang ada dipakai apa adanya: kursi presenter yang
   hilang melewati masa tenggang dihapus di tahap mana pun, dan peran host
   hanya pindah ke anggota berperan pemain, tidak pernah ke layar tamu.

## Anggapan "presenter berarti host" yang diperiksa

| Tempat                                   | Keadaan                                     | Tindakan                                                  |
| ---------------------------------------- | ------------------------------------------- | --------------------------------------------------------- |
| `setPresenter` (mesin)                   | Hanya untuk perangkat pelaku                | Dijadikan kasus khusus `designatePresenter`               |
| `selectView`, panggung Estafet antar-tim | Membaca peran, bukan host                   | Tetap; diuji untuk layar tamu                             |
| `settingsView`                           | Pasangan dan larangan hanya untuk host      | Tetap: layar tamu tidak menerimanya                       |
| `migrateHost`, `removeGonePlayers`       | Membaca peran                               | Tetap; diuji untuk layar tamu                             |
| Penerusan posisi baca (`watch:scroll`)   | Bertanya ke `canSeeArticleOf`               | Tetap: layar tamu diperlakukan seperti penonton tanpa tim |
| `replay:journey`                         | Terbuka untuk setiap anggota di hasil ronde | Tetap                                                     |
| Perekam riwayat                          | Melewati kursi presenter                    | Tetap; diuji untuk layar tamu                             |
| Tombol host di klien                     | Diturunkan dari `you.isHost`                | Tetap; diuji bahwa layar tamu tidak punya satu pun        |
| Catatan presenter di lobi pemain         | Menampilkan satu presenter                  | Diganti daftar semua layar, dengan tombol host            |

## Yang sengaja tidak dibuat

- **Tautan khusus "gabung sebagai layar".** Perangkat tamu bergabung seperti
  pemain lalu ditunjuk. Tautan khusus akan butuh jalur masuk kedua dan cara
  host menyetujuinya; penunjukan di daftar sudah menjadi persetujuan itu.
- **Kursi layar yang tidak memakan kursi pemain saat bergabung.** Ruang yang
  sudah berisi 8 pemain tidak bisa menerima perangkat layar baru sampai satu
  kursi kosong.
- **Kendali host di layar tamu.** Layar besar bisa dilihat dan disentuh siapa
  saja di ruangan.

## Konsekuensi

- Host bisa ikut main dari ponselnya sementara layar besar berjalan di
  perangkat lain; beberapa layar (sampai tiga) bisa tampil sekaligus.
- Siapa pun yang memegang perangkat layar tamu melihat tampilan presenter.
  Di Estafet antar-tim itu berarti posisi kedua tim; ini sama dengan layar
  presenter host, dan host yang memutuskan perangkat mana yang mendapatnya.
- Di Tim Lawan Waktu layar presenter, seperti penonton lain, ikut menerima
  posisi baca pemain walaupun tidak menampilkannya.
- Alasan penolakan baru `presenter-limit` ada di protokol.
