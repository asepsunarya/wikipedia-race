# ADR-0016: Penonton menonton langsung sejak ronde dimulai

## Status

Diterima. Berlaku di kode sekarang. Melengkapi ADR-0005.

## Konteks

Menonton langsung (ADR-0005) mengikuti satu aturan: layar menonton pemain yang
judul artikelnya ia terima lewat `view`. Di Balapan judul itu hanya diberikan
kepada peserta ronde yang sudah sampai. Anggota yang ditandai "Menonton" bukan
peserta, jadi sepanjang ronde Balapan ia hanya melihat papan langkah. Di Tim
Lawan Tim (Serentak) penonton tanpa tim diperlakukan sebagai lawan kedua tim
dan juga tidak melihat apa pun; penonton yang punya tim hanya melihat timnya.
Orang yang memilih menonton justru orang yang paling tidak punya hal lain
untuk dilihat.

## Keputusan

1. **Yang ditandai menonton melihat semua peserta.** Anggota berperan pemain
   yang bertanda "Menonton" dan tidak ada di daftar peserta ronde yang sedang
   berjalan menerima artikel yang sedang dibuka setiap peserta, sejak hitung
   mundur ronde. Aturannya satu fungsi kecil di `shared/engine/visibility.ts`
   yang dipakai `canSeeArticleOf`, sehingga `selectView` dan penerus
   `watch:scroll` berubah bersama tanpa disentuh.
2. **Yang datang saat ronde berjalan tidak ikut.** Anggota yang masuk setelah
   ronde dimulai, dan yang sedang terputus saat ronde dimulai lalu tersambung
   lagi, menerima persis yang mereka terima sebelum keputusan ini: di Balapan
   jumlah langkah dan status sampai, di Tim Lawan Tim rekan setimnya. Masuk
   ke ruang tidak memerlukan izin siapa pun: kalau itu cukup, pemain yang
   sedang berjalan tinggal membuka tab kedua dengan kode ruang dan melihat
   semua rute, dan artikel tersembunyi Balapan tidak berarti lagi.
3. **Pembedanya tanda `watching` itu sendiri.** Mesin aturan hanya mengubah
   tanda itu di lobi, hasil ronde, dan hasil akhir (`wrong-phase` selain
   itu); anggota baru selalu dibuat tanpa tanda; tersambung lagi tidak
   menyentuhnya. Jadi tanda yang ada selama ronde berjalan pasti dipasang
   sebelum ronde itu dimulai, di depan seisi ruangan. Tidak ada daftar
   terpisah yang perlu disimpan di ronde.
4. **Tim Lawan Tim (Serentak): penonton melihat kedua tim**, punya tim atau
   tidak, termasuk rute pemain yang sudah sampai. Alasan memisahkan tim
   adalah peserta bisa membisikkan posisi lawan ke timnya sendiri; penonton
   tidak bermain untuk tim mana pun di ronde itu, dan memberinya separuh
   ruangan hanya karena ia kebetulan sudah dibagi ke sebuah tim membuat
   tontonannya bergantung pada hal yang tidak ia pilih. Peserta tetap hanya
   melihat rekan setim, sudah sampai atau belum.
5. **Balapan: rute tetap tidak dikirim.** Penonton menerima persis yang
   diterima peserta yang sudah sampai: artikel saat ini, bukan rutenya.
   "Rute sejauh ini" tetap disusun klien dari yang sempat dilihatnya.
6. **Layar presenter tidak ikut.** Layarnya dibaca seisi ruangan, termasuk
   pemain yang masih berjalan, jadi di Balapan dan Tim Lawan Tim ia tetap
   tidak menerima judul maupun posisi baca.
7. **Peserta yang tersingkir tidak ikut.** Peserta yang terputus melewati
   masa tenggang tetap peserta ronde itu; ia tetap menerima yang ia terima
   sebelumnya (di Balapan: jumlah langkah dan status sampai saja), juga
   setelah tersambung lagi.
8. **Mode estafet tidak berubah.** Di Estafet semua orang, termasuk penonton,
   sudah membaca artikel bersama; di Estafet antar-tim penonton sudah membaca
   estafet timnya (setiap pemain di mode itu punya tim).
9. **Klien tidak memutuskan apa pun.** Layar bermain sudah menonton siapa pun
   yang judulnya ada di `view`; yang berubah hanya label papan Balapan
   ("Sedang di …") untuk penonton dan pemuatan awal artikel awal di hitung
   mundur.

## Akibat

- **Kompromi yang diterima: penonton melihat rute lawan secara langsung.**
  Perangkat kedua seorang pemain yang bergabung dengan nama lain dan ditandai
  menonton di lobi, atau penonton yang duduk di sebelah pemain, bisa
  membocorkan rute. Tidak ada yang dibangun untuk mencegahnya: game ini
  dimainkan orang yang saling kenal, dan orang yang duduk bersebelahan sudah
  bisa saling melihat layar. Yang membatasi: tanda menonton hanya bisa diubah
  di lobi dan di antara ronde, tidak pernah saat ronde berjalan, dan terlihat
  semua orang di daftar pemain sebelum ronde dimulai, jadi host melihat siapa
  yang menonton dan bisa membatalkan tanda itu.
- Yang masuk terlambat tetap hanya melihat papan di Balapan. Ia bisa menandai
  dirinya menonton di hasil ronde dan menonton langsung mulai ronde
  berikutnya.
- Uji yang dulu menyatakan "penonton tidak melihat artikel di Balapan" dan
  "penonton tanpa tim melihat kedua tim sebagai lawan" diganti dengan aturan
  baru; uji untuk pemain yang masih berjalan, peserta tersingkir, yang masuk
  terlambat, dan layar presenter tidak berubah.
- Beban penerus posisi baca tidak berubah bentuknya: tetap hanya ke layar
  yang menyatakan sedang menonton pemain itu.
