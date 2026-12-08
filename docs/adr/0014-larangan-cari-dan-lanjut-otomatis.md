# ADR-0014: Larangan cari di halaman dan lanjut otomatis

## Status

Diterima. Berlaku di kode sekarang.

## Konteks

Pemilik produk meminta dua hal kecil. Pertama, cara melarang pencarian di
halaman (Ctrl+F di Windows, Cmd+F di macOS) supaya ronde lebih sulit. Kedua,
mode otomatis: begitu ronde selesai, sesi lanjut sendiri tanpa host menekan
"Ronde berikutnya".

Dua hal membatasi rancangannya. Halaman web tidak bisa mengunci pencarian
browser: yang bisa ditahan hanya tombol pintasnya. Dan mesin aturan murni
(ADR-0002) tidak bisa memulai ronde sendiri, karena pasangan artikel ronde
berikutnya diundi server dari daftar atau tema.

## Keputusan

### Cari di halaman

1. **Pengaturan per ronde `find: 'boleh' | 'tidak'`,** bawaan `'boleh'`, di
   sebelah `back` di `RoundConfig`. Skema zod memberi `'boleh'` bila nilainya
   tidak ada, jadi pengaturan lama tetap sah. Mesin meneruskannya sebagai
   `findAllowed` di ronde dan di tampilan ronde, seperti `backAllowed`.
2. **Hanya klien yang bertindak.** Satu hook, `useFindBlock`, dipasang di
   `App`: selama fase bermain di ronde yang melarang, satu pendengar `keydown`
   di `window` pada fase tangkap menahan Ctrl+F, Cmd+F, F3, Shift+F3, Ctrl+G,
   Cmd+G, Cmd+Shift+G, dan "/" serta "'" di luar kolom isian. Di luar itu
   pendengar tidak terpasang sama sekali. Karena dipasang di `App`, semua
   layar di ronde itu ikut: pemain, penonton, dan layar presenter.
3. **Pemberitahuan lewat mekanisme yang ada** (`notice` di store sesi),
   paling sering sekali tiap 2 detik, hilang sendiri setelah 4 detik bila
   belum diganti pemberitahuan lain.
4. **Server tidak menegakkan dan tidak mencatat.** Menu browser dan "Cari di
   halaman" di ponsel tidak terjangkau, jadi ini aturan main yang dibantu
   layar, bukan anti-curang. Antarmuka mengatakannya terus terang di bawah
   pilihan "Tidak".

### Lanjut otomatis

1. **Pengaturan sesi `autoAdvance: boolean`,** bawaan `false`, zod memberi
   `false` bila tidak ada.
2. **Keadaan hitung mundur ada di sesi:** `advance: { at, refused } | null`.
   `null` berarti tidak ada hitung mundur (bukan hasil ronde, atau pengaturan
   mati). `at` adalah waktu server saat sesi lanjut; `at: null` berarti
   dijeda, dan `refused` berisi alasan bila jeda itu karena mulai otomatis
   ditolak. `finishRound` mengisinya (`now + AUTO_ADVANCE_MS`, 20 detik);
   `startRound` dan `finishSession` mengosongkannya. Semua orang menerimanya
   lewat `selectView`.
3. **Mesin memberi tanda, server yang memulai.** `tick` tidak mengubah apa
   pun untuk ini. `advanceDue(state, now)` menjawab apakah waktunya habis;
   tiap tik server menanyakannya untuk tiap ruang dan, bila ya, menjalankan
   pesan `host:next` atas nama host lewat fungsi yang sama dengan yang
   melayani tombol (`applyInRoom` → `startNextRound`): undian pasangan,
   `startRound` atau `finishSession`, catatan perjalanan, dan riwayat. Hanya
   ada satu jalur.
4. **Tidak ada balapan antara tombol dan hitung mundur.** Server satu utas;
   pesan dan tik masing-masing membaca keadaan ruang saat itu lalu menulisnya
   dalam satu langkah. Yang datang kedua mendapati fase sudah bukan hasil
   ronde: tombol ditolak `wrong-phase` (klien tidak menampilkan apa pun untuk
   itu), dan `advanceDue` menjawab tidak.
