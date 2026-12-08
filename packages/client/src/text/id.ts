import { NAME_HIDDEN_CHARACTER } from '@wiki-sprint/shared';
import type {
  BackRule,
  Difficulty,
  FindRule,
  Mode,
  RejectReason,
  TeamId,
  TeamPlay,
  ThemeIcon,
  UserThemeProblem,
} from '@wiki-sprint/shared';
import type { FailureReason } from '../state/connection';

export const t = {
  wordmark: 'Wiki Sprint',
  home: {
    title: 'Wiki Sprint',
    nameLabel: 'Nama panggilan',
    nameHint: '1–16 karakter, tanpa emoji gabungan. Diingat di perangkat ini.',
    createHeading: 'Jadi host',
    createHint: 'Atur ronde, lalu bagikan tautan ke tim.',
    create: 'Buat ruang',
    joinHeading: 'Gabung ke ruang',
    codeLabel: 'Kode ruang',
    codeHint: '4 huruf atau angka dari host.',
    join: 'Gabung',
    otherRoomHeading: 'Bukan ruang ini?',
    rulesHeading: 'Cara main',
    rules: [
      'Semua pemain mulai dari artikel Wikipedia yang sama.',
      'Pindah artikel hanya lewat tautan di dalam artikel.',
      'Sampai di artikel tujuan sebelum waktu habis.',
    ],
  },
  account: {
    signIn: 'Masuk dengan Google',
    signInHint: 'Opsional. Main tetap bisa tanpa akun.',
    signedInAs: 'Masuk sebagai',
    signOut: 'Keluar',
    signInFailed: 'Gagal masuk dengan Google. Coba lagi, atau main tanpa akun.',
    signOutFailed: 'Gagal keluar. Coba lagi sebentar lagi.',
    myThemes: 'Tema saya',
  },
  themes: {
    heading: 'Tema saya',
    intro: 'Tema buatanmu bisa dicari dan dipakai semua host.',
    back: 'Kembali ke beranda',
    create: 'Buat tema',
    loading: 'Memuat tema…',
    loadFailed: 'Tema belum bisa dimuat. Coba lagi sebentar lagi.',
    retry: 'Coba lagi',
    more: 'Muat lagi',
    empty: 'Kamu belum punya tema.',
    edit: 'Ubah',
    editLabel: (name: string) => `Ubah tema ${name}`,
    remove: 'Hapus',
    removeLabel: (name: string) => `Hapus tema ${name}`,
    removeQuestion: (name: string) => `Hapus tema ${name}?`,
    removeConfirm: 'Ya, hapus',
    removeCancel: 'Batal',
    removeFailed: 'Tema belum bisa dihapus. Coba lagi sebentar lagi.',
    articleCount: (count: number) => `${count} artikel`,
    byOwner: (count: number, owner: string) => `${count} artikel · oleh ${owner}`,
    newHeading: 'Tema baru',
    editHeading: 'Ubah tema',
    name: 'Nama tema',
    nameHint: '3–40 karakter.',
    description: 'Keterangan',
    descriptionHint: 'Opsional, paling banyak 120 karakter.',
    icon: 'Ikon',
    icons: {
      campuran: 'Acak',
      geografi: 'Peta',
      tokoh: 'Tokoh',
      makanan: 'Mangkuk',
      sains: 'Labu kimia',
      sejarah: 'Candi',
      olahraga: 'Bola',
      budaya: 'Topeng',
      teknologi: 'Cip',
      alam: 'Daun',
      bintang: 'Bintang',
      buku: 'Buku',
      musik: 'Not musik',
      film: 'Film',
      hati: 'Hati',
      bendera: 'Bendera',
      jejak: 'Jejak kaki hewan',
      roket: 'Roket',
    } satisfies Record<ThemeIcon, string>,
    articles: 'Artikel',
    addLabel: 'Tambah artikel',
    addHint: 'Ketik judul, pilih dari daftar, lalu tambahkan satu per satu.',
    add: 'Tambah',
    counter: (count: number) => `${count} dari 8–60`,
    noArticles: 'Belum ada artikel.',
    removeArticle: 'Hapus',
    removeArticleLabel: (title: string) => `Hapus ${title} dari daftar`,
    save: 'Simpan',
    saving: 'Menyimpan…',
    cancel: 'Batal',
    searchFailed: 'Pencarian gagal. Ketik judul lengkap, lalu tambahkan.',
    addDuplicate: 'Artikel itu sudah ada di daftar.',
    addMissing: 'Artikel tidak ditemukan di Wikipedia. Periksa judulnya.',
    addNotArticle: 'Hanya artikel biasa yang bisa ditambahkan, bukan kategori atau halaman lain.',
    addFull: 'Daftar sudah berisi 60 artikel.',
    addUnreachable: 'Wikipedia belum bisa dihubungi, jadi artikel belum bisa diperiksa. Coba lagi.',
    problems: {
      'name-length': 'Nama tema harus 3–40 karakter.',
      'name-characters': 'Nama tema memuat karakter tak terlihat. Hapus karakter itu.',
      'description-length': 'Keterangan paling banyak 120 karakter.',
      'description-characters': 'Keterangan memuat karakter tak terlihat. Hapus karakter itu.',
      'articles-count': 'Tema perlu 8 sampai 60 artikel.',
      'articles-duplicate': 'Ada artikel yang sama dua kali di daftar.',
      'title-invalid': 'Ada judul artikel yang tidak bisa dipakai. Hapus, lalu tambahkan lagi.',
      'title-not-article':
        'Ada judul yang bukan artikel biasa, misalnya kategori atau halaman pengguna. Hapus judul itu.',
      shape: 'Tema belum lengkap. Periksa lagi isinya.',
    } satisfies Record<UserThemeProblem, string>,
    failures: {
      unauthenticated: 'Kamu sudah keluar. Masuk dengan Google dulu, lalu coba lagi.',
      forbidden: 'Tema ini milik orang lain, jadi tidak bisa kamu ubah.',
      'not-found': 'Tema ini sudah tidak ada.',
      limit: 'Kamu sudah punya 30 tema. Hapus satu dulu untuk membuat yang baru.',
      'rate-limited': 'Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.',
      invalid: 'Tema tidak diterima server. Periksa lagi isinya.',
      unavailable: 'Tema belum bisa disimpan. Coba lagi sebentar lagi.',
    },
  },
  connecting: 'Menyambung ke ruang…',
  connection: {
    reconnecting: 'Menyambung ulang…',
    unreachable: 'Server belum bisa dihubungi. Mencoba lagi…',
  },
  crash: {
    title: 'Terjadi kesalahan',
    body: 'Layar ini gagal ditampilkan. Muat ulang halaman untuk kembali ke ruang.',
    reload: 'Muat ulang',
    home: 'Ke beranda',
  },
  replaced: {
    title: 'Sesi ini dibuka di tab lain',
    body: 'Ruangmu sekarang dipakai di tab atau perangkat lain. Lanjutkan di sini kalau mau pindah lagi.',
    takeOver: 'Lanjutkan di sini',
  },
  lobby: {
    roomLabel: 'Ruang',
    inviteLabel: 'Tautan undangan',
    copyLink: 'Salin tautan',
    copied: 'Tautan tersalin',
    showQr: 'Kode QR',
    hideQr: 'Tutup kode QR',
    qrLabel: 'Kode QR tautan undangan',
    qrHint: 'Teman bisa memindai kode ini dengan kamera ponsel untuk masuk.',
    deviceLegend: 'Perangkat ini',
    playMode: 'Ikut main',
    presenterMode: 'Layar presenter',
    presenterFull: 'Ruang sudah penuh, jadi perangkat ini tetap jadi layar presenter.',
    presenterFullOf: (capacity: number) =>
      `Ruang sudah berisi ${capacity} pemain, jadi perangkat ini tetap jadi layar presenter.`,
    makeScreen: 'Jadikan layar',
    makeScreenOf: (name: string) => `Jadikan layar: ${name}`,
    unmakeScreen: 'Kembalikan jadi pemain',
    unmakeScreenOf: (name: string) => `Kembalikan jadi pemain: ${name}`,
    screenHelp:
      'Mau layar besar di perangkat lain? Gabungkan perangkat itu ke ruang, lalu tekan Jadikan layar.',
    screenLimit: 'Satu ruang paling banyak punya 3 layar presenter.',
    screenSeatFull: 'Ruang sudah penuh, jadi perangkat itu tetap jadi layar presenter.',
    screenSeatFullOf: (capacity: number) =>
      `Ruang sudah berisi ${capacity} pemain, jadi perangkat itu tetap jadi layar presenter.`,
    screenWrongPhase: 'Layar presenter hanya bisa diatur di lobi dan di antara ronde.',
    playersHeading: 'Pemain',
    playerColumn: 'Nama',
    actionColumn: 'Aksi',
    hostTag: '(host)',
    youTag: '(kamu)',
    watchingTag: '(menonton)',
    disconnectedTag: '(terputus)',
    watch: 'Menonton',
    unwatch: 'Batal menonton',
    start: 'Mulai',
    waitForHost: 'Menunggu host memulai.',
    blocked: {
      'no-players': 'Belum ada pemain yang ikut main.',
      'team-empty': 'Tiap tim perlu minimal satu pemain.',
      'wrong-phase': 'Sesi sedang berjalan.',
    } as Partial<Record<RejectReason, string>>,
  },
  settings: {
    heading: 'Pengaturan',
    hint: 'Host yang mengatur ronde.',
    betweenHeading: 'Ronde berikutnya',
    betweenHint: 'Ubah ronde yang belum dimainkan sebelum lanjut.',
    mode: 'Mode',
    theme: 'Tema',
    themeMixed: 'Campuran',
    themeMixedHint: 'Pasangan acak diambil dari semua topik.',
    themeHint: (description: string, articles: number) => `${description} ${articles} artikel.`,
    themeFallback: (wanted: string, used: string) =>
      `Tema ini belum punya pasangan ${wanted}, jadi ronde ${wanted} memakai pasangan ${used}.`,
    themeLine: (name: string) => `Tema ${name}`,
    themeChange: 'Ganti tema',
    themeUserLine: 'Tema buatan pengguna',
    themeUserHint: 'Tema buatan pengguna: tingkat kesulitan hanya mengatur waktu dan aturan ronde.',
    themeDialogHeading: 'Pilih tema',
    themeDialogClose: 'Tutup',
    themeTabs: 'Jenis tema',
    themeTabBuiltIn: 'Tema bawaan',
    themeTabUser: 'Buatan pengguna',
    themeSearch: 'Cari tema',
    themeMineOnly: 'Tema saya',
    themeSearching: 'Mencari tema…',
    themeNoResults: 'Belum ada tema yang cocok.',
    themeSearchFailed: 'Daftar tema belum bisa dimuat. Coba lagi sebentar lagi.',
    themeMore: 'Muat lagi',
    themeLoadingMore: 'Memuat…',
    themeAllLoaded: 'Sudah semua.',
    themeGone: 'Tema ini sudah tidak tersedia. Pilih tema lain.',
    roundCount: 'Jumlah ronde',
    capacity: 'Kapasitas ruang',
    capacityOption: (players: number) => `${players} pemain`,
    capacityTurnBased: 'Estafet hanya untuk ruang sampai 20 pemain.',
    capacityBelowPlayers: (players: number) =>
      `Sudah ada ${players} pemain di ruang, jadi kapasitas tidak bisa lebih kecil.`,
    arrange: 'Cara mengatur',
    sameForAll: 'Sama untuk semua ronde',
    perRound: 'Atur per ronde',
    turnSec: 'Waktu per giliran',
    teamPlay: 'Cara main tim',
    teamPlayHint: {
      serentak: 'Tiap pemain jalan sendiri di ponselnya.',
      estafet: 'Tiap tim berbagi satu artikel dan anggotanya bergiliran melangkah.',
    } satisfies Record<TeamPlay, string>,
    hints: 'Petunjuk',
    hintsOn: 'Boleh',
    hintsOff: 'Tidak',
    hintsHint: {
      on: 'Tiap pemain boleh meminta satu petunjuk per ronde, dengan potongan 150 poin.',
      off: 'Tidak ada petunjuk di ronde berikutnya.',
    },
    seconds: (n: number) => `${n} detik`,
    round: (n: number) => `Ronde ${n}`,
    allRounds: 'Semua ronde',
    roundLine: (difficulty: string, timer: string, article: string) =>
      `${difficulty} · ${timer} · artikel ${article}`,
    nextRounds: 'Ronde yang belum dimainkan',
    difficulty: 'Kesulitan',
    timer: 'Timer',
    timerDefault: (time: string) => `Ikut kesulitan (${time})`,
    article: 'Artikel',
    randomPair: 'acak',
    hostPair: 'pilihan host',
    choosePair: 'Pilih artikel',
    clearPair: 'Pakai acak',
    startArticle: 'Artikel awal',
    targetArticle: 'Artikel tujuan',
    searchHint: 'Ketik judul, lalu pilih dari daftar.',
    sharedScreenHint: 'Layar ini dilihat semua orang. Judul yang kamu ketik ikut terlihat.',
    noResults: 'Tidak ada judul yang cocok.',
    searchFailed: 'Pencarian gagal. Ketik judul lengkap, lalu pakai pasangan.',
    usePair: 'Pakai pasangan',
    cancelPair: 'Batal',
    checking: 'Memeriksa…',
    saving: 'Menyimpan…',
    pairSame: 'Artikel awal dan tujuan sama. Pilih dua artikel yang berbeda.',
    pairMissing: 'Artikel tidak ditemukan di Wikipedia. Periksa judulnya.',
    pairUnreachable:
      'Wikipedia belum bisa dihubungi, jadi artikel belum bisa diperiksa. Coba lagi.',
    rejected: 'Pengaturan tidak diterima server. Yang tampil adalah pengaturan yang berlaku.',
    wrongPhase:
      'Pengaturan tidak bisa diubah sekarang. Yang tampil adalah pengaturan yang berlaku.',
    back: 'Tombol Kembali',
    backOptions: {
      ikut: 'Ikut kesulitan',
      boleh: 'Boleh',
      tidak: 'Tidak',
    } satisfies Record<BackRule, string>,
    backHint: (difficulty: string, allowed: boolean) =>
      allowed
        ? `Di ronde ${difficulty} ini pemain boleh memakai tombol Kembali.`
        : `Di ronde ${difficulty} ini tidak ada tombol Kembali.`,
    backTag: (allowed: boolean) => (allowed ? 'Kembali: boleh' : 'Kembali: tidak'),
    find: 'Cari di halaman',
    findOptions: {
      boleh: 'Boleh',
      tidak: 'Tidak',
    } satisfies Record<FindRule, string>,
    findHint: 'Pintasan Ctrl+F / Cmd+F dimatikan. Menu cari bawaan browser tidak bisa dikunci.',
    findTag: 'Cari: tidak',
    autoAdvance: 'Lanjut otomatis',
    autoAdvanceOn: 'Nyala',
    autoAdvanceOff: 'Mati',
    autoAdvanceHint: 'Ronde berikutnya mulai sendiri 20 detik setelah hasil tampil.',
    banned: 'Artikel terlarang',
    bannedNone: 'Belum ada.',
    bannedHint: 'Ronde bisa jadi jauh lebih sulit.',
    bannedTag: (count: number) => `${count} terlarang`,
    bannedAdd: 'Tambah artikel',
    bannedTitle: 'Judul artikel',
    bannedUse: 'Larang',
    bannedRemove: (title: string) => `Hapus ${title} dari artikel terlarang`,
    bannedFull: 'Paling banyak 3 artikel terlarang per ronde.',
    bannedDuplicate: 'Artikel itu sudah dilarang.',
    bannedEndpoint: 'Artikel awal atau tujuan tidak boleh dilarang.',
    bannedNotArticle: 'Hanya artikel biasa yang bisa dilarang.',
    bannedSearchFailed: 'Pencarian gagal. Ketik judul lengkap, lalu tekan Larang.',
    roundRules: (line: string, rules: string[]) => [line, ...rules].join(' · '),
  },
  presenter: {
    joinHint: 'Pindai kode QR atau buka tautan, lalu isi nama.',
    noPlayers: 'Belum ada pemain. Bagikan kode ruang.',
    rounds: (count: number) => `${count} ronde`,
    from: 'Dari',
    arrivedCount: (arrived: number, total: number) => `${arrived} dari ${total} sampai`,
    teamRelayHeading: 'Estafet antar-tim',
    currentArticle: 'Artikel sekarang',
    suggestionCount: (count: number) => `${count} saran`,
  },
  crowd: {
    others: (count: number) => `dan ${count} pemain lain`,
    showAll: (count: number) => `Lihat semua ${count} pemain`,
    showLess: 'Ringkas daftar',
    arrived: (arrived: number, total: number) => `${arrived} dari ${total} sudah sampai`,
    underway: (count: number) => `${count} masih jalan`,
    dropped: (count: number) => `${count} terputus`,
    watching: (count: number) => `${count} menonton`,
    latest: 'Baru bergabung',
    moreSuggestions: (count: number) => `dan ${count} usulan lain`,
    winners: (names: string, more: number) => `${names} dan ${more} lainnya`,
  },
  teams: {
    names: { a: 'Tim A', b: 'Tim B' } satisfies Record<TeamId, string>,
    short: { a: 'A', b: 'B' } satisfies Record<TeamId, string>,
    members: (count: number) => `${count} pemain`,
    empty: 'Belum ada pemain.',
    switchSelf: 'Pindah tim',
    switchSelfTo: (team: string) => `Pindah tim ke ${team}`,
    moveTo: (team: string) => `Ke ${team}`,
    moveLabel: (name: string, team: string) => `Pindahkan ${name} ke ${team}`,
    lineup: 'Susunan tim',
    lineupHint: 'Pindahkan pemain sebelum ronde berikutnya.',
    arrived: (arrived: number, total: number) => `${arrived}/${total} sampai`,
    steps: (team: string, steps: number) => `${team} · ${steps} langkah`,
    stepCount: (steps: number) => `${steps} langkah`,
    yours: 'Timmu',
    rival: 'Lawan',
    progress: 'Posisi tim',
    watchingRelay: 'Kamu melihat jumlah langkah kedua tim.',
    wrongPhase: 'Tim hanya bisa diubah di lobi atau di antara ronde.',
    notHost: 'Hanya host yang bisa memindahkan pemain lain.',
  },
  attribution: 'Sumber: Wikipedia bahasa Indonesia, CC BY-SA 4.0',
  intro: {
    round: (index: number, count: number) => `Ronde ${index} dari ${count}`,
    from: 'Dari',
    to: 'Ke',
    startsIn: 'Mulai dalam',
    doublePoints: 'Ronde terakhir: poin dihitung dua kali.',
    banned: 'Dilarang',
  },
  play: {
    target: 'Tujuan',
    timer: 'Sisa waktu',
    steps: 'Langkah',
    back: 'Kembali',
    route: 'Rute',
    loading: 'Memuat artikel…',
    endRound: 'Akhiri ronde',
    stepLimit: 'Batas langkah ronde ini sudah tercapai, jadi langkah itu tidak dihitung.',
    banned: (titles: string[]) => `Dilarang: ${titles.join(', ')}`,
    bannedLink: 'Artikel terlarang di ronde ini',
    bannedMove: 'Artikel itu dilarang di ronde ini.',
    findForbidden: 'Cari di halaman dilarang',
    findBlocked: 'Mencari di halaman dilarang di ronde ini.',
    arrivedTitle: 'Kamu sampai',
    arrivedBody: (steps: number) => `${steps} langkah. Tunggu pemain lain atau sampai waktu habis.`,
    watchOthersHint: 'Sekarang kamu bisa melihat posisi pemain lain di papan.',
    watchingTitle: 'Kamu menonton ronde ini',
    watchingBody: 'Kamu ikut lagi di ronde berikutnya.',
    watchingByChoice:
      'Kamu memilih menonton. Ubah pilihan itu di hasil ronde untuk ikut main lagi.',
  },
  hint: {
    button: 'Petunjuk',
    used: 'Petunjuk terpakai',
    confirm: (cost: number) => `Petunjuk memotong ${cost} poin ronde ini. Pakai?`,
    yes: 'Ya',
    cancel: 'Batal',
    looking: 'Mencari petunjuk…',
    found: (title: string) => `Coba tautan: ${title}`,
    none: 'Belum ada petunjuk dari artikel ini. Jatahmu tidak terpakai.',
    failed: 'Petunjuk belum bisa diambil. Jatahmu tidak terpakai.',
    tag: 'Petunjuk',
  },
  watch: {
    heading: 'Menonton langsung',
    nowWatching: 'Ditonton sekarang',
    switch: 'Ganti pemain',
    choose: 'Pilih pemain',
    route: 'Rute sejauh ini',
    unseen: 'bagian yang tidak terlihat',
    readOnly: 'Kamu hanya menonton. Tautan di artikel tidak bisa diklik.',
    pane: (name: string) => `Artikel yang sedang dibuka ${name}`,
    loadFailed: 'Artikel yang ditonton gagal dimuat.',
  },
  relay: {
    turn: 'Giliran',
    yourTurn: 'Giliranmu',
    seconds: 'detik',
    turnOver: 'Giliranmu sudah habis, jadi langkah itu tidak dihitung.',
    ownTurn: 'Sekarang giliranmu. Klik tautannya lagi untuk pindah.',
    suggestions: 'Saran',
    noSuggestions: 'Belum ada saran.',
    pickHint: 'Pilih saran, atau klik tautan di artikel.',
    suggestHint: 'Klik tautan di artikel untuk memberi saran.',
    yourSuggestion: 'saranmu',
    pick: (title: string, name: string) => `Pindah ke ${title}, saran ${name}`,
    pickOwn: (title: string) => `Pindah ke ${title}, saranmu`,
    order: 'Urutan giliran',
    complete: 'Tim sampai di tujuan.',
    teamRoute: 'Rute tim',
    teamRoutes: 'Rute tiap tim',
    turnOf: (name: string) => `Giliran: ${name}`,
    totalSteps: 'Total langkah',
  },
  article: {
    failed: 'Artikel gagal dimuat. Langkahmu tidak dihitung.',
    missing: 'Artikel itu tidak ditemukan. Langkahmu tidak dihitung.',
    rateLimited:
      'Wikipedia sedang membatasi permintaan. Langkahmu tidak dihitung. Coba lagi sebentar lagi.',
    offline: 'Langkahmu belum terkirim karena koneksi terputus. Langkah tidak dihitung.',
    retry: 'Coba lagi',
  },
  board: {
    heading: 'Papan',
    show: 'Lihat papan',
    hide: 'Tutup papan',
    player: 'Pemain',
    steps: 'Langkah',
    status: 'Status',
    arrived: 'Sampai',
    underway: 'Jalan',
    dropped: 'Terputus',
    currentlyAt: 'Sedang di',
  },
  result: {
    heading: (index: number) => `Hasil ronde ${index}`,
    endedBy: {
      complete: 'Semua pemain sampai.',
      timeout: 'Waktu habis.',
      host: 'Host mengakhiri ronde.',
    },
    teamComplete: 'Satu tim sampai lengkap.',
    teamArrived: 'Satu tim sampai di tujuan.',
    nobodyLeft: 'Tidak ada lagi pemain yang bisa sampai.',
    teamWon: (team: string) => `${team} menang`,
    draw: 'Seri',
    teamScore: 'Skor tim',
    stepsUnit: 'langkah',
    place: 'Urutan',
    player: 'Pemain',
    points: 'Poin',
    steps: 'Langkah',
    time: 'Waktu',
    noTime: 'Tidak sampai',
    parts: {
      steps: (points: number) => `Langkah ${points}`,
      time: (points: number) => `Waktu ${points}`,
      hint: (points: number) => `Petunjuk \u2212${points}`,
    },
    doubled: '×2',
    doubledLabel: 'Ronde terakhir, poin dikali dua',
    notArrived: 'Belum sampai',
    status: 'Status',
    success: 'Berhasil',
    failure: 'Belum berhasil',
    timeLeft: 'Sisa waktu',
    routesHeading: 'Rute',
    routeHint: 'Tiap judul membuka artikel aslinya di Wikipedia.',
    standingsHeading: 'Klasemen sementara',
    nextPlayersHeading: 'Pemain ronde berikutnya',
    nextPlayersHint: 'Yang menonton tidak ikut main di ronde berikutnya.',
    next: 'Ronde berikutnya',
    toFinal: 'Lihat hasil akhir',
    finish: 'Akhiri sesi',
    finishQuestion: 'Akhiri sesi untuk semua pemain?',
    finishConfirm: 'Ya, akhiri',
    finishCancel: 'Batal',
    waitForHost: 'Menunggu host melanjutkan.',
    autoNext: (clock: string) => `Ronde berikutnya dalam ${clock}`,
    autoFinal: (clock: string) => `Hasil akhir dalam ${clock}`,
    autoPaused: 'Lanjut otomatis dijeda',
    autoPause: 'Jeda',
    autoResume: 'Lanjutkan hitung mundur',
  },
  replay: {
    heading: 'Tayangan ulang rute',
    restart: 'Putar ulang',
    skip: 'Lewati',
    progress: (step: number, total: number) => `Langkah ${step} dari ${total}`,
    routeOf: (name: string) => `Rute ${name}`,
    shortest: 'Rute terpendek',
    longest: 'Paling berliku',
    done: 'Tayangan ulang selesai.',
    nobodyArrived: 'Belum ada yang sampai.',
    shortestLine: (names: string, steps: number) => `Rute terpendek: ${names}, ${steps} langkah.`,
    longestLine: (name: string, steps: number) => `Paling berliku: ${name}, ${steps} langkah.`,
  },
  journey: {
    heading: 'Tayangan ulang perjalanan',
    watch: 'Tonton perjalanan',
    watchOf: (name: string) => `Tonton perjalanan ${name}`,
    pane: (name: string) => `Artikel yang dibuka ${name}`,
    close: 'Tutup',
    loading: 'Memuat perjalanan…',
    failed: 'Perjalanan ini tidak bisa ditayangkan.',
    articleFailed: 'Artikel gagal dimuat, jadi tayangan dihentikan.',
    done: 'Tayangan ulang perjalanan selesai.',
  },
  final: {
    heading: 'Hasil akhir',
    winner: (names: string) => `Juara: ${names}`,
    rank: 'Peringkat',
    rankShort: '#',
    player: 'Pemain',
    points: 'Poin',
    rounds: 'Selesai',
    steps: 'Langkah',
    round: 'Ronde',
    outcome: 'Hasil',
    timeLeft: 'Sisa waktu',
    noTimeLeft: 'Tidak ada',
    draw: 'Seri',
    teamWinner: (team: string) => `Pemenang: ${team}`,
    team: 'Tim',
    wins: 'Menang',
    draws: 'Seri',
    coopResult: (successes: number, rounds: number) => `Berhasil ${successes} dari ${rounds} ronde`,
    totalTimeLeft: 'Total sisa waktu',
    again: 'Main lagi',
    waitForHost: 'Menunggu host memulai lagi.',
  },
  modes: {
    balapan: 'Balapan',
    'tim-lawan-waktu': 'Tim Lawan Waktu',
    estafet: 'Estafet',
    'tim-lawan-tim': 'Tim Lawan Tim',
  } satisfies Record<Mode, string>,
  teamPlays: {
    serentak: 'Serentak',
    estafet: 'Estafet',
  } satisfies Record<TeamPlay, string>,
  difficulties: {
    easy: 'Easy',
    medium: 'Medium',
    hard: 'Hard',
    professional: 'Professional',
  } satisfies Record<Difficulty, string>,
  notice: {
    roomNotFound: 'Ruang itu sudah tidak ada. Buat ruang baru atau minta tautan baru dari host.',
    roomFull: 'Ruang sudah penuh. Minta host membuat ruang lain.',
    roomFullOf: (capacity: number) =>
      `Ruang sudah penuh (${capacity} pemain). Minta host membuat ruang lain.`,
    seatGone: 'Kamu sudah tidak tercatat di ruang itu. Gabung lagi dengan nama dan kode ruang.',
    badName: 'Isi nama panggilan, 1–16 karakter.',
    nameHidden:
      'Nama ini memuat emoji gabungan atau karakter tak terlihat. Hapus karakter itu, lalu coba lagi.',
    badCode: 'Kode ruang terdiri dari 4 huruf atau angka.',
    offline: 'Koneksi ke server terputus. Tunggu tersambung lagi, lalu coba sekali lagi.',
    copyFailed: 'Tautan tidak bisa disalin otomatis. Salin dari teks di atas.',
    serverBusy: 'Server sedang penuh. Coba buat ruang lagi beberapa menit lagi.',
    generic: 'Permintaan gagal. Coba lagi sebentar lagi.',
  },
};

