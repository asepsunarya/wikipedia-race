# ADR-0002: Mesin aturan murni, server menjalankan tick dan mengirim tampilan per pemain

## Status

Diterima. Berlaku di kode sekarang.

## Konteks

Empat mode berbagi banyak aturan: ronde, langkah, waktu, masa tenggang,
pindah host, skor. Waktu adalah sumber galat yang paling sulit diuji: pembukaan
5 detik, timer ronde, giliran Estafet, masa tenggang 20 detik. Selain itu spek
mewajibkan bahwa data yang belum boleh dilihat seorang pemain (artikel dan
rute pemain lain di Balapan, lawan di Tim Lawan Tim) tidak pernah dikirim ke
perangkatnya.

## Keputusan

1. Semua aturan permainan adalah fungsi murni di `packages/shared/src/engine`.
   Tidak ada jaringan, `Date.now`, atau `Math.random`; waktu masuk sebagai
   argumen `now` (milidetik epoch) dan keacakan sebagai `rng`. Fungsi tidak
   mengubah argumennya; yang gagal mengembalikan `{ ok: false, reason }` tanpa
   keadaan baru.
2. Semua yang berbasis waktu dikerjakan satu fungsi, `tick(state, now)`:
   pembukaan ronde, timer ronde (dihitung dari akhir pembukaan), giliran
   Estafet, masa tenggang, pindah host, dan penghapusan pemain yang hilang.
   `tick` mengembalikan objek keadaan yang sama bila tidak ada yang berubah.
3. Server (`packages/server/src/main.ts`) memanggil `tick` untuk semua ruang
   tiap 250 ms, dan tiap 60 detik menyapu ruang yang tidak dipakai 30 menit
   tanpa seorang pun tersambung, serta ruang mana pun yang sudah 12 jam umurnya.
   Layar yang masih tersambung ke ruang yang disapu diberi tahu dan kembali ke
   beranda. Hanya ruang yang keadaannya berubah yang disiarkan.
4. Apa yang boleh dilihat tiap pemain dihitung satu fungsi, `selectView(state,
viewerId, now)`. Server mengirim hasilnya ke tiap koneksi setiap kali
   keadaan sebuah ruang berubah. Klien tidak pernah menyaring data; ia hanya
   menampilkan. Tampilan membawa `serverNow`, dan klien menghitung sisa waktu
   dari selisih jamnya dengan jam server, jadi jam perangkat yang salah tidak
   mengubah timer.
5. Setiap pesan klien diperiksa zod di batas server, dan pesan gerak membawa
   nomor ronde dan jumlah langkah yang diketahui pengirim. Pesan yang tidak
   cocok dengan keadaan server dijawab `stale-move` tanpa mengubah apa pun.

## Alternatif yang ditolak

| Pendekatan                                                           | Alasan ditolak                                                                                                                                                                                          |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Satu pewaktu (`setTimeout`) per peristiwa di server                  | Aturan waktu jadi tersebar di luar mesin dan sulit diuji tanpa jam sungguhan. Pewaktu yang menunggu bisa terlambat atau terlewat saat keadaan berubah (pemain putus, host pindah, ronde diakhiri host). |
| Mengirim seluruh keadaan ruang ke semua klien dan menyaring di klien | Melanggar spek: data yang bertanda "Tidak" tidak boleh sampai ke perangkat pemain, dan klien yang dimodifikasi bisa membacanya.                                                                         |
| Klien menjalankan timer sendiri dari jam perangkat                   | Jam perangkat bisa salah. Server satu-satunya sumber kebenaran waktu.                                                                                                                                   |

## Akibat

- Tiap aturan punya uji unit tanpa jaringan dan tanpa jam. Uji
  memajukan waktu dengan memanggil `tick` dengan `now` yang berbeda, misalnya
  selisih 59,9 dan 60,25 detik untuk timer 1:00.
- Ronde berakhir paling lambat satu tick (250 ms) setelah waktunya, di dalam
  toleransi 1 detik dari spek. Sebuah gerak yang tiba tepat pada batas waktu
  ditolak sebagai `not-playing`, walau `tick` belum sempat berjalan.
- Kerahasiaan terpusat: menguji `selectView` sudah menguji apa yang bisa
  dilihat setiap peran (pemain, lawan, rekan tim, penonton, presenter).
- Server mengerjakan `tick` dan `selectView` untuk semua ruang tiap 250 ms.
  Untuk ruang berisi paling banyak 8 pemain dan satu proses, bebannya kecil.
- Ruang hidup di memori satu proses. Memulai ulang proses menghapus ruang;
  klien menangani ini dengan pesan "ruang sudah tidak ada" dan membuang
  kredensial lama.
