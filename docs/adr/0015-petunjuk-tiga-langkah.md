# ADR-0015: Petunjuk melihat tiga langkah ke depan, dengan permintaan bersamaan

## Status

Diterima. Berlaku di kode sekarang. Mengubah butir 4 ADR-0008 (jangkauan dan
batas waktu pencarian); butir lain ADR-0008 tetap.

## Konteks

Pemilik produk melaporkan fitur petunjuk "tidak berfungsi". Diukur terhadap
id.wikipedia.org, ada dua sebab:

1. **Hanya dua langkah.** Petunjuk hanya ada bila artikel yang dibuka
   menautkan ke tujuan, atau ke artikel yang menautkan ke tujuan. Di awal
   ronde, saat pemain paling sering meminta, tujuan biasanya tiga langkah atau
   lebih jauhnya, dan jawabannya "Belum ada petunjuk dari artikel ini."
   (contoh terukur: Kucing → Soekarno, Kopi → Bulan).
2. **Batas 3 detik terlalu sempit.** Permintaan dikirim satu per satu
   (kelompok tautan berurutan, lalu sampai 3 artikel berurutan). Waktu
   jaringannya saja 0,9–1,6 detik dari pusat data; di ponsel lewat Wi-Fi
   kantor yang dipakai bersama pencarian melewati 3 detik dan pemain melihat
   "Petunjuk belum bisa diambil."

## Keputusan

1. **Tahap ketiga, hanya bila tahap dua langkah tidak menemukan apa pun**
   (`threeSteps` di `packages/client/src/article/hint.ts`):
   - `prop=linkshere` pada tujuan (`lhnamespace=0`, `lhshow=!redirect`,
     `lhlimit=max`; `linkedFrom` di `api.ts`) memberi artikel yang menautkan
     ke tujuan, terurut menurut id halaman. Lima puluh yang pertama, setelah
     artikel yang sedang dibuka dan artikel terlarang dibuang, menjadi
     **artikel perantara**. Id rendah berarti artikel lama dan umum, yang
     paling mungkin tertaut dari artikel lain. Lima puluh adalah batas
     `pltitles`.
   - Untuk 300 tautan pertama artikel yang dibuka, dalam kelompok 50:
     `prop=links&pltitles=<perantara>` (`linksAmong`) menjawab tautan mana
     menautkan ke perantara mana. Jawaban yang terpotong dibaca satu bagian
     lagi (`plcontinue`); sisanya ditinggalkan, karena tiap calon toh
     diperiksa ulang.
   - **Urutan calon.** `prop=links` juga menghitung tautan dari kotak
     navigasi, dan itu paling sering mengenai perantara yang disebut banyak
     tautan sekaligus (misalnya nama negara di kotak "negara-negara Asia").
     Diukur pada Kopi → Bulan: dua calon pertama menurut urutan artikel
     (Yaman, Amerika) hanya menautkan ke perantaranya dari kotak navigasi, dan
     batas artikel habis tanpa hasil. Karena itu, di tiap putaran jawaban,
     calon diurutkan menurut perantaranya yang paling jarang disebut (jumlah
     tautan artikel yang menyebut perantara itu), dan baru sesudahnya menurut
     urutan di artikel. Urutannya tetap pasti: tidak bergantung pada jawaban
     mana yang tiba lebih dulu.
   - **Pemeriksaan seperti pembaca.** Menurut urutan itu: calon
     dibuka bersama perantara pertamanya; calon dipakai bila perantara ada di
     `followableTitles` calon dan tujuan ada di `followableTitles` perantara.
     Bila perantara pertama gugur, perantara lain dari calon yang sama dicoba.
     Hasil pemeriksaan perantara diingat selama pencarian, jadi calon
     berikutnya lewat perantara yang sama hanya membuka satu artikel. Paling
     banyak 4 artikel dibuka di tahap ini (`HINT_BRIDGE_MAX_LOADS`).
   - **Artikel terlarang** tidak pernah menjadi calon (sudah tidak ada di
     `followableTitles`), tidak menjadi perantara, dan calon atau perantara
     yang ternyata pengalihan ke artikel terlarang dilewati.
   - **Artikel asal pemain.** Tahap ini berhenti pada calon pertama yang
     lolos, kecuali calon itu artikel yang baru ditinggalkan pemain: lalu
     calon kedua dicari. Hasil yang hanya satu calon ditandai belum lengkap di
     tembolok, sehingga bila kelak satu-satunya calon itu ternyata artikel
     asal, pencarian diulang, bukan langsung menyuruh pemain mundur.
   - Tidak ada yang lolos: "tidak ada", seperti dulu, dan jatah tetap utuh.
