# Spec: Wiki Sprint

Status: dibangun; lihat tasks/plan.md.

Nama game: **Wiki Sprint**. Slug: `sprint-wiki`. Repo: `wikipedia-race`.

## Objective

Game web multipemain untuk dimainkan tim Booster sebagai pembuka sprint
retrospective, dihosting di games.booster.id. Pemain berpindah dari satu
artikel Wikipedia bahasa Indonesia ke artikel tujuan hanya dengan mengeklik
tautan di dalam artikel.

**Pemain:** 2 sampai 8 rekan kerja dalam satu ruangan, atau sampai 100 orang
bila host memperbesar kapasitas ruang (lihat "Kapasitas ruang"), (retro Booster
berlangsung tatap muka), masing-masing di perangkatnya sendiri (ponsel atau
laptop). Salah satunya menjadi host, yang bisa menjadikan perangkatnya layar
bersama di proyektor atau TV lewat mode presenter.

**Mengapa game ini:** arsip games.booster.id baru berisi satu game 15 menit
yang bergiliran dan mengeliminasi pemain. Game ini mengisi yang belum ada:
sesi sekitar 10 menit, semua orang bermain pada saat yang sama, tidak ada
yang tersingkir, bisa kooperatif, dan masuk cukup lewat tautan.

**Berhasil kalau:** sesi bawaan (3 ronde) selesai dalam sekitar 10 menit,
pemain baru paham cara mainnya dalam satu menit, dan tidak ada pemain yang
menganggur lebih dari satu ronde.

### Yang diputuskan pemilik produk

- Wikipedia bahasa Indonesia.
- Repo dibangun di atas `project-starter`.
- Ada permainan kooperatif; ketiga bentuk tim (Tim Lawan Waktu, Estafet, Tim
  Lawan Tim) masuk spesifikasi.
- Tingkat kesulitan: Easy, Medium, Hard, Professional.
- Timer bisa diatur.
- Ronde bisa dikustom.
- Nama game Wiki Sprint, slug `sprint-wiki`.
- Kontak pengelola untuk API Wikipedia: booster.id.
- Retro berlangsung tatap muka, dan host harus punya mode presenter.
- Proses Node tambahan di host games.booster.id bisa dijalankan; pemilik
  produk yang memasangnya.
- Gaya visual diputuskan pembangun, dengan syarat profesional dan tidak
  terlihat buatan AI. Arahnya tertulis di `tasks/plan.md`, bagian "Arah
  visual".
- Rencana kerja disetujui; pengerjaan dimulai.

### Yang diputuskan penulis spek (koreksi bila keliru)

Semua hal lain di dokumen ini, terutama:

1. Mode keempat, Balapan perorangan, tetap ada sebagai mode dasar.
2. "Ronde bisa dikustom" berarti host mengatur jumlah ronde dan boleh
   menentukan sendiri artikel awal dan tujuan sebuah ronde.
3. Kesulitan diukur dari jumlah artikel lain yang menautkan ke artikel tujuan.
4. Mode dipilih sekali untuk satu sesi, tidak berganti antar ronde.
5. Tim Lawan Tim berisi tepat dua tim.
6. Di mode tim, rute pemain yang sudah sampai terlihat oleh timnya.
7. Isi artikel diambil langsung oleh browser pemain dari Wikipedia; server
   game hanya mengurus ruang, giliran, waktu, dan skor.
8. Teknologi mengikuti game yang sudah ada di arsip (TypeScript, React,
   Fastify, Socket.IO).
9. Game ini orisinal: nama, tampilan, dan teksnya dibuat sendiri, bukan
   tiruan situs balapan wiki yang sudah ada.
10. Perangkat yang menjadi layar presenter tidak ikut bermain. Layar itu bisa
    perangkat host sendiri, atau perangkat lain yang bergabung ke ruang dan
    ditunjuk host; dengan begitu host tetap bisa ikut main dari ponselnya.

### Goals

- Empat mode di atas satu mesin aturan yang sama.
- Host bisa mengatur jumlah ronde, kesulitan, timer, dan pasangan artikel.
- Masuk ruang lewat kode QR, tautan, atau kode, tanpa akun dan tanpa
  instalasi.
- Mode presenter: layar host, atau perangkat lain yang ditunjuk host, bisa
  dipajang untuk seisi ruangan.
- Nyaman di ponsel selebar 360 px maupun laptop.
- Pemain yang halamannya termuat ulang kembali ke posisi terakhirnya.

### Non-goals (versi pertama)

- Papan peringkat antar sesi, dan tampilan riwayat di dalam game. Akun
  (opsional) dan pencatatan riwayat ditambahkan kemudian; lihat "Akun dan
  penyimpanan".
- Bahasa Wikipedia selain Indonesia.
- Pemeriksaan di server bahwa setiap klik benar-benar tautan yang sah. Rute
  semua pemain dibuka di akhir ronde; itu satu-satunya pengawasan.
- Menghitung atau menampilkan rute terpendek. Petunjuk (lihat "Petunjuk")
  hanya menunjuk satu tautan dari artikel yang sedang dibuka, bukan sebuah rute.
- Obrolan teks di dalam game; komunikasi lewat panggilan suara yang sudah ada.
- Lebih dari dua tim, atau mode yang berganti di tengah sesi.
- Pendaftaran ke arsip games.booster.id dan konfigurasi server produksi;
  spek ini hanya menyebut apa yang dibutuhkan (lihat Kontrak deployment).

### Anti-goals (gagal walaupun secara teknis jalan)

- Ada pemain yang tersingkir dan hanya menonton sampai sesi selesai.
- Aturan yang butuh lebih dari satu menit untuk dijelaskan.
- Ronde macet karena Wikipedia lambat atau gagal dimuat, tanpa jalan keluar.
- Artikel awal atau tujuan yang canggung untuk suasana kantor.
- Nama, logo, tampilan, atau teks yang meniru produk lain.

## Pendekatan yang dipertimbangkan

| Pendekatan | Isi | Untung-rugi |
|---|---|---|
| A. Browser mengambil artikel, server kecil untuk ruang (**dipilih**) | Tiap browser membaca artikel langsung dari API Wikipedia. Server Node menyimpan ruang, giliran, waktu, skor. | Balapan terasa langsung, server ringan. Butuh satu proses Node di host. |
| B. Tanpa server | Tautan berisi pasangan artikel, tiap orang main sendiri, hasil dibandingkan manual. | Paling ringan, tetapi tidak ada papan langsung, giliran, atau mode tim. |
| C. Server menyalurkan isi Wikipedia | Server mengambil dan memeriksa tiap artikel dan tiap klik. | Paling tahan curang, tetapi server jadi berat dan bergantung penuh pada jaringan keluar. |

A dipilih karena mode tim dan estafet tidak mungkin tanpa server, sedangkan C
menambah beban tanpa manfaat untuk permainan antar rekan kerja. Usul ini
disampaikan ke pemilik produk dan tidak dikoreksi.

## Aturan permainan

### Istilah

| Istilah | Arti |
|---|---|
| Ruang | Satu sesi permainan dengan kode 4 karakter. |
| Host | Pemain yang membuat ruang dan mengatur permainan. |
| Ronde | Satu perjalanan dari artikel awal ke artikel tujuan. |
| Langkah | Satu perpindahan artikel, termasuk lewat tombol Kembali. |
| Rute | Urutan artikel yang dilalui seorang pemain atau tim dalam satu ronde. |
| Sampai | Artikel yang sedang terbuka adalah artikel tujuan. |
| Pemain aktif | Pemain yang ikut ronde ini: tersambung dan tidak sedang menonton. |

### Aturan inti (berlaku di semua mode)

1. Pindah artikel hanya lewat tautan di dalam isi artikel yang mengarah ke
   artikel lain.
2. Yang **tidak** bisa diklik: tautan ke luar Wikipedia, tautan merah (artikel
   belum ada), tautan ke halaman bukan artikel (Kategori, Berkas, Templat,
   Wikipedia, Bantuan, Portal, Istimewa, halaman pembicaraan, dan sejenisnya),
   catatan kaki, tautan sunting, dan kotak navigasi di kaki artikel.
3. Tautan ke bagian lain di artikel yang sama hanya menggulir halaman dan
   tidak dihitung sebagai langkah.
4. Tombol **Kembali** membuka artikel sebelumnya di rute dan dihitung satu
   langkah. Ada atau tidaknya tombol ini mengikuti pengaturan "Tombol Kembali"
   ronde itu; bawaannya mengikuti kesulitan, yaitu tidak ada di Professional
   (lihat Pengaturan ronde).
4a. **Artikel terlarang.** Host boleh melarang sampai 3 artikel per ronde.
   Tautan ke artikel terlarang tampil dicoret dan tidak bisa diklik; langkah
   ke artikel terlarang ditolak server dan tidak dihitung. Artikel awal dan
   tujuan ronde tidak pernah terlarang.
5. Pemain sampai ketika judul artikel yang terbuka sama dengan judul artikel
   tujuan. Pengalihan (redirect) dihitung sebagai artikel yang dituju.
