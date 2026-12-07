# Wiki Sprint

Game web multipemain untuk dimainkan tim sebagai pembuka sprint retrospective.
Pemain berangkat dari satu artikel Wikipedia bahasa Indonesia dan harus sampai
ke artikel tujuan hanya dengan mengeklik tautan di dalam artikel. Ada empat
mode: Balapan, Tim Lawan Waktu, Estafet, dan Tim Lawan Tim. Host mengatur
jumlah ronde, kesulitan, timer, dan artikel, dan bisa menjadikan perangkatnya
layar presenter di proyektor atau TV. Pemain masuk lewat tautan, kode QR, atau
kode ruang tanpa akun. Masuk dengan Google tersedia sebagai pilihan bila
dipasang, dan tidak pernah menjadi syarat bermain.

Spesifikasi lengkap ada di [SPEC.md](SPEC.md). Keputusan arsitektur ada di
[docs/adr](docs/adr).

## Cara kerja singkat

- Browser tiap pemain mengambil artikel langsung dari API Wikipedia bahasa
  Indonesia.
- Satu proses Node (Fastify dan Socket.IO) menyimpan ruang, giliran, waktu, dan
  skor. Ruang disimpan di memori: memulai ulang proses menghapus semua ruang.
  Ruang tanpa seorang pun yang tersambung dihapus sendiri setelah 30 menit
  tanpa kegiatan; ruang yang masih ada orangnya bertahan, paling lama 12 jam
  sejak dibuat.