2. **Permintaan bersamaan, hasil tetap pasti.** Pertanyaan tentang kelompok
   tautan dikirim 3 sekaligus (`HINT_QUERIES_AT_ONCE`) dan ditunggu bersama;
   jawabannya dibaca menurut urutan artikel, bukan urutan tiba. Satu putaran
   mencakup 150 tautan; putaran berikutnya hanya dikirim bila belum ada calon
   yang lolos, jadi tautan di 150 pertama selalu menang. Di tahap dua
   langkah, artikel calon dibuka sebanyak yang masih diperlukan sekaligus
   (dua, lalu satu), dengan jumlah artikel yang dibuka sama seperti dulu.
3. **Batas waktu 8 detik** (`HINT_TIMEOUT_MS`) untuk seluruh pencarian, kedua
   tahap. Saat habis: pencarian gagal, tidak diingat, jatah tidak terpakai,
   seperti dulu.
4. **Pembatalan memutus jeda percobaan ulang.** `callApi` mengulang setelah
   429 atau gangguan jaringan dengan jeda 1, 2, 4 detik. Jeda itu sekarang
   berakhir saat sinyal pembatalan menyala, jadi pencarian yang kehabisan
   waktu tidak mengirim permintaan lagi sesudahnya. Pertanyaan petunjuk juga
   memakai jeda acak yang sama dengan pemuatan artikel, supaya satu ruang
   tidak mengulang serentak.
5. **Tidak ada perubahan protokol atau server.** Server tetap hanya mencatat
   bahwa petunjuk dipakai; teksnya tetap "Coba tautan: {judul}". Artikel
   perantara tidak ditampilkan.

## Alternatif yang ditolak

- **Menggabungkan kedua tahap dalam satu putaran pertanyaan**
  (`pltitles=<tujuan>|<perantara>`): menghemat sampai 6 permintaan saat tahap
  ketiga diperlukan, tetapi menambah satu permintaan `linkshere` dan jawaban
  yang lebih panjang pada setiap petunjuk, juga yang selesai dalam dua
  langkah. Dua langkah tetap kasus yang paling murah.
- **Mencari rute terpendek sungguhan** (pencarian melebar dari dua arah):
  jumlah permintaan tidak terbatas, dan rute terpendek tetap bukan tujuan
  produk.
- **Mencari di server:** alasan ADR-0008 butir 3 tetap berlaku.

## Konsekuensi

- Jumlah permintaan per petunjuk, paling buruk: 6 pertanyaan tautan + 3
  artikel (tahap dua langkah), lalu 1 `linkshere` + 6 pertanyaan tautan,
  masing-masing bisa satu bagian lanjutan (12) + 4 artikel: 26. Yang lazim
  jauh di bawah itu, karena kebanyakan artikel punya kurang dari 300 tautan
  dan pencarian berhenti begitu ada calon yang lolos. Artikel yang dibuka
  dilayani dari tembolok Wikipedia (`maxage`/`smaxage`) dan masuk tembolok
  pembaca.
- Seratus pemain di satu alamat yang meminta petunjuk bersamaan tetap bisa
  terkena pembatasan laju Wikipedia. Jeda percobaan ulang ada di dalam batas
  8 detik; bila tidak cukup, pemain melihat "Petunjuk belum bisa diambil" dan
  jatahnya utuh.
- Hanya 50 artikel perantara pertama yang dicoba. Untuk tujuan dengan ribuan
  tautan masuk, rute lewat perantara lain tidak terlihat, dan jawabannya bisa
  "tidak ada" walau rute tiga langkah ada.
- Batas 4 artikel berarti paling banyak dua pasang calon–perantara yang
  belum dikenal diperiksa. Bila keduanya hanya tertaut dari blok yang dibuang
  pembaca, jawabannya "tidak ada".
- Petunjuk tiga langkah menunjuk tautan pertama saja. Di artikel berikutnya
  pemain harus menemukan sendiri tautan ke perantara; jatahnya sudah terpakai.
- Tujuan lebih dari tiga langkah jauhnya tetap dijawab "tidak ada".
