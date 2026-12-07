# ADR-0004: Estafet antar-tim memakai satu estafet per tim, dan layar presenter melihat keduanya

## Status

Diterima. Berlaku di kode sekarang.

## Konteks

Tim Lawan Tim mendapat cara main kedua: tiap tim menjalankan estafetnya
sendiri menuju tujuan yang sama. Aturan giliran di dalam tim harus persis
sama dengan mode Estafet, dan mode Estafet serta Tim Lawan Tim yang lama
tidak boleh berubah. Dua hal perlu diputuskan: di mana keadaan estafet tiap
tim disimpan, dan apa yang boleh dilihat layar presenter, yang selama ini
selalu diperlakukan sebagai penonton tanpa tim.

## Keputusan

1. Cara main disimpan sebagai pengaturan `teamPlay: 'serentak' | 'estafet'`,
   bukan sebagai mode kelima. Mode tetap `tim-lawan-tim`, sehingga pembagian
   tim, syarat mulai, dan hasil sesi dipakai apa adanya. Di mode lain mesin
   selalu menyimpan `serentak`; skema pesan memberi `serentak` bila nilainya
   tidak dikirim.
2. `RoundState` mendapat `teamRelays: Record<TeamId, RelayState> | null` di
   samping `relay` yang lama. `relay.ts` bekerja pada "slot estafet": satu
   untuk seisi ruang di Estafet, satu per tim di estafet antar-tim. Langkah,
   saran, dan perpindahan giliran adalah kode yang sama untuk keduanya.
3. Slot seorang pemain ditentukan dari urutan giliran yang memuat dirinya,
   bukan dari isi pesan. Pesan langkah dan saran tidak menyebut tim, jadi
   tidak ada cara mengarahkannya ke tim lawan.
4. `selectView` mengisi `round.relay` dengan estafet tim si pemirsa, sehingga
   layar Estafet di ponsel dipakai ulang. Tim lawan hanya muncul di
   `round.teamRelays` sebagai jumlah langkah dan status sampai.
5. Layar presenter menerima `stage` untuk kedua tim: judul artikel sekarang,
   judul rute, pemegang giliran, akhir giliran, dan jumlah saran. Ini satu
   pengecualian dari aturan "presenter sama dengan penonton tanpa tim".
6. Hasil ronde menyimpan `teamRoutes`, satu rute per tim; `relayRoute` tetap
   khusus Estafet.

## Akibat

- Uji Estafet dan Tim Lawan Tim yang lama lulus tanpa diubah isinya; hanya
  data uji yang ditulis tangan mendapat medan baru.
- Layar presenter terlihat seisi ruangan, jadi di cara main ini posisi tim
  lawan bisa dibaca dari layar itu. Kerahasiaan antar-tim hanya dijamin di
  perangkat pemain. Bila itu tidak diinginkan, `stage` cukup dikosongkan di
  `selectView` dan kolom presenter hanya menampilkan jumlah langkah.
- Urutan giliran sesi tetap satu daftar untuk semua pemain; tiap tim memutar
  bagiannya sendiri. Pemain yang dipindahkan host ke tim lain di antara ronde
  membuat giliran pembuka tim itu dihitung dari susunan tim ronde-ronde
  sebelumnya, jadi pergeseran "satu orang tiap ronde" bisa meleset satu kali.