6. Halaman disambiguasi boleh dilewati.
7. Pencarian teks di halaman (Ctrl+F) boleh; game tidak mencoba mencegahnya.
8. Tidak ada eliminasi. Pemain yang sudah sampai melihat papan sampai ronde
   selesai. Di Balapan papan itu juga menunjukkan artikel yang sedang dibuka
   tiap pemain lain (lihat "Apa yang terlihat selama ronde berjalan"). Selama
   masih ada pemain yang boleh ia lihat artikelnya dan belum sampai, layarnya
   menonton salah satu dari mereka secara langsung (lihat "Menonton
   langsung").
9. Waktu memuat artikel tetap dihitung oleh timer.

### Empat mode

| | Balapan | Tim Lawan Waktu | Estafet | Tim Lawan Tim |
|---|---|---|---|---|
| Sifat | Perorangan | Kooperatif | Kooperatif | Dua tim |
| Siapa yang bergerak | Semua, sendiri-sendiri, serentak | Semua, sendiri-sendiri, serentak | Satu posisi bersama, pemain bergiliran | Semua, sendiri-sendiri, serentak |
| Ronde berakhir | Timer habis atau semua pemain aktif sampai | Timer habis atau semua pemain aktif sampai | Timer habis atau tim sampai | Timer habis atau satu tim lengkap sampai |
| Hasil ronde | Poin dari langkah, waktu, dan petunjuk | Berhasil bila semua sampai | Berhasil bila tim sampai | Tim yang lengkap sampai lebih dulu menang |
| Hasil sesi | Klasemen poin | "Berhasil X dari N ronde" | "Berhasil X dari N ronde" | Tim dengan kemenangan ronde terbanyak |
| Pemain minimal | 1 (latihan), idealnya 2+ | 1, idealnya 2+ | 1, idealnya 2+ | 2 (tiap tim minimal 1), idealnya 4+ |

Tim Lawan Tim punya dua cara main, dipilih host di pengaturan: **Serentak**
(kolom di atas, bawaan) dan **Estafet** (estafet antar-tim). Di Estafet
antar-tim tiap tim berbagi satu posisi dan anggotanya bergiliran, ronde
berakhir saat timer habis atau posisi satu tim sampai, dan tim yang sampai
lebih dulu menang. Hasil sesi dan pemain minimal tetap sama.

#### Balapan

- Semua pemain aktif mulai dari artikel awal yang sama pada saat yang sama.
- Poin ronde dihitung dari tiga hal: jumlah langkah, waktu, dan pemakaian
  petunjuk (lihat "Skor ronde Balapan"). Urutan sampai sendiri tidak memberi
  poin. Yang tidak sampai, termasuk yang terputus, mendapat 0.
- Ronde terakhir bernilai dua kali lipat.
- Sekali per ronde pemain boleh meminta petunjuk (lihat "Petunjuk"), kecuali
  host mematikannya.
- Urutan klasemen: total poin, lalu jumlah ronde yang diselesaikan, lalu total
  langkah paling sedikit. Kalau masih sama, peringkat dibagi.

##### Skor ronde Balapan

Untuk pemain yang sampai:

```
bagian langkah = 500 × (langkah paling sedikit di antara yang sampai ÷ langkah sendiri)
bagian waktu   = 500 × (sisa waktu ronde saat sampai ÷ lama ronde)
potongan       = 150 bila memakai petunjuk di ronde itu, selain itu 0
skor           = maks(50, bagian langkah + bagian waktu − potongan),
                 dibulatkan ke kelipatan 10 terdekat
```

- "Langkah paling sedikit" dihitung dari pemain yang sampai di ronde itu,
  bukan rute terpendek di Wikipedia. Bila hanya satu pemain yang sampai, ia
  mendapat bagian langkah penuh.
- Lama ronde adalah timer ronde; sisa waktu dihitung server saat langkah yang
  membuat pemain sampai diterima. Ronde tanpa lama yang bisa dipakai memberi
  bagian waktu 0.
- Di ronde terakhir skor dikali 2 **setelah** dibulatkan.
- Pemain yang sampai tidak pernah mendapat kurang dari 50.
- **Rincian yang ditampilkan** selalu pas jumlahnya: bagian langkah
  dibulatkan ke kelipatan 10; bagian waktu adalah jumlah kedua bagian yang
  sudah dibulatkan (minimal 50) dikurangi bagian langkah itu; potongan adalah
  yang benar-benar dipotong, jadi bisa kurang dari 150 bila batas minimal 50
  menahannya. Dengan begitu "Langkah + Waktu − Petunjuk" di layar selalu sama
  dengan skor sebelum dikali 2, dan skor itu selalu sama dengan rumus di atas.

Contoh, ronde 3 menit, rute tersingkat di antara yang sampai 3 langkah:

| Pemain | Sampai setelah | Langkah | Petunjuk | Hitungan | Skor | Tampil sebagai |
|---|---|---|---|---|---|---|
| A | 1:00 | 4 | tidak | 375 + 333 = 708 | 710 | Langkah 380 · Waktu 330 |
| B | 2:00 | 3 | ya | 500 + 167 − 150 = 517 | 520 | Langkah 500 · Waktu 170 · Petunjuk −150 |

Di ronde terakhir A mendapat 1.420 dan B 1.040.

Hasil ronde Balapan menampilkan, per pemain: langkah, waktu yang dipakai
sampai tiba (m:ss), poin ronde, ketiga bagian skor di bawahnya, tanda "×2" di
ronde terakhir, dan tanda "Petunjuk" pada pemain yang memakainya. Baris
diurutkan menurut skor ronde; skor sama diurutkan menurut siapa yang sampai
lebih dulu dan mendapat nomor urut yang sama, seperti di klasemen. Klasemen
sementara dan hasil akhir hanya menampilkan total.

##### Petunjuk

- Hanya di Balapan. Sekali per ronde, pemain yang masih berjalan boleh
  meminta petunjuk: **satu tautan di artikel yang sedang ia buka** yang
  membawanya lebih dekat ke tujuan. Harganya 150 poin di ronde itu.
- Tombol "Petunjuk" ada di sebelah tombol Kembali. Sebelum dipakai layar
  bertanya dengan menyebut harganya ("Petunjuk memotong 150 poin ronde ini.
  Pakai?", Ya atau Batal).
- **Cara mencari**, di browser pemain, lewat API Wikipedia yang sama dengan
  artikel (lihat ADR-0008 dan ADR-0015), paling lama 8 detik untuk seluruh
  pencarian:
  1. bila artikel yang dibuka menautkan langsung ke tujuan, petunjuknya
     tujuan itu sendiri;
  2. bila tidak, petunjuknya tautan paling awal di artikel yang artikelnya
     menautkan ke tujuan (diperiksa dari atas, paling banyak 300 tautan).
     Wikipedia juga menghitung tautan yang tidak ditampilkan permainan
     (kotak navigasi, daftar rujukan, blok tersembunyi), jadi artikel calon
     dibuka dulu lewat jalur yang sama dengan pembaca dan hanya dipakai bila
     tujuan ada di antara tautan yang bisa diklik di sana. Paling banyak 3
     artikel calon dibuka; artikel itu masuk tembolok, jadi klik berikutnya
     langsung tampil;
  3. bila tidak ada, pencarian melihat satu langkah lebih jauh: sebuah tautan
     di artikel yang artikelnya menautkan ke sebuah **artikel perantara**
     yang menautkan ke tujuan. Artikel perantara diambil dari daftar artikel
     yang menautkan ke tujuan menurut Wikipedia (paling banyak 50, yang paling
     lama ada lebih dulu). Tautan calon dan artikel perantaranya dibuka dan
     diperiksa seperti di butir 2: perantara harus bisa diklik di artikel
     calon, dan tujuan harus bisa diklik di artikel perantara. Paling banyak
     4 artikel dibuka di tahap ini. Di tahap ini calon yang perantaranya
     paling jarang disebut tautan lain dicoba lebih dulu (perantara yang
     disebut banyak tautan biasanya berasal dari kotak navigasi), lalu
     menurut urutan di artikel. Petunjuknya tetap satu tautan di artikel yang
     sedang dibuka; artikel perantaranya tidak disebut;
  4. bila tidak ada, jawabannya "belum ada petunjuk".
- Jadi petunjuk melihat paling jauh tiga langkah ke depan (tautan, artikel
  perantara, tujuan). Pertanyaan ke Wikipedia dikirim beberapa sekaligus
  (paling banyak 3 kelompok tautan bersamaan, dan artikel calon dibuka
  bersamaan dengan perantaranya), tetapi jawabannya selalu dibaca menurut
  urutan yang sama, jawaban mana pun yang tiba lebih dulu: hasilnya tidak
  bergantung pada kecepatan jaringan.
- Yang diperiksa hanya tautan yang memang bisa diklik di tampilan artikel
  (Aturan inti butir 2). Artikel yang baru saja ditinggalkan pemain tidak
  dijadikan petunjuk, kecuali hanya itu yang memenuhi. Artikel terlarang
  tidak pernah dijadikan petunjuk, tautan calon, atau artikel perantara.
- **Kapan jatah terpakai:** hanya saat sebuah tautan ditemukan dan server
  menerima `hint:request` (ronde dan langkah harus masih yang sekarang;
  yang basi ditolak seperti langkah basi). Server mencatat pemakaiannya dan
  dari situ potongan dihitung. "Belum ada petunjuk", gagal, atau kehabisan waktu tidak memakai jatah dan
  tidak memotong apa pun.
- Selama petunjuk dicari dan dilaporkan ke server, pemain tetap di artikel
  itu: klik tautan dan tombol Kembali diabaikan. Server hanya diberi tahu
  bila pemain masih di artikel dan langkah tempat petunjuk dicari, dan tautan
  hanya ditampilkan bila itu masih berlaku saat jawaban server tiba. Jadi
  tidak ada potongan tanpa tautan yang ditunjukkan.
- Bila server menjawab bahwa petunjuk sudah terpakai (misalnya jawaban
  pertama hilang di jalan), tautan yang sudah ditemukan tetap ditampilkan.
  Begitu papan mencatat petunjuk pemain terpakai, layar tidak pernah
  menyebut jatahnya "tidak terpakai".
- Tombol "Ya" mati selama artikel belum siap.
- Setelah diterima, tautan itu digulir ke tengah layar dan ditandai (bingkai
  tebal, latar kuning) sampai pemain meninggalkan artikel itu, dan satu baris
  menyebutnya ("Coba tautan: {judul}"). Tombol lalu tampil sebagai "Petunjuk
  terpakai" sampai ronde selesai.
- Pesan lain: "Belum ada petunjuk dari artikel ini. Jatahmu tidak terpakai."
  dan "Petunjuk belum bisa diambil. Jatahmu tidak terpakai."
- **Yang terlihat orang lain:** papan (ponsel dan layar presenter) dan hasil
  ronde menandai pemain yang memakai petunjuk dengan tanda kecil "Petunjuk".
  Judul tautannya tidak pernah meninggalkan browser pemain itu: tidak dikirim
  ke server, tidak ke pemain lain, dan penonton langsung tidak melihat tanda
  apa pun di artikel.
- Host bisa mematikan petunjuk di pengaturan ("Petunjuk: Boleh / Tidak",
  bawaan Boleh). Bila mati, tombolnya tidak ada dan permintaan ditolak
  server. Pengaturan yang dikirim tanpa nilai ini dianggap Boleh.

#### Tim Lawan Waktu

- Cara bergerak sama dengan Balapan.
- Ronde berhasil hanya jika semua pemain aktif sampai sebelum timer habis.
- Kerja sama terjadi lewat suara dan lewat papan: artikel yang sedang dibuka
  tiap pemain terlihat oleh semua, dan rute pemain yang sudah sampai langsung
  terlihat oleh semua.
- Hasil sesi: jumlah ronde berhasil. Angka pendamping: total sisa waktu.

#### Estafet

- Tim berbagi satu posisi dan satu rute. Semua pemain melihat artikel yang
  sama dan bebas menggulir sendiri-sendiri.
- Urutan giliran diacak satu kali di awal sesi dan dipakai sampai sesi
  selesai. Pemain yang membuka ronde bergeser satu orang tiap ronde. Pemain
  yang masuk belakangan ditaruh di ujung urutan.
- Pemain yang mendapat giliran memilih satu tautan (atau Kembali). Posisi tim
  pindah, giliran berpindah ke pemain berikutnya.
- Tiap giliran dibatasi waktu (lihat Pengaturan). Kalau habis tanpa pilihan,
  giliran berpindah dan tidak ada langkah yang dihitung.
- Pemain yang bukan gilirannya bisa mengeklik tautan untuk mengirim **saran**.
  Saran tampil pada pemain yang sedang bergiliran sebagai daftar judul beserta
  nama pengusulnya, dan bisa diklik untuk langsung dipilih. Tiap pemain punya
  satu saran aktif; saran dihapus setiap kali posisi berpindah.
- Giliran pemain yang tidak aktif atau terputus dilewati.
- Ronde berhasil jika posisi tim mencapai artikel tujuan sebelum timer ronde
  habis. Angka pendamping: total langkah.

#### Tim Lawan Tim

- Tepat dua tim. Di lobi pemain dibagi acak dan seimbang; pemain boleh pindah
  tim sendiri di lobi, dan host boleh memindahkan pemain di lobi dan di antara
  ronde. Permainan baru bisa dimulai kalau tiap tim punya minimal satu pemain
  aktif.
- Cara bergerak sama dengan Balapan.
- Terhadap rekan setim berlaku aturan papan Tim Lawan Waktu (artikel yang
  sedang dibuka terlihat, rute yang sudah sampai terlihat). Terhadap tim lawan
  berlaku aturan papan Balapan.
- Ronde langsung berakhir begitu semua pemain aktif satu tim sampai; tim itu
  memenangkan ronde.
- Kalau timer habis lebih dulu, pemenangnya tim dengan bagian anggota yang
  sampai lebih besar (jumlah sampai dibagi jumlah pemain aktif). Kalau sama,
  ronde seri.
- Hasil sesi: tim dengan kemenangan ronde terbanyak. Kalau sama, sesi seri.
  Tidak ada ronde bernilai ganda di mode ini.

Butir di atas menjelaskan cara main **Serentak**. Host bisa memilih cara main
**Estafet** (estafet antar-tim) di lobi; pilihan ini, seperti mode, tidak bisa
diganti setelah ronde pertama dimulai.

##### Estafet antar-tim

- Pembagian tim, pindah tim, dan syarat mulai sama dengan Serentak: tiap tim
  minimal satu pemain aktif. Tim berisi satu pemain selalu memegang giliran.
- Tiap tim menjalankan estafetnya sendiri: satu posisi dan satu rute per tim,
  keduanya mulai dari artikel awal ronde menuju tujuan yang sama, pada saat
  yang sama.
- Di dalam satu tim berlaku aturan Estafet apa adanya: pemegang giliran
  memilih satu tautan (atau Kembali) lalu giliran berpindah; giliran dibatasi
  "Waktu per giliran" dan berpindah tanpa langkah kalau habis; rekan setim
  mengirim saran (satu saran aktif per pemain, pemegang giliran tidak
  mengirim); giliran pemain yang tidak aktif atau terputus dilewati; pembuka
  ronde bergeser satu orang tiap ronde di dalam timnya. Waktu giliran kedua
  tim berjalan sendiri-sendiri.
- Pemain hanya bisa melangkah dan memberi saran untuk timnya sendiri.
- Ronde langsung berakhir begitu posisi satu tim mencapai artikel tujuan; tim
  itu memenangkan ronde.
- Kalau timer habis (atau host mengakhiri ronde) dan belum ada tim yang
  sampai, ronde seri. Kalau kedua tim tercatat sampai, yang lebih dulu
  menang; pada saat yang persis sama, seri.
- Tim yang semua anggotanya terputus berhenti di tempat. Ronde berlanjut
  untuk tim lain sampai tim itu sampai, timer habis, atau semua pemain ronde
  terputus (ronde berakhir seperti timer habis).
- Hasil sesi sama dengan Serentak. Tidak ada poin perorangan.
- Tombol Kembali mengikuti Estafet: hanya pemegang giliran, dan ada atau
  tidaknya mengikuti pengaturan "Tombol Kembali" ronde itu (bawaannya: tidak
  ada di Professional).

### Apa yang terlihat selama ronde berjalan

| Informasi tentang pemain lain | Balapan | Tim Lawan Waktu | Estafet | Tim Lawan Tim |
|---|---|---|---|---|
| Jumlah langkah | Ya | Ya | Langkah tim | Ya, semua pemain |
| Sudah sampai atau belum | Ya | Ya | Tidak berlaku | Ya, semua pemain |
| Artikel yang sedang dibuka | Tidak, kecuali bagi pemain yang sudah sampai dan bagi yang ditandai menonton | Ya | Posisi bersama | Hanya rekan setim; yang ditandai menonton melihat kedua tim |
| Rute pemain yang sudah sampai | Tidak | Ya | Rute bersama | Hanya rekan setim; yang ditandai menonton melihat kedua tim |

Di Balapan, artikel disembunyikan supaya tidak ada yang meniru rute. Pemain
yang ikut ronde dan sudah sampai tidak bisa meniru lagi, jadi sejak langkah
yang membuatnya sampai ia melihat artikel yang sedang dibuka tiap pemain lain
di papan, diperbarui langsung. Rute pemain lain tetap tidak dikirim. Pemain
yang belum sampai dan peserta ronde yang tersingkir karena terputus melewati
masa tenggang (juga setelah ia tersambung lagi) tetap tidak melihatnya. Di Tim
Lawan Tim pemain yang sudah sampai tetap hanya melihat rekan setim, karena ia
masih bisa membisikkan posisi tim lawan ke timnya.

Anggota berperan pemain yang ditandai "Menonton" sebelum ronde dimulai tidak
ikut ronde itu dan tidak punya rute sendiri untuk ditiru. Sejak hitung mundur
ronde ia menerima artikel yang sedang dibuka setiap peserta: di Balapan semua
pemain, di Tim Lawan Tim (Serentak) kedua tim, punya tim atau tidak. Tanda itu
hanya bisa diubah di lobi dan di antara ronde, jadi selalu lebih tua daripada
ronde yang sedang berjalan. Layar presenter bukan penonton semacam ini:
layarnya dibaca seisi ruangan, jadi tetap tidak menerima judul itu.

Yang masuk setelah ronde dimulai, dan yang sedang terputus saat ronde dimulai
lalu tersambung lagi, tidak bertanda menonton dan tidak mendapat apa pun dari
aturan ini: di Balapan hanya jumlah langkah dan status sampai, di Tim Lawan
Tim hanya rekan setimnya. Masuk ke ruang tidak memerlukan izin siapa pun; kalau
itu cukup untuk melihat semua artikel, pemain yang sedang berjalan tinggal
membuka tab kedua dengan kode ruang.

Kompromi yang diterima: penonton melihat rute lawan secara langsung, jadi
perangkat kedua seorang pemain yang sudah ditandai "Menonton" di lobi (atau
penonton yang duduk di sebelah pemain) bisa membocorkan rute. Game tidak
mencoba mencegahnya. Tanda "(menonton)" terlihat semua orang di daftar pemain
sebelum ronde dimulai, jadi host melihat siapa yang menonton.

#### Menonton langsung

Orang yang tidak sedang bergerak di ronde (sudah sampai, menonton, masuk
terlambat) dan menerima judul artikel yang sedang dibuka seorang pemain yang
masih berjalan, menonton pemain itu secara langsung: artikel yang sama,
digulir ke bagian yang sedang dibaca pemain itu, dan tautan yang diklik
pemain itu ditandai sebentar sebelum artikel berikutnya terbuka.

- **Siapa yang boleh ditonton** sama persis dengan baris "Artikel yang sedang
  dibuka" di tabel di atas, tidak lebih: di Balapan pemain yang sudah sampai
  menonton siapa pun yang masih berjalan; di Tim Lawan Tim (Serentak) hanya
  rekan setim; di Tim Lawan Waktu seluruh tim. Yang ditandai "Menonton"
  sebelum ronde dimulai menonton sejak ronde dimulai siapa pun yang masih
  berjalan: di Balapan semua pemain, di Tim Lawan Tim (Serentak) pemain kedua
  tim. Yang masuk terlambat hanya mendapatkannya di mode yang memang sudah
  memberinya judul itu (Tim Lawan Waktu, dan rekan setim di Tim Lawan Tim).
  Estafet, Estafet antar-tim, dan layar presenter tidak berubah.
- **Tanpa memilih.** Begitu ada yang bisa ditonton, layar langsung menonton
  satu pemain yang dipilih acak. Kalau pemain itu sampai, terputus, atau
  tersingkir dari ronde, layar pindah ke pemain lain secara acak; kalau tidak
  ada lagi, layar kembali ke tampilan menunggu dengan papan. Tombol kecil
  "Ganti pemain" pindah ke pemain lain dan tidak muncul kalau hanya ada satu.
- **Hanya menonton.** Artikelnya dimuat oleh browser penonton sendiri lewat
  jalur yang sama dengan artikel pemain. Tautannya tidak bisa diklik dan tidak
  ada tombol Kembali; penonton tidak bisa menggerakkan siapa pun.
- **Yang diteruskan server** hanya posisi baca pemain yang sedang berjalan:
  nomor blok teratas yang terlihat di badan artikel, seberapa jauh blok itu
  sudah terlewati (0 sampai 1), dan jumlah langkah saat itu. Paling banyak
  kira-kira empat kali per detik dan hanya kalau berubah. Server tidak pernah
  meneruskan isi artikel, tidak menyimpan posisi itu, dan hanya mengirimnya ke
  orang seruangan yang saat itu boleh melihat judul artikel pemain tersebut
  dan tidak sedang berjalan sendiri. Identitas pengirim ditentukan server.
- **Rute pemain yang ditonton** tetap tidak dikirim sebelum ronde berakhir.
  Yang tampil sebagai "Rute sejauh ini" adalah judul-judul yang sempat dilihat
  layar penonton itu sendiri; bagian yang tidak sempat terlihat ditandai "…".
- **Tata letak.** Di layar selebar 1024 px ke atas artikel yang ditonton
  mengisi area utama, dengan panel samping: siapa yang ditonton, jumlah
  langkahnya, tujuan, sisa waktu, "Ganti pemain", rute sejauh ini, dan papan.
  Di layar yang lebih sempit semuanya satu kolom: baris ringkas di atas
  artikel, papan di bawahnya.
- Bila pengguna meminta gerak dikurangi (`prefers-reduced-motion`), artikel
  melompat ke posisi baca alih-alih menggulir halus. Bila artikel gagal
  dimuat, pesan gagal dengan "Coba lagi" tampil dan papan tetap ada.

Di Estafet antar-tim tabelnya berbeda, karena yang bergerak adalah tim:

| Informasi | Tim sendiri | Tim lawan |
|---|---|---|
| Jumlah langkah tim | Ya | Ya |
| Sudah sampai atau belum | Ya | Ya |
| Artikel yang sedang dibuka tim | Ya | Tidak |
| Rute tim | Ya | Tidak |
| Siapa yang bergiliran dan sisa waktu giliran | Ya | Tidak |
| Saran | Ya | Tidak |

Di semua mode, rute lengkap setiap pemain (di Estafet antar-tim: rute tiap
tim) dibuka untuk semua orang di layar hasil ronde. Server tidak boleh mengirim informasi yang bertanda "Tidak" ke
perangkat pemain sebelum ronde berakhir.

Orang yang tidak ikut ronde (penonton, yang masuk terlambat, dan yang kembali
setelah melewati masa tenggang) hanya melihat, tidak bisa bergerak atau
mengirim saran:

| Mode | Yang dilihat orang yang tidak ikut ronde |
|---|---|
| Balapan | Yang ditandai menonton: jumlah langkah, status sampai, dan artikel yang sedang dibuka tiap pemain (tanpa rute); layarnya menonton langsung. Yang masuk terlambat atau kembali setelah terputus: hanya jumlah langkah dan status sampai, seperti lawan |
| Tim Lawan Waktu | Sama dengan pemain aktif (tidak ada rahasia) |
| Estafet | Artikel bersama, rute, giliran, dan saran, seperti pemain aktif |
| Tim Lawan Tim | Yang ditandai menonton: artikel yang sedang dibuka pemain kedua tim dan rute yang sudah sampai, punya tim atau tidak; layarnya menonton langsung. Yang masuk terlambat atau kembali setelah terputus melihat seperti rekan setimnya |
| Tim Lawan Tim, Estafet antar-tim | Sama: yang sudah punya tim melihat estafet timnya seperti rekan setim (tanpa giliran); penonton tanpa tim hanya melihat jumlah langkah dan status sampai kedua tim |

Layar presenter (perangkat host maupun perangkat tamu yang ditunjuk host)
menerima yang boleh dilihat seisi ruangan (di Balapan dan Tim Lawan Tim: jumlah langkah dan status sampai, tanpa artikel yang diterima penonton), dengan satu pengecualian: di Estafet antar-tim layar presenter menerima, untuk kedua tim,
judul artikel yang sedang dibuka, judul-judul rute sejauh ini, siapa yang
bergiliran, sisa waktu giliran, jumlah langkah, dan jumlah saran (bukan isi
saran). Layar itu terlihat seisi ruangan, jadi lewat layar presenter posisi
tim lawan ikut terlihat; host yang ingin posisi tetap rahasia tidak memajang
layar presenter di cara main ini.

Karena layar presenter menerima lebih banyak daripada seorang pemain, **hanya
host yang menentukan perangkat mana yang menjadi layar presenter**. Anggota
ruang tidak bisa menjadikan perangkatnya sendiri layar presenter: kalau bisa,
pemain cukup bergabung dari perangkat kedua, memilih peran itu, dan mengintip
posisi tim lawan. Server menolak permintaan dari siapa pun selain host dengan
`not-host`, termasuk permintaan untuk diri sendiri. Anggota yang sedang terputus tidak bisa dijadikan layar, supaya kursi dan skornya tidak hilang. Pasangan artikel dan
artikel terlarang ronde yang belum dimainkan tetap hanya dikirim ke host,
bukan ke layar presenter tamu.

### Mode presenter

Retro berlangsung tatap muka, jadi ruang bisa punya layar bersama di
proyektor atau TV: perangkat host sendiri, atau perangkat lain yang bergabung
ke ruang.

- **Perangkat host.** Di lobi host memilih untuk perangkatnya sendiri **Ikut
  main** (tampilan pemain biasa) atau **Layar presenter**.
- **Perangkat tamu.** Perangkat yang akan menjadi layar bergabung seperti
  pemain biasa dengan sebuah nama (misalnya "Layar") dan muncul di daftar
  pemain. Di daftar itu host menekan **Jadikan layar** pada namanya; perangkat
  itu langsung berganti ke tampilan presenter. **Kembalikan jadi pemain**
  mengembalikannya ke tampilan pemain. Di dekat pilihan "Perangkat ini" lobi
  host menampilkan petunjuknya: "Mau layar besar di perangkat lain? Gabungkan
  perangkat itu ke ruang, lalu tekan Jadikan layar." Dengan cara ini layar
  berjalan di browser lain sementara host mengatur ruang, dan boleh ikut main,
  dari perangkatnya sendiri.
- Hanya host yang menunjuk dan mencabut layar presenter; anggota lain tidak
  bisa memilih peran itu untuk dirinya (alasannya ada di bagian visibilitas di
  atas). Semua orang melihat perangkat mana yang menjadi layar: namanya tampil
  terpisah dari daftar pemain dengan tanda "Layar presenter".
- Penunjukan bisa diubah di lobi, di antara ronde, dan di hasil akhir; tidak
  selama pembukaan ronde atau ronde berjalan. Tombolnya ada di daftar pemain
  lobi dan di daftar "Pemain ronde berikutnya" di hasil ronde. "Jadikan
  layar" ditawarkan di tampilan pemain host; kalau perangkat host sendiri
  sedang menjadi layar presenter, di sana hanya ada "Kembalikan jadi pemain"
  untuk layar tamu (host beralih ke "Ikut main" dulu untuk menunjuk layar
  baru).
- Satu ruang paling banyak punya 3 layar presenter, termasuk perangkat host
  kalau host memakainya.
- Layar presenter tidak ikut bermain dan tidak dihitung sebagai pemain: tidak
  masuk kapasitas ruang, tim, urutan giliran, syarat ronde, skor, maupun
  riwayat permainan. Penonton tetap dihitung dalam kapasitas seperti
  sebelumnya. Karena perangkat tamu bergabung dulu sebagai pemain, ruang harus
  punya kursi kosong saat ia bergabung; setelah ditunjuk, kursinya bebas lagi.
  Mengembalikan layar menjadi pemain butuh kursi kosong; di Tim Lawan Tim ia
  masuk ke tim yang lebih kecil.
- **Kendali ruang selalu di perangkat host**, entah host ikut main, menonton,
  atau perangkatnya sendiri menjadi layar presenter: pengaturan, Mulai, Akhiri
  ronde, Ronde berikutnya, Akhiri sesi, Main lagi, menonton, susunan tim, dan
  penunjukan layar. Layar presenter tamu hanya menampilkan: tidak ada satu pun
  kendali itu di sana, dan server menolaknya dengan `not-host`. Yang ada di
  setiap layar presenter adalah kendali tampilan yang hanya berlaku di layar
  itu: "Lewati" dan "Putar ulang" tayangan ulang rute, "Tonton perjalanan",
  dan "Tutup". Di ponsel host, Akhiri ronde ada di papan (buka "Lihat papan"),
  dan Ronde berikutnya / Akhiri sesi di akhir halaman hasil ronde.
- Tampilan host tidak berubah karena ada layar presenter tamu: host yang ikut
  main atau menonton menerima persis yang diterima pemain atau penonton lain.

| Peran perangkat | Siapa | Ikut ronde | Kendali ruang | Yang diterima |
|---|---|---|---|---|
| Pemain | Siapa pun yang bergabung | Ya | Hanya kalau ia host | Tabel pemain di atas |
| Penonton | Pemain yang ditandai menonton | Tidak | Hanya kalau ia host | Tabel orang yang tidak ikut ronde |
| Layar presenter host | Host, atas pilihannya sendiri | Tidak | Ya | Tampilan presenter |
| Layar presenter tamu | Anggota yang ditunjuk host | Tidak | Tidak ada | Tampilan presenter yang sama, tanpa pasangan dan larangan ronde mendatang |

- Layar presenter hanya menampilkan informasi yang boleh dilihat seisi
  ruangan, sesuai tabel di atas. Di Balapan dan Tim Lawan Tim itu berarti
  jumlah langkah dan status sampai; di Tim Lawan Waktu ditambah artikel yang
  sedang dibuka tiap pemain; di Estafet artikel bersama itu sendiri; di
  Estafet antar-tim judul artikel dan rute kedua tim (lihat pengecualian di
  atas), tanpa isi artikel.
- Isi layar per tahap:

| Tahap | Yang tampil di layar presenter |
|---|---|
| Lobi | Kode ruang berukuran besar, kode QR dan tautan undangan, daftar pemain yang sudah masuk, pengaturan |
| Pembukaan ronde | Artikel awal dan tujuan, kesulitan, hitung mundur |
| Bermain | Timer, artikel tujuan, papan semua pemain; di Estafet artikel bersama, siapa yang bergiliran, sisa waktu giliran, dan saran; di Estafet antar-tim dua kolom tim, masing-masing dengan judul artikel sekarang (minimal 28 px), rute sejauh ini, siapa yang bergiliran dan sisa waktunya, dan jumlah langkah |
| Hasil ronde | Hasil menurut mode, rute setiap pemain (di Estafet antar-tim satu jalur per tim), klasemen atau skor tim; atas pilihan host, tayangan ulang perjalanan satu pemain |
| Hasil akhir | Pemenang atau skor tim |

- **Tayangan ulang perjalanan.** Di hasil ronde, tiap jalur pemain di
  tayangan ulang rute punya tombol "Tonton perjalanan". Siapa pun yang
  berdiri di depan layar presenter itu (layar host maupun layar tamu)
  menekannya dan layar itu memutar ulang seluruh ronde pemain itu di tempat tayangan
  ulang rute: tiap artikel yang ia buka tampil, digulir seperti ia
  menggulirnya, tautan yang ia klik ditandai sebentar, lalu artikel berikutnya
  terbuka, sampai artikel terakhirnya.
  - Hanya ada di mode yang memberi tiap pemain artikelnya sendiri: Balapan,
    Tim Lawan Waktu, dan Tim Lawan Tim (Serentak). Estafet dan Estafet
    antar-tim tidak berubah. Pemain yang tidak melangkah tidak punya tombol.
  - Layar menampilkan artikel pemain itu (permukaan baca putih, huruf serif,
    tautan tidak bisa diklik), avatar dan namanya, "Langkah n dari m", judul
    yang sudah dilewati, dan tombol "Putar ulang" dan "Tutup". "Tutup" kembali
    ke tayangan ulang rute.
  - Lebih cepat dari aslinya: jeda tanpa gerakan dipotong menjadi paling lama
    0,6 detik, lalu seluruh perjalanan dipercepat (tidak pernah diperlambat)
    sampai lamanya sekitar 30 detik. Tiap artikel tampil minimal 1,2 detik dan
    tanda tautan 0,7 detik; kalau jumlah artikelnya membuat waktu minimal itu
    saja melebihi 30 detik, tayangan berjalan selama waktu minimal itu.
    Langkah Kembali membuka artikel sebelumnya tanpa tanda. Artikel tanpa
    posisi baca yang terekam tampil dari atas selama waktu minimalnya. Dengan
    `prefers-reduced-motion` gulirannya melompat, tidak meluncur.
  - Kalau perjalanan tidak bisa diambil atau sebuah artikel gagal dimuat,
    layar menampilkan pesan singkat dengan "Tutup"; tayangan ulang rute tetap
    bisa dipakai. Meninggalkan hasil ronde menutup tayangan.
  - Ini satu-satunya saat layar presenter menampilkan isi artikel pemain, dan
    hanya **setelah** ronde selesai, ketika semua rute sudah terbuka untuk
    seisi ruangan. Selama ronde berjalan layar presenter tidak pernah
    menampilkan isi artikel pemain (artikel bersama Estafet tetap seperti di
    atas). Server menyimpan rekaman hanya untuk ronde terakhir; lihat
    ADR-0006.
- Dirancang untuk layar lebar (1280×720 ke atas) dan terbaca dari beberapa
  meter: artikel tujuan, timer, dan nama pemain berukuran besar.
- Kalau host presenter terputus melewati masa tenggang, peran host pindah
  seperti biasa dan ruang berjalan tanpa layar presenter itu sampai host baru
  memilihnya. Peran host tidak pernah pindah ke layar presenter tamu.
- Layar presenter tamu yang terputus mengikuti aturan sambung ulang yang
  sama: dalam masa tenggang ia kembali ke kursinya sebagai layar presenter;
  lewat masa tenggang kursinya dihapus, di tahap mana pun. Ronde tidak pernah
  menunggu layar presenter.

### Keadaan tepi

- Pemain yang sudah sampai tetap dihitung sampai walaupun kemudian terputus.
- Syarat "semua pemain aktif sampai" hanya terpenuhi kalau minimal satu
  pemain memang sudah sampai. Tim atau ruang yang semua pemainnya terputus
  tidak pernah menang atau berhasil karenanya.
- Kalau tidak ada lagi pemain aktif yang belum sampai dan belum ada yang
  sampai, ronde berakhir seperti timer habis.
- Saat timer habis di Tim Lawan Tim, pembagi tiap tim adalah pemain yang
  aktif di awal ronde dikurangi yang terputus sebelum sampai.
- Kalau di Tim Lawan Tim ada tim tanpa pemain aktif saat ronde berikutnya
  akan dimulai, tombol "Ronde berikutnya" tidak bisa ditekan sampai host
  memindahkan pemain atau mengakhiri sesi.

### Pengaturan ronde

Hanya host yang bisa mengubah pengaturan, di lobi dan di antara ronde (untuk
ronde yang belum dimainkan).

| Pengaturan | Pilihan | Bawaan |
|---|---|---|
| Mode | Balapan, Tim Lawan Waktu, Estafet, Tim Lawan Tim | Balapan |
| Tema (satu untuk seluruh sesi) | Campuran, salah satu tema bawaan, atau tema buatan pengguna | Campuran |
| Jumlah ronde | 1 sampai 10 | 3 |
| Cara mengatur | Sama untuk semua ronde, atau atur per ronde | Sama untuk semua |
| Kesulitan (per ronde) | Easy, Medium, Hard, Professional | Medium |
| Timer ronde (per ronde) | 1:00 sampai 10:00, kelipatan 0:30 | Mengikuti kesulitan |
| Artikel (per ronde) | Acak dari daftar kesulitan (atau dari tema, bila tema dipilih), atau pilihan host | Acak |
| Tombol Kembali (per ronde) | Ikut kesulitan, Boleh, Tidak | Ikut kesulitan |
| Cari di halaman (per ronde) | Boleh, Tidak | Boleh |
| Artikel terlarang (per ronde) | 0 sampai 3 judul artikel | Tidak ada |
| Cara main tim (Tim Lawan Tim) | Serentak, Estafet | Serentak |
| Waktu per giliran (Estafet, dan Tim Lawan Tim dengan cara main Estafet) | 10, 15, 20, atau 30 detik | 20 detik |
| Petunjuk (Balapan) | Boleh, Tidak | Boleh |
| Lanjut otomatis (satu untuk seluruh sesi) | Mati, Nyala | Mati |

Timer bawaan:

| Kesulitan | Balapan, Tim Lawan Waktu, Tim Lawan Tim (Serentak) | Estafet, Tim Lawan Tim (Estafet) |
|---|---|---|
| Easy | 2:00 | 4:00 |
| Medium | 3:00 | 5:00 |
| Hard | 4:00 | 6:00 |
| Professional | 5:00 | 7:00 |

**Tombol Kembali** dan **Artikel terlarang** adalah bagian pengaturan per
ronde: dengan "Sama untuk semua ronde" keduanya berlaku di semua ronde yang
belum dimainkan, dengan "Atur per ronde" tiap ronde punya nilainya sendiri,
persis seperti kesulitan dan timer. Keduanya berlaku di keempat mode, termasuk
kedua cara main estafet, dan bisa diubah di antara ronde untuk ronde yang
belum dimainkan. Pengaturan yang dikirim tanpa kedua nilai ini dianggap "Ikut
kesulitan" dan tanpa artikel terlarang.

- **Tombol Kembali.** "Ikut kesulitan" berarti aturan kesulitan ronde itu
  (Professional tanpa Kembali, yang lain dengan Kembali); "Boleh" dan "Tidak"
  menggantikannya ke arah mana pun. Aturan Kembali yang bukan soal kesulitan
  tidak berubah: di estafet hanya pemegang giliran yang bisa Kembali. Server
  yang memutuskan (langkah Kembali yang tidak boleh ditolak); layar hanya
  menyembunyikan tombolnya. Di bawah pilihan ada satu baris yang menyebut
  aturan yang berlaku untuk kesulitan ronde itu.
- **Artikel terlarang.** Host menambah judul lewat pencarian yang sama dengan
  pemilih pasangan. Judul diperiksa di browser host: harus artikel yang ada di
  ruang nama utama, disimpan dengan judul bakunya (setelah pengalihan), tidak
  boleh ganda, paling banyak 3. Di bawahnya tertulis "Ronde bisa jadi jauh
  lebih sulit." Tidak ada pemeriksaan apakah tujuan masih bisa dicapai: itu
  pilihan host.
- **Awal dan tujuan tidak bisa dilarang.** Untuk pasangan pilihan host,
  pengaturan yang melarang artikel awal atau tujuan ronde itu ditolak server
  dan host membaca "Artikel awal atau tujuan tidak boleh dilarang." Untuk
  pasangan acak (dari daftar atau tema), server mengundi ulang beberapa kali
  untuk mencari pasangan yang awal dan tujuannya tidak terlarang; bila tidak
  dapat, larangan atas artikel awal atau tujuan itu gugur untuk ronde itu
  saja. Daftar larangan yang berlaku selalu ikut di data ronde.
- **Yang terlihat.** Daftar larangan yang berlaku terlihat semua orang di
  ruang (pemain, penonton, layar presenter) sejak pembukaan ronde: di layar
  pembukaan, dan selama bermain di satu baris dekat tujuan ("Dilarang:
  Indonesia, Jakarta"). Sebelum ronde dimulai, tamu hanya melihat jumlahnya
  ("2 terlarang"), bukan judulnya. Di tabel "Atur per ronde", ronde yang punya
  larangan atau aturan Kembali sendiri diberi tanda ringkas.
- **Di artikel.** Tautan ke artikel terlarang tampil sebagai teks dicoret
  berwarna redup, tidak bisa diikuti, dengan keterangan "Artikel terlarang di
  ronde ini". Ini berlaku di semua tempat artikel tampil: layar pemain,
  menonton langsung, estafet, dan tayangan ulang perjalanan. Petunjuk tidak
  pernah menunjuk tautan terlarang dan tidak menghitung jalan lewat artikel
  terlarang.
- **Pengalihan.** Browser memuat artikel dulu dan mengirim judul bakunya,
  jadi tautan yang mengalihkan ke artikel terlarang tetap dihentikan server
  walau teks tautannya berbeda. Pemain membaca "Artikel itu dilarang di ronde
  ini.", tetap di artikel semula, dan langkahnya tidak dihitung.

**Cari di halaman** juga bagian pengaturan per ronde, di sebelah Tombol
Kembali di formulir "Sama untuk semua ronde" maupun di tabel "Atur per ronde",
dan berlaku di keempat mode. Pengaturan yang dikirim tanpa nilai ini dianggap
"Boleh".

- **Yang dilakukan.** Di ronde dengan "Tidak", selama ronde itu dimainkan,
  layar di ruang itu (pemain, penonton, layar presenter) menahan pintasan cari
  bawaan browser: Ctrl+F dan Cmd+F, F3 dan Shift+F3, Ctrl+G, Cmd+G, dan
  Cmd+Shift+G, serta cari cepat "/" dan "'" (Firefox) bila fokus tidak sedang
  di kolom isian. Pemain membaca "Mencari di halaman dilarang di ronde ini.",
  paling sering sekali tiap 2 detik; pemberitahuan itu hilang sendiri setelah
  beberapa detik.
- **Kapan tidak.** Pintasan tidak pernah ditahan di luar fase bermain (lobi,
  pembukaan, hasil ronde, hasil akhir, beranda) atau di ronde yang
  membolehkannya, dan "/" serta "'" selalu bisa diketik di kolom isian.
  Pendengar tombol hanya terpasang selama ronde seperti itu dimainkan.
- **Ini aturan main, bukan pengaman.** Menu cari bawaan browser dan "Cari di
  halaman" di ponsel tidak bisa dikunci dari sebuah halaman web, jadi pemain
  yang berniat tetap bisa mencari. Server tidak memeriksa, tidak mencatat, dan
  tidak melaporkan apa pun soal ini. Di bawah pilihan "Tidak" tertulis:
  "Pintasan Ctrl+F / Cmd+F dimatikan. Menu cari bawaan browser tidak bisa
  dikunci."
- **Yang terlihat.** Ronde yang melarang diberi tanda "Cari: tidak" di tabel
  per ronde dan di ringkasan tamu. Di layar pembukaan dan selama bermain, di
  dekat tujuan, semua orang membaca "Cari di halaman dilarang" (di layar
  presenter minimal 28 px).

Mode dan cara main tim hanya bisa diganti di lobi sebelum ronde pertama atau
setelah sesi selesai. Cara main tim hanya berlaku di Tim Lawan Tim; di mode
lain server selalu menyimpannya sebagai Serentak, dan pengaturan yang dikirim
tanpa nilai ini dianggap Serentak. Nilai lain ditolak server.

### Tema

Tema menentukan dari mana pasangan "acak" diambil. Tanpa tema ("Campuran")
pasangan diambil dari daftar umum, seperti sebelum tema ada.

- Tema berlaku untuk seluruh sesi, bukan per ronde. Seperti kesulitan, tema
  boleh diganti di lobi dan di antara ronde; penggantian hanya memengaruhi
  ronde yang belum dimainkan. Selama ronde berjalan tema tidak bisa diganti.
- Pengaturan menyimpan **id tema**, bukan namanya. Pengaturan yang dikirim
  tanpa tema dianggap Campuran. Id yang tidak dikenal server ditolak
  (`invalid-settings`; tema ruang itu sendiri yang sudah hilang ditolak dengan
  `theme-unavailable`); id yang bukan teks 1 sampai 64 karakter ditolak sebagai
  pesan tidak sah.
- Tema bawaan ada sembilan, satu per kelompok topik daftar kurasi: Geografi,
  Tokoh, Makanan & Minuman, Sains, Sejarah, Olahraga, Budaya, Teknologi, Alam.
  Id-nya tetap, berbentuk `bawaan:<kelompok>` (misalnya `bawaan:makanan`).
- Pasangan tema bawaan disiapkan sebelum rilis dengan aturan yang sama dengan
  daftar umum (ambang tautan masuk, artikel awal tidak menautkan langsung ke
  tujuan), tetapi **artikel awal dan tujuan sama-sama dari tema itu**. Karena
  itu di dalam tema Professional memakai ambang Hard tanpa syarat "kelompok
  topik berbeda"; tombol Kembali tetap tidak ada.
- Dalam satu sesi, pasangan tidak diulang, dan artikel tujuan yang sudah
  pernah jadi tujuan dihindari selama masih ada pilihan lain. Bila semua
  pasangan tema untuk kesulitan itu sudah terpakai, tema mulai dari awal.
- Bila sebuah tema punya kurang dari 8 pasangan untuk suatu kesulitan,
  kesulitan itu dikosongkan dan ronde memakai pasangan dari **kesulitan
  terdekat di tema yang sama** yang punya pasangan (bila jaraknya sama, yang
  lebih mudah). Aturan dan timer ronde tetap mengikuti kesulitan yang dipilih
  host. Server tidak pernah diam-diam mengambil pasangan dari tema lain atau
  dari daftar umum. Host diberi tahu di bawah pilihan tema bila ronde yang
  akan dimainkan memakai pasangan dari kesulitan lain.
- Pasangan pilihan host untuk sebuah ronde tetap dipakai apa adanya, walaupun
  artikelnya di luar tema.
- Semua pemain dan layar presenter melihat nama tema: di ringkasan pengaturan
  pemain, dan di baris atas lobi presenter (misalnya "Balapan · Tema Makanan &
  Minuman · 3 ronde"). Daftar tema yang bisa dipilih (id, nama, keterangan,
  jumlah artikel) dikirim server saat browser tersambung; pasangannya tidak
  pernah dikirim ke browser.
- **Memilih tema (host).** Di panel pengaturan, juga di antara ronde, bidang
  "Tema" menampilkan tema yang sedang dipakai sebagai kartu kecil: ikon, nama,
  dan satu baris isi (keterangan dan jumlah artikel, atau "Pasangan acak
  diambil dari semua topik." untuk Campuran), dengan tombol "Ganti tema".
  Catatan yang bergantung pada pilihan tetap di bawah kartu itu. Tombol itu
  membuka dialog "Pilih tema": dialog modal yang menahan fokus di dalamnya,
  ditutup dengan Escape atau tombol "Tutup", lalu mengembalikan fokus ke
  tombol "Ganti tema"; halaman di belakangnya tidak bergulir dan tertutup
  warna rata. Di layar selebar 640px atau kurang dialog memenuhi layar; di
  layar lebih lebar ia berupa panel di tengah (paling lebar 880px, paling
  tinggi 85% tinggi layar) yang isinya bergulir di dalam. Lobi di perangkat
  presenter memakai dialog yang sama.
- Dialog punya dua tab: "Tema bawaan" dan "Buatan pengguna" (tab kedua, dan
  deretan tabnya, tidak ada bila server tanpa penyimpanan). Tab "Tema bawaan"
  berisi kartu Campuran lalu kartu tiap tema bawaan, dua per baris di ponsel
  dan tiga atau empat di layar lebih lebar. Tiap kartu berisi ikon di petak
  berwarna, nama, keterangan, dan jumlah artikel. Kartu tema yang sedang
  dipakai diberi bingkai kuning dan tanda centang. Menekan sebuah kartu
  memilih tema itu, menutup dialog, dan mengirim pengaturan seperti perubahan
  lain di panel.
- **Ikon.** Ikon adalah gambar garis satu warna yang digambar di klien, bukan
  dari pustaka, dan hanya hiasan (nama tema selalu ada di sampingnya). Ada 18:
  sepuluh untuk Campuran dan tema bawaan (acak, peta, tokoh, mangkuk, labu
  kimia, candi, bola, topeng, cip, daun) dan delapan umum (bintang, buku, not
  musik, film, hati, bendera, jejak kaki hewan, roket). Ikon dan warna petak
  tema bawaan ditentukan klien dari id temanya, jadi peristiwa `hello` tidak
  berubah; tema bawaan yang id-nya belum dikenal klien memakai ikon buku.
- Tema buatan pengguna dijelaskan di bagian berikut.

#### Tema buatan pengguna

Diputuskan pemilik produk: siapa pun yang masuk dengan Google boleh membuat
tema, dan semua tema buatan pengguna **terbuka untuk umum**: host mana pun,
masuk atau tidak, bisa mencari dan memakainya. Alasannya ada di ADR-0010.

- **Isi tema:** nama (3 sampai 40 karakter), keterangan (boleh kosong, paling
  banyak 120 karakter), satu ikon dari 18 ikon yang tersedia (bila tidak
  dikirim: buku; nilai di luar daftar ditolak), dan 8 sampai 60 judul artikel (tiap judul 1 sampai
  255 karakter). Spasi di tepi dibuang dan spasi beruntun dijadikan satu;
  karakter kendali ditolak; judul yang sama dua kali ditolak, dibandingkan
  dengan normalisasi judul yang sama dengan permainan. Judul harus berupa
  judul artikel biasa: ditolak bila memuat `|`, `#`, `<`, `>`, `[`, `]`, `{`,
  `}`, `../`, atau karakter format yang tak terlihat, bila diawali `:` atau
  `/`, bila diawali nama ruang nama (misalnya `Pengguna:` atau `Istimewa:`),
  dan bila diawali kode bahasa dua atau tiga huruf yang langsung disambung
  titik dua tanpa spasi (misalnya `en:Foo`). Judul seperti "Star Wars:
  Episode IV" tetap diterima. Satu akun paling banyak punya 30 tema yang
  masih ada.
- **Id tema** berbentuk `u:<uuid>`; tema bawaan tetap `bawaan:<kelompok>`.
- **Mencari dan memakai (lobi, host):** tab "Buatan pengguna" di dialog
  "Pilih tema" berisi kotak cari (nama, tanpa membedakan huruf besar dan
  kecil; pencarian dikirim setelah ketikan berhenti sejenak), saringan "Tema
  saya" bila host sedang masuk, lalu kartu tiap tema: ikon pilihan pembuatnya
  di petak yang warnanya ditentukan dari id tema, nama, keterangan, dan "n
  artikel · oleh {pemilik}". Daftar diurutkan dari yang terbaru, 20 per
  halaman. Halaman berikutnya dimuat sendiri saat ujung daftar tergulir ke
  dalam tampilan dialog; di ujung daftar juga ada tombol "Muat lagi" untuk
  yang tidak menggulir (papan ketik, pembaca layar, atau browser tanpa
  IntersectionObserver), dan setelah ditekan fokus pindah ke kartu pertama
  yang baru. Selama halaman dimuat tertulis "Memuat…"; setelah halaman
  terakhir "Sudah semua."; bila gagal, pesan galat dengan tombol "Coba lagi",
  tanpa percobaan ulang otomatis. Hanya satu halaman yang diminta pada satu
  waktu, dan jawaban untuk pencarian yang sudah diganti dibuang. Menekan
  sebuah kartu memakai tema itu dan menutup dialog; kartu di panel pengaturan
  lalu menampilkan nama dan ikonnya. Ruang yang dibuka ulang dan sudah memakai
  tema buatan pengguna menanyakan tema itu sekali untuk ikonnya; bila gagal,
  kartunya memakai ikon buku.
- **Pasangan tema buatan pengguna tidak disiapkan lebih dulu.** Saat ronde
  dimulai server mengundi artikel awal dan tujuan dari judul-judul tema itu
  (dua artikel berbeda), dengan aturan yang sama dengan tema bawaan: pasangan
  yang belum terpakai didahulukan, di antaranya yang tujuannya belum pernah
  jadi tujuan; bila semua sudah terpakai, tema mulai dari awal. Kesulitan
  hanya mengatur aturan dan timer ronde, dan panel pengaturan mengatakannya:
  "Tema buatan pengguna: tingkat kesulitan hanya mengatur waktu dan aturan
  ronde."
- **Tema saya:** dari baris akun di beranda, pengguna yang masuk membuka
  daftar temanya sendiri dengan "Ubah", "Hapus" (dengan konfirmasi), dan
  "Buat tema". Di penyunting, artikel ditambahkan satu per satu lewat kotak
  cari yang sama dengan pasangan pilihan host, dan ikon dipilih dari 18 ikon di
  bawah label "Ikon" (awalnya buku); tiap baris di daftar tema menampilkan
  ikonnya. Browser memeriksa tiap judul
  saat ditambahkan: artikelnya ada, berada di ruang nama utama, dan disimpan
  dengan judul resminya (setelah pengalihan). Judul yang sudah ada di daftar,
  tidak ditemukan, atau bukan artikel ditolak dengan pesan singkat. Penghitung
  menunjukkan "n dari 8–60".
- **Server tidak memeriksa apakah judul ada**, karena server tidak pernah
  menghubungi Wikipedia; ia hanya memeriksa bentuk. Permintaan yang dipalsukan
  bisa menyimpan judul yang tidak ada. Ronde dengan artikel seperti itu
  berjalan seperti pasangan pilihan host yang rusak: pemain melihat pesan
  "Artikel itu tidak ditemukan" dengan tombol "Coba lagi", tidak ada langkah
  yang dihitung, dan ronde berakhir saat waktu habis atau host menekan
  "Akhiri ronde". Ruang tidak macet.
- **Tema yang hilang:** bila tema yang sedang dipilih sebuah ruang dihapus
  (atau isinya turun di bawah 8 artikel), ronde berikutnya tidak dimulai dan
  host mendapat pesan "Tema ini sudah tidak tersedia. Pilih tema lain."
  (`theme-unavailable`). Ruang tetap bisa dipakai: host memilih tema lain atau
  Campuran lalu memulai lagi. Ronde yang sedang berjalan tidak terpengaruh,
  karena pasangannya sudah diundi. Nama tema di ruang adalah nama saat tema
  dipilih; perubahan nama baru terlihat setelah host memilih ulang.
- **Siapa boleh apa:** membaca daftar dan isi tema boleh siapa saja. Membuat
  butuh masuk. Mengubah hanya pemiliknya. Menghapus hanya pemiliknya atau
  admin, yaitu akun yang emailnya tercantum di `ADMIN_EMAILS`. Tidak ada
  moderasi lain. Tema yang dihapus hanya ditandai, dan tidak pernah tampil
  lagi.
- Yang terlihat orang lain dari pemilik tema hanya **nama depannya**: nama
  depan dari akun Google, atau kata pertama nama akunnya. Bila keduanya
  kosong atau memuat `@`, yang tampil adalah "Pengguna". Email tidak pernah
  dikirim, juga bila Google mengisi nama akun dengan alamat email.
- Tanpa penyimpanan, rute tema menjawab 503, tab "Buatan pengguna" di dialog
  tema dan tombol "Tema saya" tidak ada, dan game sama persis seperti sebelumnya.

### Tingkat kesulitan

Kesulitan ditentukan oleh **jumlah artikel lain yang menautkan ke artikel
tujuan**: makin sedikit, makin sulit dicapai. Angka pembanding dari Wikipedia
Indonesia (Desember 2026): Indonesia ±152.800, Jakarta ±15.400, Albert
Einstein ±890, Nasi goreng ±660, Teorema Pythagoras ±120.

| Kesulitan | Tautan masuk ke tujuan | Aturan tambahan |
|---|---|---|
| Easy | 2.000 atau lebih | |
| Medium | 300 sampai 1.999 | |
| Hard | 50 sampai 299 | |
| Professional | 50 sampai 299 | Awal dan tujuan dari kelompok topik berbeda; tombol Kembali mengikuti pengaturan "Tombol Kembali" ronde, yang bawaannya (Ikut kesulitan) berarti tanpa tombol Kembali |

Ambang ini titik awal dan boleh disetel setelah uji main.

**Daftar pasangan.** Pasangan awal–tujuan untuk pilihan "acak" disiapkan
sebelum rilis dan disimpan di repo, bukan diacak saat bermain.

- Sumbernya daftar judul yang dikurasi tangan, masing-masing diberi kelompok
  topik (misalnya geografi, tokoh, makanan, sains, sejarah, olahraga, budaya,
  teknologi, alam). Hanya topik yang dikenal umum dan pantas untuk suasana
  kantor.
- Sebuah skrip memeriksa tiap pasangan lewat API Wikipedia: kedua artikel ada,
  bukan halaman disambiguasi, judulnya sudah bentuk baku, jumlah tautan masuk
  tujuan sesuai ambang, dan **artikel awal tidak menautkan langsung ke
  tujuan** (supaya ronde tidak selesai dalam satu klik).
- Minimal 30 pasangan lolos pemeriksaan untuk tiap kesulitan.
- Dalam satu sesi, pasangan tidak diulang.

Tidak ada jaminan matematis bahwa sebuah pasangan bisa diselesaikan dalam
waktu yang diberikan; timer yang mengakhiri ronde.

### Ronde buatan host

- Host mengetik judul di kotak pencarian; saran judul datang dari pencarian
  Wikipedia (hanya artikel).
- Pasangan ditolak dengan pesan yang jelas jika salah satu artikel tidak ada
  atau jika awal dan tujuan sama. Keberadaan artikel diperiksa di browser
  host; server hanya memeriksa bentuk datanya.
- Pemain lain tidak melihat pasangan buatan host sampai pembukaan ronde.
- Kesulitan ronde tetap berlaku untuk aturannya (tombol Kembali, selama
  pengaturan "Tombol Kembali" ronde itu Ikut kesulitan) dan timer bawaannya,
  walaupun pasangannya tidak diambil dari daftar.
- Artikel awal dan tujuan pasangan buatan host tidak boleh ada di daftar
  artikel terlarang ronde itu; pengaturan seperti itu ditolak dengan pesan.

### Alur sesi

```
lobi → pembukaan ronde → bermain → hasil ronde → (ronde berikutnya) → hasil akhir → lobi
```

- **Lobi:** pemain masuk, host mengatur, host menekan Mulai.
- **Pembukaan ronde (5 detik):** layar menampilkan artikel awal, artikel
  tujuan, kesulitan, dan hitung mundur.
- **Bermain:** sampai syarat akhir ronde terpenuhi. Host punya tombol "Akhiri
  ronde" untuk keadaan darurat; ronde diperlakukan seperti timer habis.
- **Hasil ronde:** hasil menurut mode, rute setiap pemain (tiap judul bertaut
  ke artikel aslinya di Wikipedia), dan klasemen atau skor tim sementara. Host
  menekan "Ronde berikutnya", atau "Akhiri sesi" untuk langsung ke hasil akhir
  dengan skor yang sudah terkumpul.
- **Hasil akhir:** pemenang atau skor tim. "Main lagi" membawa semua pemain ke
  lobi dengan pengaturan yang sama dan skor kosong.

#### Lanjut otomatis

Pengaturan sesi **Lanjut otomatis** (Mati atau Nyala, bawaan Mati) membuat
hasil ronde berjalan sendiri tanpa host menekan apa pun: "Ronde berikutnya
mulai sendiri 20 detik setelah hasil tampil." Bisa diubah di lobi dan di antara
ronde. Pengaturan yang dikirim tanpa nilai ini dianggap Mati.

- **Hitung mundur.** Saat hasil ronde tampil dan pengaturan ini Nyala, server
  mencatat kapan sesi akan lanjut (20 detik kemudian). Semua orang melihatnya
  di kepala layar hasil, di ponsel dan di layar presenter (minimal 28 px):
  "Ronde berikutnya dalam 0:17", atau "Hasil akhir dalam 0:17" setelah ronde
  terakhir.
- **Saat waktunya habis** server melakukan persis yang dilakukan tombol host:
  ronde berikutnya bila masih ada (pasangan diundi dengan cara yang sama),
  kalau tidak hasil akhir. Tombol dan hitung mundur melewati satu jalur yang
  sama di server, jadi riwayat, skor, dan semua yang lain sama dengan lanjut
  manual, dan ronde tidak pernah dimulai dua kali: yang datang kedua mendapati
  sesi sudah pindah fase. Pergantian fase ini langsung disiarkan ke semua
  anggota, juga di ruang besar.
- **Kendali host.** "Ronde berikutnya", "Lihat hasil akhir", dan "Akhiri sesi"
  tetap bekerja seketika. **Jeda** menghentikan hitung mundur; layar menulis
  "Lanjut otomatis dijeda" dan host mendapat **Lanjutkan hitung mundur**, yang
  memulai lagi 20 detik penuh. Hanya host yang bisa menjeda dan melanjutkan
  (`not-host` untuk yang lain).
- **Host sedang mengatur.** Tiap perubahan host di hasil ronde memulai lagi 20
  detik penuh: mengubah pengaturan, memindahkan pemain antar-tim, menandai
  pemain menonton, dan menjadikan atau mengembalikan layar presenter. Pemilih
  artikel, pemilih artikel terlarang, dan dialog tema baru terlihat server
  setelah dipakai, jadi membuka salah satunya menjeda hitung mundur seperti
  menekan Jeda; host menekan "Lanjutkan hitung mundur" bila sudah selesai.
  Hitung mundur yang sedang dijeda tetap dijeda apa pun yang diubah host.
- **Menyalakan dan mematikan di hasil ronde.** Dinyalakan saat hasil ronde
  tampil, hitung mundur mulai saat itu; dimatikan, hitung mundur hilang.
- **Bila mulai otomatis ditolak.** Semua yang bisa menolak tombol juga bisa
  menolak mulai otomatis: belum ada pemain yang ikut main, satu tim kosong,
  tema sesi sudah tidak tersedia. Hitung mundur lalu berhenti (dijeda), host
  membaca alasannya dengan kata-kata yang sama dengan tombol, dan server tidak
  mencoba lagi sendiri; host membereskannya lalu menekan "Ronde berikutnya"
  atau "Lanjutkan hitung mundur".
- **Host terputus.** Hitung mundur tetap berjalan dan sesi tetap lanjut; itu
  gunanya. Host yang terputus tidak ikut ronde berikutnya, seperti pemain lain
  yang terputus.
- **Yang tidak otomatis.** "Main lagi" di hasil akhir tidak pernah otomatis,
  dan pembukaan ronde tidak berubah.
- **Tayangan ulang tidak menahan.** "Tonton perjalanan" dan tayangan ulang
  rute di layar presenter berjalan di layar itu saja dan tidak menahan hitung
  mundur: ronde berikutnya bisa mulai saat tayangan masih berjalan. Host yang
  ingin menonton sampai habis menekan Jeda dulu. Penahan lintas perangkat
  tidak dibuat.

### Pemain, ruang, dan koneksi

- Tanpa akun. Pemain mengisi nama panggilan (1 sampai 16 karakter); nama
  terakhir diingat di perangkat. Masuk dengan Google hanya pilihan tambahan
  (lihat "Akun dan penyimpanan").
- Ruang punya kode 4 karakter dari huruf dan angka yang tidak mudah tertukar,
  dan tautan undangan yang memuat kode itu. Membuka tautan lalu mengisi nama
  sudah cukup untuk masuk.
- Lobi menampilkan kode QR dari tautan undangan, supaya pemain bisa masuk
  dengan memindai dari ponsel.
- Satu ruang paling banyak berisi pemain sebanyak kapasitasnya (8 bila host
  tidak mengubahnya; lihat "Kapasitas ruang"), belum termasuk layar presenter
  (paling banyak 3). Orang berikutnya mendapat pesan bahwa ruang penuh, yang
  menyebut kapasitas itu.
- **Menonton:** pemain boleh menandai dirinya menonton di lobi atau di antara
  ronde; host juga boleh menandai pemain lain. Penonton tidak dihitung dalam
  syarat ronde maupun skor.
- **Masuk terlambat:** yang masuk saat ronde berjalan menonton sampai ronde
  berikutnya. Ia tidak mendapat layar menonton langsung milik yang ditandai
  menonton (lihat "Apa yang terlihat selama ronde berjalan"). Di Tim Lawan Tim ia masuk ke tim yang lebih sedikit.
- **Muat ulang halaman:** pemain kembali ke artikel, rute, dan sisa waktu
  yang sama.
- **Koneksi putus:** ada masa tenggang 20 detik. Kalau tersambung lagi dalam
  masa itu, pemain lanjut seperti biasa. Kalau tidak, ia tidak aktif untuk
  ronde itu (tidak menghalangi syarat tim) dan ikut lagi di ronde berikutnya.
- **Host pergi:** setelah masa tenggang, peran host pindah ke pemain yang
  paling lama berada di ruang.
- Ruang hanya disimpan di memori server dan dihapus setelah 30 menit tanpa
  kegiatan. Server yang dimulai ulang menghapus semua ruang.

### Kapasitas ruang

- Pengaturan **Kapasitas ruang** punya empat pilihan: 8 pemain (bawaan), 20,
  50, dan 100. Host memilihnya di lobi dan boleh mengubahnya di antara ronde.
  Pengaturan lama tanpa nilai ini dibaca sebagai 8.
- Kapasitas menggantikan batas 8 di semua tempat: bergabung, mengembalikan
  layar presenter menjadi pemain, penghitung "3/8" di lobi, dan pesan ruang
  penuh.
- Kapasitas tidak bisa lebih kecil daripada jumlah pemain yang sudah ada di
  ruang (penonton ikut dihitung, layar presenter tidak). Mesin menolaknya
  dengan `capacity-below-players`; klien mematikan pilihannya dan menyebut
  jumlah pemain yang ada.
- **Batas mode.** Estafet dan Tim Lawan Tim dengan cara main estafet hanya
  untuk kapasitas 8 dan 20: di ruang yang lebih besar giliran satu orang
  terlalu jarang datang. Mesin menolak kedua arah dengan
  `capacity-mode-limit`: memilih mode bergiliran di ruang 50 atau 100, dan
  memperbesar kapasitas di atas 20 saat mode bergiliran terpilih. Klien
  mematikan pilihan yang tidak boleh dan menulis satu baris alasannya:
  "Estafet hanya untuk ruang sampai 20 pemain."
- Tim Lawan Tim membagi pemain seimbang berapa pun jumlahnya: selisih
  anggota dua tim paling banyak satu, dan yang bergabung belakangan masuk ke
  tim yang lebih sedikit.
- Urutan peringkat tidak berubah: poin, lalu ronde yang selesai, lalu jumlah
  langkah; yang sama di ketiganya berbagi peringkat dan tampil menurut
  urutan bergabung, sehingga hasilnya selalu sama untuk masukan yang sama.

#### Tampilan ruang besar

Ruang berisi sampai 8 pemain tampil persis seperti sebelumnya. Di atas itu:

- **Layar presenter** tidak menambah tinggi halaman karena jumlah pemain.
  Daftar yang lebih dari 8 pemain hanya menampilkan 8 teratas (4 per tim; 3
  per kolom bila tiap baris juga memuat artikel) dan satu baris ringkasan:
  "dan 38 pemain lain", di papan ditambah berapa yang masih jalan atau
  terputus. Papan saat ronde berjalan diurutkan: yang sampai lebih dulu,
  lalu yang masih jalan, lalu yang terputus. Lobi menampilkan 16 nama yang
  terakhir bergabung dalam dua kolom (2 nama per tim di Tim Lawan Tim) dan
  jumlah sisanya. Tayangan ulang rute memutar 8 rute pertama menurut urutan
  sampai, dengan "Tonton perjalanan" untuk yang tampil. Urutan giliran
  Estafet menampilkan 8 giliran berikutnya. Nama dan angka tetap minimal
  28 px pada 1280×720.
- **Ponsel** menggulung daftar seperti biasa. Sampai 20 pemain semua baris
  tampil. Di atas 20, daftar dilipat: 10 baris teratas, baris pemain itu
  sendiri (ditandai, dengan peringkatnya; di lobi, papan, dan daftar pemain
  ronde berikutnya barisnya ditaruh paling atas), dan tombol "Lihat semua N
  pemain" yang membuka seluruh daftar beserta tombol host di tiap baris.
  Papan dan hasil ronde memuat ringkasan hitungan, misalnya "37 dari 50
  sudah sampai".
- Penonton yang boleh memilih dari lebih dari 8 pemain mendapat daftar
  "Pilih pemain" di samping tombol ganti pemain.

#### Beban ruang besar

- Tampilan tetap dihitung per anggota oleh `selectView`. Di ruang berisi lebih
  dari 20 anggota server menyiarkan paling sering sekali per detik (ruang
  lain: tiap 250 ms seperti sebelumnya); pengirim pesan tetap langsung
  menerima balasan dan tampilannya sendiri, dan pergantian fase langsung
  disiarkan ke semua.
- Posisi baca (`watch:scroll`) hanya diteruskan ke layar yang sedang
  menonton pemain itu. Layar menyebut siapa yang ditontonnya lewat pesan
  `watch:follow`.
- Rekaman perjalanan dibatasi 30.000 posisi per ruang: tiap pemain mendapat
  1.500 posisi sampai 20 peserta ronde, 600 di ronde berisi 50, 300 di ronde
  berisi 100.
- Pengambilan artikel yang gagal diulang dengan jeda yang diacak (jeda
  ditambah sampai sepanjang jeda itu sendiri; `Retry-After` dihormati dan
  ditambah sampai 1 detik), dan tombol "Coba lagi" tetap ada. Artikel awal
  diambil lebih dulu selama hitung mundur; di ruang berisi lebih dari 20
  pemain tiap perangkat memulainya pada saat acak dalam 3 detik pertama,
  supaya permintaan ke Wikipedia tidak serentak.

### Akun dan penyimpanan

Diputuskan pemilik produk setelah versi pertama: masuk dengan Google untuk
akun Google mana pun, SQLite sebagai penyimpanan, dan sesi permainan beserta
riwayatnya ikut dicatat. Permainan yang sedang berjalan tetap di memori.

- **Bermain tidak butuh akun.** Membuat ruang, bergabung, dan bermain tetap
  hanya dengan nama panggilan. Tidak ada layar yang meminta masuk.
- **Masuk dengan Google** ada di beranda sebagai tombol kecil "Masuk dengan
  Google" bila server dipasang dengan client Google; bila tidak, tombol itu
  tidak ada dan game sama persis seperti tanpa akun. Setelah masuk, beranda
  menampilkan nama akun dan tombol "Keluar", dan kolom nama panggilan yang
  masih kosong diisi nama depan dari Google (tetap bisa diubah; nama yang
  sudah diingat perangkat tidak ditimpa). Sesudah masuk, pemain kembali ke
  halaman tempat ia berangkat, termasuk tautan undangan `?room=…`.
- **Yang disimpan tentang akun:** ID akun Google, email, nama, nama depan,
  dan alamat foto profil, serta waktu pertama dan terakhir masuk. Foto tidak
  ditampilkan; beranda memakai inisial seperti daftar pemain. Sesi masuk
  berlaku 30 hari sejak terakhir dipakai; yang disimpan hanya hash-nya.
- **Yang disimpan tentang permainan:** untuk tiap sesi: kode ruang, waktu
  mulai dan selesai, mode, cara bermain tim, tema, petunjuk, jumlah ronde,
  akun host bila host sedang masuk, dan hasil akhir. Untuk tiap ronde:
  artikel awal dan tujuan, kesulitan, timer, dan hasil ronde (rute, skor,
  siapa yang sampai, sebab ronde berakhir). Untuk tiap pemain: nama
  panggilan dan akunnya bila sedang masuk. Posisi baca artikel (yang dipakai
  menonton langsung dan tayangan ulang) tidak disimpan.
- "Main lagi" di ruang yang sama dicatat sebagai sesi baru. Sesi yang
  ditinggalkan sebelum layar hasil akhir tetap menyimpan rondenya, tanpa
  waktu selesai.
- **Penyimpanan opsional.** Tanpa berkas basis data yang bisa ditulis, server
  tetap berjalan dan permainan tidak berubah; akun dan riwayat tidak
  tersedia. Galat penyimpanan di tengah sesi tidak pernah menghentikan ronde.
- **Tema buatan pengguna** disimpan di tabel `themes`: pemilik, nama,
  keterangan, daftar judul, ikon, waktu dibuat, diubah, dan dihapus. Rutenya di
  bawah `<BASE_PATH>api/themes`: `GET` (daftar; `q`, `mine=1`, `cursor`) dan
  `GET /:id` terbuka untuk siapa saja; `POST`, `PUT /:id`, dan `DELETE /:id`
  butuh sesi masuk, header `X-Wiki-Sprint: 1`, dan `Origin` milik server ini.
  Penulisan dibatasi 20 per menit per akun, semua permintaan 240 per menit
  per alamat. `GET api/me` menambahkan `themesAvailable`, yang benar bila
  server punya penyimpanan. Nama depan pemilik tema terlihat oleh semua orang
  yang mencari tema; email tidak.
- Belum ada tampilan riwayat. Server menyediakan `GET <BASE_PATH>api/history`
  untuk nanti: hanya untuk yang sudah masuk, berisi ringkasan 20 sesi terbaru
  yang ia host.

## Tampilan

Semua teks antarmuka berbahasa Indonesia santai. Label kesulitan memakai kata
yang dipilih pemilik produk: Easy, Medium, Hard, Professional.

Lobi (tampilan host):

```
WIKI SPRINT                          Ruang: K7QM  [Salin tautan] [Kode QR]
                                     Saya: (•) Ikut main  ( ) Layar presenter

Pemain (5/8)                 Mode: [Balapan] [Tim Lawan Waktu] [Estafet] [Tim Lawan Tim]
 ★ Rani (host)               Jumlah ronde: [3]
   Bimo                      ( ) Sama untuk semua ronde   (•) Atur per ronde
   Sari
   Dodi (menonton)            Ronde  Kesulitan  Timer  Artikel
   Yuli                       1      Easy       2:00   acak
                              2      Medium     3:00   acak
                              3      Hard       4:00   Rendang → Albert Einstein

                                                        [ Mulai ]
```

Bermain (ponsel, mode Balapan):

```
Tujuan: Albert Einstein            02:14        Langkah: 4
───────────────────────────────────────────────────────────
[← Kembali]   Rendang › Sumatera Barat › Indonesia › Fisika

 Fisika
 Fisika adalah sains atau ilmu alam yang mempelajari materi
 beserta gerak dan perilakunya dalam lingkup ruang dan waktu…

───────────────────────────────────────────────────────────
Papan ▴   Rani 3 ✓   Bimo 5   Sari 2   Yuli 6
Sumber: Wikipedia bahasa Indonesia, lisensi CC BY-SA 4.0
```

Yang wajib selalu terlihat saat bermain: artikel tujuan, sisa waktu, jumlah
langkah sendiri, dan papan pemain (boleh diringkas di ponsel). Di Estafet
ditambah siapa yang sedang bergiliran, sisa waktu giliran, dan daftar saran.
Di Estafet antar-tim ponsel pemain memakai tampilan Estafet untuk timnya
sendiri, ditambah satu baris ringkas: nama timnya dan "Tim B · N langkah"
untuk tim lawan, dengan tanda sampai.

## Artikel Wikipedia: pengambilan dan tampilan

- **Sumber:** API publik `https://id.wikipedia.org/w/api.php`, dipanggil
  langsung dari browser pemain. Terverifikasi 6 Desember 2026: `action=parse`
  dengan `origin=*` membalas `access-control-allow-origin: *` dan
  mengembalikan judul baku serta HTML artikel.
- **Identitas klien:** setiap permintaan menyertakan header `Api-User-Agent`
  berisi nama aplikasi dan kontak pengelola, sesuai etiket API Wikimedia.
- **Pembersihan:** HTML dari Wikipedia dibersihkan sebelum ditampilkan: skrip,
  atribut event, dan gaya sebaris yang berbahaya dibuang. Tautan sunting,
  daftar referensi, kotak navigasi, dan kategori disembunyikan.
- **Penggolongan tautan:** mengikuti Aturan inti butir 2 dan 3. Daftar awalan
  halaman bukan artikel diambil dari informasi situs Wikipedia saat daftar
  pasangan dibuat dan disimpan sebagai data, bukan ditulis tangan.
- **Gambar** dimuat langsung dari server Wikimedia.
- **Gagal memuat:** tampil pesan dan tombol "Coba lagi". Percobaan ulang tidak
  dihitung sebagai langkah. Permintaan yang ditolak karena terlalu sering
  diulang otomatis dengan jeda yang makin panjang.
- **Petunjuk:** dicari dengan `action=query&prop=links` yang dibatasi
  `pltitles=<tujuan>` untuk paling banyak 50 judul per permintaan, dengan
  `redirects=1`, header dan `origin=*` yang sama. Jawabannya: judul mana yang
  menautkan ke tujuan. Untuk langkah yang lebih jauh: `prop=linkshere` pada
  tujuan (`lhnamespace=0`, `lhshow=!redirect`, `lhlimit=max`) memberi artikel
  perantara, lalu `prop=links` yang sama dengan `pltitles` berisi paling
  banyak 50 artikel perantara menjawab judul mana menautkan ke perantara
  mana; jawaban yang terpotong dibaca satu bagian lagi (`plcontinue`).
  Pembatalan pencarian juga memutus jeda sebelum percobaan ulang.
- **Tembolok:** artikel yang sudah dibuka disimpan selama sesi, supaya Kembali
  dan pemulihan setelah muat ulang terasa cepat.
- **Atribusi:** tampilan artikel selalu memuat sumber dan lisensi (Wikipedia
  bahasa Indonesia, CC BY-SA 4.0). Layar hasil menautkan tiap judul di rute ke
  artikel aslinya.

## Tech Stack

Mengikuti pola game yang sudah ada di arsip, supaya cara menjalankan dan
memeliharanya sama.

- Bahasa: TypeScript, Node.js 22.
- Struktur: satu repo dengan npm workspaces (`shared`, `server`, `client`).
- Klien: React, Vite, Tailwind CSS, Zustand untuk state, DOMPurify untuk
  pembersihan HTML, satu pustaka kecil pembuat kode QR.
- Server: Fastify, Socket.IO, zod untuk memeriksa setiap pesan masuk.
- Penyimpanan: SQLite lewat `node:sqlite` bawaan Node (tanpa dependensi).
- Pengujian: Vitest (unit), Playwright (alur lengkap di browser).
- Mutu kode: ESLint, Prettier, `tsc --noEmit`.

Versi tiap pustaka: rilis stabil terbaru saat proyek dibuat, dikunci di
lockfile. Daftar ini sekaligus permintaan izin atas dependensi baru yang
diwajibkan `CLAUDE.md`.

## Commands

```
Pasang:           npm install
Dev (semua):      npm run dev
Build:            npm run build
Jalankan hasil:   npm start
Uji unit:         npm test
Uji satu berkas:  npm test -- packages/shared/src/engine/scoring.test.ts
Uji alur:         npm run test:e2e -- --trace off
Lint / format:    npm run lint  /  npm run format
Cek tipe:         npm run typecheck
Buat daftar:      npm run pools:build
Buat tema:        npm run themes:build
```

## Project Structure

```
packages/
  shared/src/
    engine/       → aturan murni: ronde, giliran, skor, tampilan per pemain
    protocol/     → skema pesan klien↔server (zod) dan tipe bersama
    titles/       → normalisasi dan perbandingan judul artikel
  server/
    data/         → pools.json dan themes.json (hasil skrip, ikut di-commit)
    src/rooms/    → siklus hidup ruang, koneksi, masa tenggang, host
    src/transport/→ Socket.IO: terima pesan, kirim tampilan per pemain
    src/pools/    → pemilihan pasangan artikel
    src/themes/   → sumber tema dan pemilihan pasangan dari tema
  client/src/
    screens/      → lobi, pembukaan, bermain, hasil ronde, hasil akhir
    presenter/    → tata letak layar presenter untuk tiap tahap
    article/      → ambil, bersihkan, golongkan tautan, tampilkan;
                    namespaces.json (hasil skrip, ikut di-commit; skrip yang
                    sama menulis salinannya di shared/src/titles/)
    state/        → store sesi dan koneksi
    text/         → semua teks antarmuka berbahasa Indonesia
scripts/
  build-pools.ts  → memeriksa daftar kurasi dan menulis pools.json
  build-themes.ts → menyusun tema bawaan dari daftar kurasi dan menulis themes.json
data/
  seed-articles.json → daftar judul kurasi beserta kelompok topiknya, dan nama
                       serta keterangan tema tiap kelompok
e2e/              → uji Playwright dan contoh HTML Wikipedia untuk tiruan API
docs/adr/         → catatan keputusan arsitektur
SPEC.md           → dokumen ini
```

Berkas dari `project-starter` (`.claude/`, `CLAUDE.md`, `Makefile`, `service/`,
`replica/`, `tests/replica`, `tests/watermarks`, dan lainnya) disalin apa
adanya sebagai langkah pertama pengerjaan, lalu bagian `[kurung]` di
`CLAUDE.md` diisi dari spek ini.

## Code Style

Aturan permainan ditulis sebagai fungsi murni di `shared/engine`, tanpa
jaringan dan tanpa jam; waktu selalu masuk sebagai argumen. Server dan uji
memakai fungsi yang sama.

```ts
export type Move = { via: 'link'; toTitle: string } | { via: 'back' };
export type MoveResult =
  | { ok: true; state: SessionState; arrived: boolean }
  | { ok: false; reason: RejectReason };

export function applyMove(
  state: SessionState,
  playerId: PlayerId,
  move: Move,
  now: number,
): MoveResult {
  if (state.phase !== 'playing' || !state.round) return { ok: false, reason: 'not-playing' };
  if (move.via === 'back' && !state.round.backAllowed) {
    return { ok: false, reason: 'back-disabled' };
  }
  // …
}
```

- Ekspor bernama; tanpa ekspor default.
- Setiap pesan dari klien diperiksa dengan zod di batas server; mesin aturan
  hanya menerima data yang sudah sah.
- Server adalah satu-satunya sumber kebenaran untuk waktu, giliran, dan skor.
  Klien hanya menampilkan.
- Apa yang boleh dilihat seorang pemain dihitung oleh satu fungsi
  (`selectView`) di `shared/engine`, bukan disaring di klien. Aturan "judul
  artikel siapa yang boleh dilihat siapa" adalah satu fungsi murni
  (`canSeeArticleOf`) yang dipakai `selectView` dan penerus posisi baca.
- Teks antarmuka hanya ada di `client/src/text`.
- Tanpa kode mati, tanpa keluaran debug, tanpa blok yang dikomentari.

## Testing Strategy

| Tingkat | Alat | Yang diuji |
|---|---|---|
| Unit | Vitest | Mesin aturan tiap mode, skor dan rinciannya, aturan petunjuk, pencarian petunjuk terhadap Wikipedia tiruan, giliran Estafet, syarat akhir ronde, `selectView`, normalisasi judul, penggolongan tautan, pembersihan HTML |
| Integrasi | Vitest + klien Socket.IO | Buat dan masuk ruang, masa tenggang, pindah host, masuk terlambat, penolakan pesan tidak sah |
| Alur lengkap | Playwright, 2–3 konteks browser | Satu sesi penuh di tiap mode, satu ronde Balapan dengan petunjuk, pengaturan per ronde, ronde buatan host, muat ulang di tengah ronde, layar 360 px, satu sesi dengan host sebagai layar presenter, satu ronde dengan host di ponsel dan perangkat tamu sebagai layar presenter |
| Data | Skrip + Vitest | `pools.json` memenuhi ambang dan jumlah minimal; pasangan tiap tema di `themes.json` tetap di dalam temanya |

- Uji alur lengkap memakai API Wikipedia tiruan dari contoh HTML yang disimpan
  di repo. Uji tidak pernah memanggil Wikipedia asli.
- Hanya `npm run pools:build` dan `npm run themes:build` yang memanggil
  Wikipedia asli, dan dijalankan manual.
- Setiap aturan di bagian "Aturan permainan" punya minimal satu uji unit yang
  gagal bila aturannya dilanggar.

## Kontrak deployment

Konfigurasi server produksi di luar lingkup spek. Yang disediakan game:

- Satu proses Node yang menyajikan klien statis dan koneksi realtime.
- Jalur dasar bisa diatur lewat variabel lingkungan; nilai yang dituju
  `/play/sprint-wiki/`. Jalur Socket.IO berada di bawah jalur dasar itu
  (`/play/sprint-wiki/socket.io`), karena `/socket.io` di akar host sudah
  dipakai game lain.
- Variabel lingkungan: `PORT`, `BASE_PATH`, `API_CONTACT` (kontak untuk header
  `Api-User-Agent`, bawaan `https://booster.id`), dan `POOLS_FILE` (opsional,
  letak daftar pasangan; dipakai uji). Tidak ada rahasia di antaranya.
- Untuk akun dan penyimpanan, semuanya opsional: `DATABASE_PATH` (berkas
  SQLite; di image `/data/wiki-sprint.db`, yang membutuhkan volume yang
  bertahan di `/data`), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (rahasia),
  `PUBLIC_URL` (alamat luar termasuk jalur dasar; redirect URI-nya
  `<PUBLIC_URL>auth/google/callback`), dan `SESSION_SECRET` (rahasia). Server
  menghubungi `oauth2.googleapis.com` saat seseorang masuk.
- Titik periksa `GET <BASE_PATH>health` membalas 200.
- Log server mencatat ruang dibuat dan ditutup, ronde dimulai dan selesai,
  serta galat, tanpa nama pemain.

Usulan entri arsip games.booster.id: slug `sprint-wiki`, judul "Wiki Sprint",
pemain 2–8, `durationMinutes` 10, tag `wikipedia`, `multiplayer`, `online`,
`co-op`. Pemasangan di host dilakukan pemilik produk.

## Boundaries

**Always**
- Jalankan uji, lint, dan cek tipe sebelum menyatakan sebuah tugas selesai.
- Bersihkan HTML Wikipedia sebelum ditampilkan; tampilkan nama pemain sebagai
  teks biasa.
- Periksa setiap pesan klien di server.
- Sertakan atribusi Wikipedia dan lisensinya di tampilan artikel.
- Perbarui spek ini lebih dulu bila sebuah keputusan berubah.

**Ask first**
- Dependensi di luar daftar Tech Stack.
- Mengubah aturan permainan, skor, atau tabel bawaan di spek ini.
- Menambah penyimpanan data (basis data, berkas) atau akun.
- Memanggil layanan luar selain API Wikipedia, server gambar Wikimedia, dan
  titik OAuth Google yang dipakai untuk masuk.
- Menyunting berkas bawaan `project-starter` yang ditandai vendored.

**Never**
- Meniru nama, logo, tampilan, atau teks game balapan wiki lain.
- Menyimpan atau mencatat data pribadi pemain di luar nama panggilan dan apa
  yang disebut di "Akun dan penyimpanan". Log tetap tanpa nama dan email.
- Memanggil Wikipedia asli dari uji otomatis.
- Mematikan uji yang gagal, menurunkan ambang, atau menambah penekan galat
  supaya lolos.
- Meng-commit rahasia atau berkas `.env`.

## Success Criteria

1. Dua browser bisa membuat ruang dan masuk lewat tautan, lalu menyelesaikan
   sesi 3 ronde di **tiap** mode dari lobi sampai hasil akhir (uji alur).
2. Masuk dari tautan undangan sampai lobi butuh paling banyak dua tindakan:
   buka tautan, isi nama.
3. **Balapan:** di ronde 3 menit, A sampai setelah 1:00 dengan 4 langkah
   tanpa petunjuk, B setelah 2:00 dengan 3 langkah dan petunjuk, C setelah
   2:30 dengan 6 langkah, D tidak sampai: poinnya 710, 520, 330, 0; di ronde
   terakhir 1.420, 1.040, 660, 0. Pemain yang sampai tidak pernah mendapat
   kurang dari 50; yang tidak sampai atau terputus mendapat 0. Rincian
   (langkah, waktu, petunjuk) yang ikut di hasil ronde selalu berjumlah sama
   dengan skor sebelum dikali 2.
3a. **Petunjuk:** hanya pemain Balapan yang masih berjalan yang bisa
    memakainya, sekali per ronde; permintaan untuk ronde atau langkah yang
    sudah lewat ditolak sebagai basi; bila host mematikannya, tombol tidak ada
    dan server menolak. Tautan yang ditunjuk selalu tautan yang bisa diklik:
    tujuan itu sendiri bila tertaut langsung, kalau tidak tautan paling awal
    yang artikelnya menautkan ke tujuan, kalau tidak sebuah tautan yang
    artikelnya menautkan ke artikel yang menautkan ke tujuan. "Belum ada
    petunjuk", gagal, dan kehabisan waktu (8 detik) tidak memakai jatah. Pemakaian tampil sebagai
    tanda "Petunjuk" di papan dan hasil ronde serta memotong 150 poin; judul
    tautannya tidak pernah ada di data yang dikirim server.
4. **Tim Lawan Waktu:** ronde berhasil hanya jika semua pemain aktif sampai;
   pemain yang putus melewati masa tenggang tidak menghalangi.
5. **Estafet:** langkah dari pemain yang bukan gilirannya ditolak; giliran
   yang habis waktunya berpindah tanpa menambah langkah; saran tampil pada
   pemain yang bergiliran; mencapai tujuan mengakhiri ronde sebagai berhasil;
   urutan giliran tetap sepanjang sesi dan pembuka ronde bergeser satu orang.
6. **Tim Lawan Tim:** ronde berakhir saat satu tim lengkap sampai; saat timer
   habis, pemenang ditentukan oleh bagian anggota yang sampai; sama berarti
   seri. Tim yang semua pemainnya terputus tanpa ada yang sampai tidak menang.
6a. **Estafet antar-tim:** tiap tim punya posisi, giliran, dan waktu giliran
    sendiri; langkah dan saran seorang pemain hanya berlaku untuk timnya;
    tim yang posisinya mencapai tujuan memenangkan ronde saat itu juga; timer
    habis atau ronde diakhiri host tanpa tim yang sampai berarti seri; tim
    yang semua anggotanya terputus berhenti tanpa menghentikan ronde. Data
    yang dikirim ke seorang pemain tidak pernah memuat artikel, rute, giliran,
    atau saran tim lawan sebelum ronde berakhir; layar presenter menerima
    judul dan rute kedua tim tetapi tidak isi saran (uji pada `selectView`).
    Nilai cara main tim yang tidak dikenal ditolak server; pengaturan tanpa
    nilai itu dianggap Serentak.
7. **Kerahasiaan:** di Balapan, dan terhadap tim lawan di Tim Lawan Tim, data
   yang dikirim ke seorang pemain tidak pernah memuat artikel yang sedang
   dibuka atau rute pemain lain sebelum ronde berakhir (uji pada `selectView`).
   Dua pengecualian: di Balapan, pemain yang ikut ronde dan sudah sampai
   menerima artikel yang sedang dibuka pemain lain, tetapi tidak rutenya; dan
   anggota berperan pemain yang ditandai menonton sebelum ronde dimulai
   menerima artikel yang sedang dibuka setiap peserta di Balapan dan di kedua
   tim Tim Lawan Tim; yang masuk setelah ronde dimulai tidak. Posisi baca untuk menonton langsung
   mengikuti aturan yang sama: tidak pernah sampai ke pemain Balapan yang
   masih berjalan, ke peserta di tim lawan, ke yang masuk terlambat, ke layar presenter, atau ke
   ruang lain, dan pengirimnya tidak bisa dipalsukan (uji lewat soket).
   Rekaman perjalanan (langkah berwaktu dan posisi baca) hanya diberikan
   lewat `replay:journey` di tahap hasil ronde, kepada anggota ruang itu
   saja, dan tidak pernah ikut di `view` (uji lewat soket).
8. **Kesulitan:** `pools.json` berisi minimal 30 pasangan per kesulitan yang
   memenuhi ambang dan aturan "tidak bertaut langsung"; di Professional server
   menolak langkah Kembali selama pengaturan "Tombol Kembali" ronde itu Ikut
   kesulitan, dan pasangannya berasal dari kelompok berbeda.
8a. **Tombol Kembali:** dengan "Tidak", server menolak langkah Kembali di
   kesulitan apa pun dan tombolnya tidak tampil; dengan "Boleh", Kembali
   diterima juga di Professional; di estafet tetap hanya pemegang giliran
   (uji mesin di tiap kesulitan dan di kedua estafet).
8b. **Artikel terlarang:** paling banyak 3 judul per ronde; langkah ke judul
   terlarang ditolak dengan alasan `banned-article` di keempat mode dan tidak
   menambah langkah, juga bila dicapai lewat pengalihan; artikel awal dan
   tujuan tidak pernah terlarang (pasangan pilihan host: pengaturan ditolak
   dengan pesan; pasangan acak: diundi ulang atau larangannya gugur untuk
   ronde itu); daftar yang berlaku terlihat semua peran sejak pembukaan;
   tautannya tampil dicoret dan tidak bisa diklik; petunjuk tidak pernah
   menunjuknya (uji mesin, soket, komponen, dan satu uji alur Balapan).
9. **Timer:** host bisa menyetel 1:00 sampai 10:00 per ronde; server
   mengakhiri ronde dalam selisih paling banyak 1 detik dari waktu yang
   disetel.
10. **Ronde kustom:** host bisa menyetel 1 sampai 10 ronde, mengatur tiap
    ronde secara terpisah, dan memilih pasangan sendiri lewat pencarian judul;
    pasangan tidak sah ditolak dengan pesan.
11. **Tautan:** tautan luar, tautan merah, dan tautan bukan artikel tidak bisa
    diklik; tautan dalam halaman tidak menambah langkah (uji dengan contoh
    HTML).
12. **Pembersihan:** tag skrip dan atribut event pada contoh HTML terbuang.
13. **Muat ulang:** memuat ulang halaman di tengah ronde mengembalikan
    artikel, rute, langkah, dan sisa waktu.
14. **Ponsel:** pada lebar 360 px pemain bisa membaca artikel, mengeklik
    tautan, dan melihat tujuan, timer, serta langkahnya tanpa menggulir ke
    samping.
15. **Atribusi** tampil di tampilan artikel dan di layar hasil.
16. **Mode presenter:** host bisa beralih antara Ikut main dan Layar
    presenter di lobi dan di antara ronde; layar presenter tidak dihitung
    sebagai pemain dan tidak menghalangi syarat ronde; data yang dikirim ke
    layar presenter tidak memuat artikel pemain di Balapan dan Tim Lawan
    Tim, juga yang diterima penonton (di Estafet antar-tim lihat butir 6a);
    semua kendali host
    berfungsi dari layar presenter; satu sesi penuh bisa dijalankan dengan
    host sebagai presenter (uji alur pada 1280×720).
16a. **Layar presenter tamu:** host bisa menjadikan anggota lain layar
    presenter dan mengembalikannya, di lobi dan di antara ronde; selain host
    tidak ada yang bisa, termasuk untuk dirinya sendiri (`not-host`); paling
    banyak 3 layar per ruang; layar tamu menerima tampilan presenter, tidak
    ikut ronde, tim, atau giliran, dan tidak masuk kapasitas ruang; semua
    tindakan yang mengubah ruang dari layar tamu ditolak `not-host`; tampilan
    pemain lain tidak berubah (uji pada mesin, server, dan satu alur dengan
    host di ponsel 390 px dan layar tamu 1280×720).
17. **Kode QR** di lobi memuat tautan undangan ruang yang sama dengan tombol
    Salin tautan.
17a. **Cari di halaman:** di ronde yang melarang, selama bermain, Ctrl+F,
    Cmd+F, F3, Shift+F3, Ctrl+G, Cmd+G, Cmd+Shift+G, dan "/" serta "'" di luar
    kolom isian ditahan dan pemberitahuannya tampil paling sering sekali tiap
    2 detik; di ronde yang membolehkan dan di luar fase bermain tidak ada yang
    ditahan dan tidak ada pendengar tombol yang terpasang (uji komponen, dan
    satu alur dengan Control+F).
17b. **Lanjut otomatis:** dengan pengaturan Nyala, sesi 2 ronde berjalan dari
    Mulai sampai hasil akhir tanpa host menekan apa pun di hasil ronde; Jeda
    menahannya; tombol yang ditekan pada tik yang sama dengan habisnya hitung
    mundur tidak memulai ronde dua kali; mulai otomatis yang ditolak menjeda
    dengan alasannya dan tidak diulang; host yang terputus tidak menahannya;
    di ruang berisi lebih dari 20 anggota semua menerima pembukaan ronde
    seketika (uji mesin, server dengan jam palsu, dan satu alur).
18. `npm test`, `npm run test:e2e`, `npm run lint`, dan `npm run typecheck`
    semuanya lulus.

## Urutan pengerjaan yang disarankan

Tiap tahap bisa dimainkan dan diuji sebelum tahap berikutnya dimulai.

1. Salin `project-starter`, isi `CLAUDE.md`, siapkan kerangka proyek.
2. Ruang dan lobi, tampilan artikel, mode Balapan satu ronde.
3. Beberapa ronde, pengaturan (jumlah ronde, timer, kesulitan, ronde buatan
   host), daftar pasangan.
4. Mode presenter dan kode QR.
5. Tim Lawan Waktu.
6. Tim Lawan Tim.
7. Estafet.
8. Ketahanan: muat ulang, masa tenggang, pindah host, layar ponsel.

Game sudah layak dipakai di retro setelah tahap 4.

## Diserahkan kepada pembangun

- Rancangan visual (warna, huruf, animasi) dan susunan layar, selama yang
  wajib terlihat tetap terlihat.
- Kata-kata persis di antarmuka.
- Isi `seed-articles.json`, untuk ditinjau pemilik produk sebelum rilis.
- Versi pustaka, susunan state di klien, bentuk persis pesan Socket.IO.
- Parameter `action=parse` yang dipakai, atau pindah ke endpoint HTML
  Wikipedia lain bila terbukti lebih cocok.
- Batas kecepatan pesan, jeda singkat sebelum timer giliran Estafet berjalan
  setelah posisi pindah, dan penyetelan masa tenggang.
- Apakah berkas statis disajikan proses Node atau server web di depannya.

## Open Questions

Lima pertanyaan awal sudah dijawab pemilik produk (nama, kontak, format retro,
server produksi, slug) dan jawabannya sudah masuk ke dokumen ini. Yang
tersisa tidak menghalangi pengerjaan:

1. **Mode presenter.** Spek ini menganggap perangkat host dalam mode presenter
   tidak ikut bermain, supaya artikel yang dibuka host tidak terlihat seisi
   ruangan. Benarkah begitu yang dimaksud?
2. **Nama.** "Wiki Sprint" belum diperiksa terhadap produk lain yang mungkin
   memakai nama serupa.