/** The mode as one line: Tim Lawan Tim played as a relay says so. */
export function modeLine(settings: { mode: Mode; teamPlay: TeamPlay }): string {
  return settings.mode === 'tim-lawan-tim' && settings.teamPlay === 'estafet'
    ? `${t.modes[settings.mode]} · ${t.teamPlays.estafet}`
    : t.modes[settings.mode];
}

/** The session in one line for the lobby: mode, theme when one is set, and the number of rounds. */
export function lobbyLine(settings: {
  mode: Mode;
  teamPlay: TeamPlay;
  theme: { name: string } | null;
  roundCount: number;
}): string {
  return [
    modeLine(settings),
    ...(settings.theme === null ? [] : [t.settings.themeLine(settings.theme.name)]),
    t.presenter.rounds(settings.roundCount),
  ].join(' · ');
}

/** `players` is how many are seated, for the refusal that speaks of them. */
export function settingsNoticeText(reason: FailureReason, players?: number): string {
  switch (reason) {
    case 'capacity-mode-limit':
      return t.settings.capacityTurnBased;
    case 'capacity-below-players':
      return players === undefined ? t.settings.rejected : t.settings.capacityBelowPlayers(players);
    case 'invalid-settings':
      return t.settings.rejected;
    case 'banned-endpoint':
      return t.settings.bannedEndpoint;
    case 'theme-unavailable':
      return t.settings.themeGone;
    case 'wrong-phase':
    case 'not-host':
      return t.settings.wrongPhase;
    default:
      return noticeText(reason);
  }
}