5. **Mulai otomatis yang ditolak berhenti.** `refuseAdvance` mengosongkan
   `at` dan menyimpan alasannya. Karena `at` kosong, tik berikutnya tidak
   mencoba lagi. Host melihat alasan itu dengan kata-kata yang sama dengan
   tombol. `theme-unavailable` masuk ke `RejectReason` supaya alasan dari
   undian pasangan bisa disimpan di keadaan sesi.
6. **Jeda adalah pesan baru `host:advance { paused }`,** divalidasi zod,
   hanya untuk host. Melanjutkan selalu memulai 20 detik penuh.
7. **Host yang sedang mengatur memulai ulang hitung mundur.** Setelah pesan
   host `host:settings`, `host:presenter`, `team:set`, atau `player:watch`
   diterima di hasil ronde, server memanggil `restartAdvance`. Fungsi itu juga
   yang memulai hitung mundur saat pengaturan dinyalakan di hasil ronde;
   mematikannya langsung mengosongkan hitung mundur di `updateSettings`.
   Hitung mundur yang dijeda tetap dijeda.
8. **Dialog yang tidak terlihat server menjeda.** Pemilih artikel, pemilih
   artikel terlarang, dan dialog tema baru mengirim sesuatu setelah dipakai.
   Saat salah satunya dibuka ketika hitung mundur berjalan, klien host
   mengirim jeda yang sama dengan tombol Jeda. Tidak ada pesan "tahan" kedua
   dan tidak ada pelanjutan otomatis saat dialog ditutup: host menekan
   "Lanjutkan hitung mundur".
9. **Siaran.** Mulai otomatis adalah pergantian fase dan disiarkan seketika
   ke semua anggota lewat `flush`, yang tidak menunggu jeda siaran ruang
   besar untuk ruang yang berubah di tik itu.

## Alternatif yang ditolak

- **`tick` yang langsung pindah ke hasil akhir di ronde terakhir.** Murni dan
  mungkin, tetapi membuat dua jalur: satu di mesin untuk hasil akhir, satu di
  server untuk ronde berikutnya. Satu jalur lebih mudah dijaga.
- **Mengundi pasangan lebih awal** saat hasil ronde tampil, supaya mesin bisa
  memulai sendiri. Host boleh mengganti tema, kesulitan, pasangan, dan
  larangan selama hasil ronde, jadi pasangan yang diundi lebih awal harus
  dibuang dan diundi ulang tiap kali.
- **`now` sebagai argumen `updateSettings`, `setTeam`, `setWatching`, dan
  `designatePresenter`** supaya mesin sendiri yang memulai ulang hitung
  mundur. Mengubah tanda tangan empat fungsi dan puluhan pemanggilnya untuk
  satu baris yang bisa ditaruh di satu tempat di server.
- **Pesan `host:hold` saat panel pengaturan terbuka.** Panel pengaturan di
  antara ronde selalu terbuka dan tiap perubahan langsung terkirim; yang tidak
  terlihat server hanya tiga dialog, dan Jeda yang sudah ada cukup untuk itu.
- **Penegakan larangan cari di server.** Tidak ada yang bisa diamati server.
- **Jangka hitung mundur yang bisa diatur lewat variabel lingkungan** untuk
  uji alur. Proyek ini tidak punya pengaturan waktu khusus uji (pembukaan 5
  detik pun ditunggu apa adanya), jadi uji alur menunggu 20 detik yang
  sebenarnya.

## Akibat

- Pengaturan dan tampilan mendapat tiga bidang baru (`find`, `autoAdvance`,
  `advance`); klien lama yang mengirim pengaturan tanpa keduanya tetap
  diterima.
- Tayangan ulang perjalanan dan tayangan ulang rute di layar presenter tidak
  menahan hitung mundur; host menjeda sendiri bila ingin menonton sampai
  habis.
- Tindakan pemain selain host (misalnya menandai dirinya menonton) tidak
  memulai ulang hitung mundur.
- Ruang yang semua pemainnya pergi berhenti di hasil ronde dengan alasan
  "belum ada pemain", bukan memulai ronde kosong.