- Ronde dan sesi yang selesai, beserta akun yang masuk dengan Google, dicatat
  ke satu berkas SQLite (`node:sqlite` bawaan Node, tanpa dependensi). Ruang
  yang sedang dimainkan tetap hanya di memori. Tanpa berkas itu game tetap
  jalan; lihat [Akun dan penyimpanan](#akun-dan-penyimpanan).
- Aturan permainan ada di `packages/shared/src/engine` sebagai fungsi murni.
- Proses yang sama menyajikan klien yang sudah dibangun.

## Menjalankan untuk pengembangan

Butuh Node.js 22 atau lebih baru.

```bash
npm install
```

```bash
npm run dev
```

Perintah kedua menjalankan server di `http://localhost:3001` dan klien lewat
Vite; buka alamat yang dicetak Vite. Dalam mode ini jalur dasarnya `/`.

## Perintah

| Perintah               | Fungsi                                                             |
| ---------------------- | ------------------------------------------------------------------ |
| `npm run dev`          | Server dan klien dengan muat ulang otomatis                        |
| `npm run build`        | Membangun `shared`, `server`, dan klien (hasil di `dist`)          |
| `npm start`            | Menjalankan hasil build                                            |
| `npm test`             | Uji unit dan integrasi (Vitest)                                    |
| `npm run test:e2e`     | Uji alur lengkap di browser (Playwright, memakai Wikipedia tiruan) |
| `npm run lint`         | ESLint dan pemeriksaan format Prettier                             |
| `npm run format`       | Merapikan format dengan Prettier                                   |
| `npm run typecheck`    | Pemeriksaan tipe seluruh paket, skrip, dan e2e                     |
| `npm run pools:build`  | Menyusun ulang daftar pasangan artikel (lihat di bawah)            |
| `npm run themes:build` | Menyusun ulang tema bawaan dan pasangannya (lihat di bawah)        |

Uji e2e membangun dan menjalankan servernya sendiri di port 4173. Bila Chromium
bawaan Playwright tidak terpasang, tunjuk browser yang ada lewat
`PLAYWRIGHT_CHROMIUM_EXECUTABLE`.

Uji otomatis tidak pernah memanggil Wikipedia asli.

## Memasang

Pemasangan di host dilakukan pemilik produk. Yang dibutuhkan hanya Node.js 22
atau lebih baru dan satu proses.

```bash
npm ci
```

```bash
npm run build
```

```bash
PORT=3001 BASE_PATH=/play/sprint-wiki/ API_CONTACT=https://booster.id npm start
```

`npm start` membaca klien dari `packages/client/dist`, jadi build harus sudah
ada sebelum proses dimulai. Server mendengarkan di semua antarmuka (`0.0.0.0`)
kecuali `HOST` diisi; di belakang proxy pada mesin yang sama, `HOST=127.0.0.1`
membuat port Node tidak bisa dihubungi langsung dari luar.

Server membaca variabel ini dari lingkungan proses. Berkas `.env` tidak dibaca.

### Variabel lingkungan

| Variabel               | Bawaan                                                     | Arti                                                                                                                                                                                                                                                                                         |
| ---------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HOST`                 | `0.0.0.0`                                                  | Alamat yang didengarkan server. Kalau diisi tidak boleh kosong.                                                                                                                                                                                                                              |
| `PORT`                 | `3001`                                                     | Port server. Harus bilangan bulat 1 sampai 65535, kalau tidak server tidak mau mulai.                                                                                                                                                                                                        |
| `BASE_PATH`            | `/`                                                        | Jalur dasar. Garis miring di awal dan akhir ditambahkan bila belum ada.                                                                                                                                                                                                                      |
| `API_CONTACT`          | `https://booster.id`                                       | Kontak pengelola pada header `Api-User-Agent` yang dikirim browser pemain ke Wikipedia. Tidak boleh kosong; hanya huruf Latin-1, kalau tidak server tidak mau mulai.                                                                                                                         |
| `POOLS_FILE`           | `packages/server/data/pools.json`                          | Opsional. Letak daftar pasangan artikel; dipakai uji.                                                                                                                                                                                                                                        |
| `THEMES_FILE`          | `packages/server/data/themes.json`                         | Opsional. Letak tema bawaan dan pasangannya; dipakai uji.                                                                                                                                                                                                                                    |
| `DATABASE_PATH`        | `./data/wiki-sprint.db` (di image: `/data/wiki-sprint.db`) | Letak berkas SQLite. Direktori dan berkasnya dibuat saat mulai. `:memory:` menyimpannya di proses saja. Bila tidak bisa ditulis, server tetap mulai tanpa penyimpanan.                                                                                                                       |
| `GOOGLE_CLIENT_ID`     | kosong                                                     | Opsional. Client ID OAuth 2.0 (jenis "Web application") dari Google Cloud.                                                                                                                                                                                                                   |
| `GOOGLE_CLIENT_SECRET` | kosong                                                     | Opsional. **Rahasia.** Client secret pasangan client ID itu.                                                                                                                                                                                                                                 |
| `PUBLIC_URL`           | kosong                                                     | Opsional. Alamat yang dibuka orang, termasuk jalur dasar, misalnya `https://games.booster.id/play/sprint-wiki/`. Dipakai menyusun redirect URI dan menentukan cookie `Secure`. Jalurnya harus sama dengan `BASE_PATH`, kalau tidak server tidak mau mulai.                                   |
| `SESSION_SECRET`       | dibuat acak saat mulai                                     | Opsional. **Rahasia.** Minimal 32 karakter; menandatangani cookie sementara selama proses masuk. Tanpa nilai ini server membuat satu tiap mulai dan mencatat peringatan: proses masuk yang sedang berjalan saat server dimulai ulang harus diulang. Sesi yang sudah masuk tidak terpengaruh. |
| `ADMIN_EMAILS`         | kosong                                                     | Opsional. Email akun Google, dipisah koma, yang boleh menghapus tema buatan pengguna mana pun. Dibandingkan dengan email akun yang sudah diverifikasi Google, tanpa membedakan huruf besar dan kecil. Kosong berarti tidak ada admin.                                                        |

`GOOGLE_CLIENT_SECRET` dan `SESSION_SECRET` adalah rahasia: berikan lewat
lingkungan proses atau penyimpan rahasia host, jangan di-commit. Variabel
lain bukan rahasia.

### Akun dan penyimpanan

Server menyimpan satu berkas SQLite di `DATABASE_PATH`, lewat modul bawaan
`node:sqlite`. Modul itu ada tanpa flag sejak Node.js 22.13; di Node 22 ia
masih mencetak peringatan "experimental" saat dimuat, dan server membuang
satu baris peringatan itu saja. Skema dibuat dan dinaikkan sendiri saat mulai
(tabel `schema_version`, migrasi hanya maju).

Isinya: akun yang pernah masuk dengan Google (ID akun Google, email, nama,
alamat foto), sesi masuk (hanya hash SHA-256 dari isi cookie), serta riwayat
permainan (sesi, ronde dengan rute dan skornya, dan nama panggilan pemain).
Posisi baca artikel tidak disimpan. Rinciannya di
[docs/adr/0009-akun-dan-penyimpanan.md](docs/adr/0009-akun-dan-penyimpanan.md).

Penyimpanan bersifat opsional. Bila berkasnya tidak bisa dibuka atau ditulis,
server mencatat satu peringatan (`storage.unavailable`) lalu berjalan seperti
sebelum ada penyimpanan: tanpa akun, tanpa riwayat, permainan tidak berubah.
Galat saat menulis riwayat di tengah sesi dicatat (`history.failed`) dan
tidak pernah menghentikan ronde.

**Yang dibutuhkan host.** Image diganti pada setiap deploy, jadi berkasnya
harus berada di luar container: pasang volume yang bertahan di `/data`
(image menyatakan `VOLUME /data`, milik pengguna `node`, uid 1000). Tanpa
volume bernama atau bind mount, Docker membuat volume anonim baru untuk
setiap container dan akun serta riwayat hilang pada deploy berikutnya.

```bash
docker volume create wiki-sprint-data
```

```bash
docker run -d --read-only --tmpfs /tmp -v wiki-sprint-data:/data \
  -e BASE_PATH=/play/sprint-wiki/ -p 127.0.0.1:3001:3001 \
  ghcr.io/asepsunarya/wikipedia-race:latest
```

Volume bernama yang baru mengambil kepemilikan `/data` dari image. Untuk bind
mount, direktori di host harus bisa ditulis uid 1000
(`chown 1000:1000 <direktori>`). `compose.yaml` memuat contoh yang sama pada
layanan `wiki-sprint` (profil `game`). Cadangan cukup dengan menyalin berkas
`.db` (dan `-wal`-nya) saat server berhenti, atau `sqlite3 … ".backup"` saat
berjalan.

**Tema buatan pengguna.** Tersedia begitu penyimpanan ada: siapa pun yang
masuk boleh membuat tema, dan semua tema terbuka untuk dicari dan dipakai
host mana pun. Rutenya di bawah `<BASE_PATH>api/themes`; tanpa penyimpanan
rute itu menjawab 503 dan antarmukanya tidak tampil. Satu-satunya moderasi
adalah penghapusan oleh admin: akun yang emailnya ada di `ADMIN_EMAILS` boleh
memanggil `DELETE <BASE_PATH>api/themes/<id>` untuk tema siapa pun (dengan
header `X-Wiki-Sprint: 1`, dari halaman game saat sedang masuk). Belum ada
tombol admin di antarmuka. Rinciannya di
[docs/adr/0010-tema-buatan-pengguna.md](docs/adr/0010-tema-buatan-pengguna.md).

**Masuk dengan Google.** Aktif hanya bila `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, dan `PUBLIC_URL` terisi dan penyimpanan tersedia.
Kalau salah satu tidak ada, `GET <BASE_PATH>api/me` menjawab
`signInAvailable: false`, rute `auth/…` menjawab 404, dan tombol masuk tidak
ditampilkan. Di Google Cloud Console (APIs & Services → Credentials → OAuth
client ID, jenis "Web application") daftarkan tepat satu redirect URI:

```
<PUBLIC_URL>auth/google/callback
```

misalnya `https://games.booster.id/play/sprint-wiki/auth/google/callback`.
Cakupan yang diminta: `openid email profile`. Server menukar kode ke
`https://oauth2.googleapis.com/token`, jadi host harus mengizinkan koneksi
keluar HTTPS ke alamat itu; browser pemain tidak memuat skrip Google apa pun.

Batas permintaan pada rute `auth/…` adalah 30 per menit per alamat IP yang
dilihat proses Node. Server tidak memercayai header `X-Forwarded-*`, jadi di
belakang proxy semua orang terhitung sebagai satu alamat (alamat proxy):
batas itu menjadi batas bersama, dan pembatasan per pengunjung tetap tugas
proxy.

### Yang harus diteruskan proxy

Nilai yang dituju untuk `BASE_PATH` adalah `/play/sprint-wiki/`. Proxy di
depan server harus meneruskan semua permintaan di bawah jalur itu ke proses
Node tanpa mengubah jalurnya, termasuk:

- `/play/sprint-wiki/` untuk klien dan berkas statisnya. Alamat tanpa garis
  miring penutup (`/play/sprint-wiki`, juga dengan `?room=…`) dialihkan server
  ke alamat dengan garis miring penutup. Proxy boleh meneruskan alamat itu ke
  server atau mengalihkannya sendiri.
- `/play/sprint-wiki/socket.io/` untuk koneksi realtime, termasuk peningkatan
  WebSocket (header `Upgrade` dan `Connection`). Tanpa peningkatan itu Socket.IO
  jatuh ke long-polling dan tetap jalan, tetapi lebih lambat.
- `/play/sprint-wiki/health` untuk pemeriksaan hidup.
- `/play/sprint-wiki/auth/…` dan `/play/sprint-wiki/api/…` untuk masuk dengan
  Google dan data akun, dengan header `Cookie` dan `Set-Cookie` apa adanya.

Jalur `/socket.io` di akar host dipakai game lain; jangan arahkan ke proses ini.

Server membatasi jumlah pesan per koneksi dan jumlah ruang yang hidup (200),
tetapi tidak membatasi koneksi per alamat IP. Batas itu tempatnya di proxy.

Contoh untuk nginx. Ini contoh yang harus disesuaikan dengan konfigurasi
host, bukan konfigurasi yang diharuskan:

```nginx
location /play/sprint-wiki/ {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

### Memeriksa pemasangan

```bash
curl -i https://games.booster.id/play/sprint-wiki/health
```

Balasan yang benar adalah `200` dengan isi `{"ok":true}`. Lalu buka
`https://games.booster.id/play/sprint-wiki/` di browser, buat ruang, dan
pastikan tautan undangannya berbentuk
`https://games.booster.id/play/sprint-wiki/?room=XXXX`.

Log server mencatat ruang dibuat dan ditutup, ronde dimulai dan selesai, serta
galat. Nama pemain tidak dicatat, begitu juga email atau nama akun.

### Entri arsip games.booster.id

Usulan dari spek: slug `sprint-wiki`, judul "Wiki Sprint", pemain 2–8,
`durationMinutes` 10, tag `wikipedia`, `multiplayer`, `online`, `co-op`.

## Daftar pasangan artikel

Pasangan awal–tujuan untuk pilihan "acak" tidak diacak saat bermain. Pasangan
disiapkan lebih dulu dan disimpan di `packages/server/data/pools.json`, yang
ikut di-commit.

Sumbernya `data/seed-articles.json`: judul artikel yang dikurasi tangan,
dikelompokkan per topik. Untuk memperbaruinya, ubah berkas itu lalu jalankan:

```bash
npm run pools:build
```

Skrip ini memanggil API Wikipedia asli. Ia memeriksa tiap judul (ada, bukan
halaman disambiguasi, sudah berbentuk baku), menghitung tautan masuk ke tiap
tujuan, menolak pasangan yang artikel awalnya menautkan langsung ke tujuan,
lalu menulis `pools.json`. Skrip gagal bila ada kesulitan yang kurang dari 30
pasangan. Wikipedia membatasi permintaan (HTTP 429) dari sebagian mesin, jadi
skrip berjeda, mundur bertahap, dan menyimpan tembolok di `data/.cache/`
sehingga bisa dijalankan ulang untuk melanjutkan. Kontak pada header
permintaan diambil dari `API_CONTACT`.

### Tema bawaan

Host bisa memilih tema; pasangan acak lalu diambil dari artikel tema itu saja.
Sembilan tema bawaan (satu per kelompok topik di `data/seed-articles.json`,
yang juga memuat nama dan keterangan tiap tema di bagian `themes`) disimpan
bersama pasangannya di `packages/server/data/themes.json`. Setelah mengubah
daftar kurasi, susun ulang juga temanya:

```bash
npm run themes:build
```

Skrip ini memakai pemeriksaan dan tembolok yang sama dengan `pools:build`,
jadi setelah `pools:build` ia tidak perlu memanggil Wikipedia lagi. Dengan
`WIKI_OFFLINE=1` ia hanya membaca tembolok dan gagal bila ada yang belum
tersimpan. Kesulitan yang punya kurang dari 8 pasangan di sebuah tema
dikosongkan dan dicatat di `fallbacks`; ronde dengan kesulitan itu memakai
pasangan dari kesulitan terdekat di tema yang sama. Lihat
`docs/adr/0007-tema.md`.

## Uji coba sebelum retro

Uji otomatis memakai Wikipedia tiruan, jadi satu pemeriksaan hanya bisa
dilakukan manual: bermain melawan Wikipedia asli dengan perangkat sungguhan.

1. Pasang atau jalankan versi build (`npm run build`, lalu `npm start` dengan
   `BASE_PATH` yang akan dipakai).
2. Buka game di laptop, buat ruang, dan pilih Layar presenter.
3. Masuk dari dua ponsel dengan memindai kode QR di layar presenter.
4. Mainkan satu ronde di tiap mode, dan satu ronde Professional.
5. Catat yang canggung: artikel yang tampil rusak atau terpotong, gambar yang
   tidak muncul, pasangan yang terlalu mudah atau mustahil dalam waktunya, dan
   artikel awal atau tujuan yang kurang pantas untuk suasana kantor.

Ambang kesulitan di spek adalah titik awal dan boleh disetel setelah uji main
ini (`INBOUND_BANDS` di `packages/shared/src/engine/defaults.ts`, lalu jalankan
ulang `npm run pools:build`).

## Yang masih perlu diputuskan atau ditinjau pemilik produk

- `data/seed-articles.json` belum ditinjau pemilik produk. Daftar ini
  menentukan semua pasangan artikel yang muncul di game.
- Nama "Wiki Sprint" belum diperiksa terhadap produk lain.
- Kursi pemain di sebuah ruang disimpan di browser, jadi menutup tab lalu
  membuka tautan undangan lagi mengembalikan pemain ke kursinya. Akibatnya dua
  tab di browser yang sama adalah pemain yang sama; pemain kedua di browser
  yang sama perlu jendela pribadi (incognito).
- Perangkat host dalam mode presenter tidak ikut bermain. Itu keputusan di
  spek; host yang ingin ikut main masuk dari perangkat kedua.

## Atribusi

Isi artikel berasal dari Wikipedia bahasa Indonesia dan berlisensi
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Browser
pemain mengambilnya langsung dari API Wikipedia dengan header `Api-User-Agent`
yang memuat kontak dari `API_CONTACT` (bawaan `https://booster.id`). Atribusi
tampil di tampilan artikel dan di layar hasil ronde.