export function teamNoticeText(reason: FailureReason): string {
  switch (reason) {
    case 'wrong-phase':
      return t.teams.wrongPhase;
    case 'not-host':
      return t.teams.notHost;
    default:
      return noticeText(reason);
  }
}

export function relayNoticeText(reason: FailureReason): string {
  return reason === 'own-turn' ? t.relay.ownTurn : noticeText(reason);
}

/** `capacity` is how many players the room seats, when the caller knows it. */
export function presenterNoticeText(reason: FailureReason, capacity?: number): string {
  switch (reason) {
    case 'room-full':
      return capacity === undefined ? t.lobby.presenterFull : t.lobby.presenterFullOf(capacity);
    case 'presenter-limit':
      return t.lobby.screenLimit;
    default:
      return noticeText(reason);
  }
}

/** Why a member's device could not be made a presenter screen, or seated as a player again. */
export function screenNoticeText(reason: FailureReason, capacity?: number): string {
  switch (reason) {
    case 'room-full':
      return capacity === undefined ? t.lobby.screenSeatFull : t.lobby.screenSeatFullOf(capacity);
    case 'presenter-limit':
      return t.lobby.screenLimit;
    case 'wrong-phase':
      return t.lobby.screenWrongPhase;
    default:
      return noticeText(reason);
  }
}

/** Why a name was refused, from the issues of the shared name rule. */
export function nameNoticeText(issues: readonly { message: string }[]): string {
  return issues.some((issue) => issue.message === NAME_HIDDEN_CHARACTER)
    ? t.notice.nameHidden
    : t.notice.badName;
}

export function noticeText(reason: FailureReason): string {
  switch (reason) {
    case 'room-not-found':
      return t.notice.roomNotFound;
    case 'offline':
      return t.notice.offline;
    case 'room-full':
      return t.notice.roomFull;
    case 'unknown-player':
    case 'not-in-room':
      return t.notice.seatGone;
    case 'step-limit':
      return t.play.stepLimit;
    case 'banned-article':
      return t.play.bannedMove;
    case 'server-busy':
      return t.notice.serverBusy;
    case 'theme-unavailable':
      return t.settings.themeGone;
    default:
      return t.notice.generic;
  }
}
