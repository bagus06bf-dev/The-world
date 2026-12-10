export const LONG_FORM_LEVELS = Object.freeze({
  'LF-0': [150, 300], 'LF-1': [400, 700], 'LF-2': [1000, 1500], 'LF-3': [3000, 5000]
});

// These synthetic ledgers are original reference material. Beats supply concrete
// actions, objections and observations so segment checks can use distinct witnesses.
const short = [
  ['Arsip Kabut', 'Tari', 'catatan pemilik', 'river', [
    ['pintu utara', 'nama pemilik', 'embun menutup angka pada kaca', 'Tari mengusap kaca dengan lengan', 'urutan nama tampak dari sisi dalam'],
    ['rak penyimpanan', 'kantong serah terima', 'kunci hanya dapat dikeluarkan setelah nama cocok', 'Tari mengecek label di punggung map', 'pemilik yang datang membawa salinan lama']
  ]],
  ['Pelataran Kapur', 'Bayu', 'pita penanda', 'pov', [
    ['batas pelataran', 'sepatu penjaga', 'pita biru menandai batas yang boleh dilalui', 'Bayu menunggu penjaga menyeberang', 'peluit dibunyikan dari balik pagar'],
    ['ruang jaga', 'tangga kapur', 'Sela mendengar langkah dari anak tangga ketiga', 'Sela menutup pintu angin', 'suara akhir datang dari lorong di sisinya']
  ]],
  ['Lembar Akhir', 'Ratih', 'log pemeriksaan', 'register', [
    ['bawah rak', 'sekrup lepas', 'rak miring setelah nampan ditarik', 'Ratih mengganjal kaki rak', 'kepala sekrup tertinggal di kain pel'],
    ['meja uji', 'lampu kaca', 'salah satu sambungan belum terlihat', 'Ratih memindahkan lampu menyamping', 'bayangan sambungan menjadi terpisah dari glazur'],
    ['ambang pintu', 'cap periksa', 'catatan belum boleh ditutup sebelum inspeksi', 'Ratih mencatat hasil inspeksi', 'kolom akhir menyebut sambungan kanan'],
    ['meja keluar', 'pita segel', 'halaman terakhir punya nomor seri ganda', 'Ratih mencoret salinan yang kosong', 'salinan yang sah berada dalam log']
  ]],
  ['Palang Bergema', 'Dimas', 'catatan ketukan', 'register', [
    ['depan palang', 'lonceng dua nada', 'peringatan pertama dibunyikan untuk pejalan', 'Dimas menyuruh pejalan mundur', 'nota menyebut hanya satu jeda uji'],
    ['lemari kaca', 'baris peringatan', 'baris ketiga sama dengan baris pembuka', 'Dimas menandai pengulangan yang disengaja', 'keterangan kedua merujuk ujung tangga'],
    ['pelataran', 'dua lembar identik', 'lembar tambahan menggandakan satu paragraf cetak', 'Dimas menyisihkan salinan berlebih', 'nomor halaman keduanya tidak berurutan'],
    ['balkon', 'bekas spidol', 'ketukan akhir belum sejalan dengan isyarat', 'Dimas menghapus isyarat sementara', 'hanya satu peringatan kedua tetap terbaca']
  ]],
  ['Kapal Pukul Enam', 'Nuri', 'peti kedelai', 'river', [
    ['dermaga', 'kain pengikat', 'tanda di pengikat memuat tanggal tiba', 'Nuri menyelipkan kain ke dalam peti', 'cap awal terlihat pada sudut kanan'],
    ['peron atas', 'tali pengganti', 'pengantar kedua mengenal simpul datar', 'Nuri memperlihatkan simpul lewat celah', 'tanda mula masih terikat di dalam'],
    ['bawah peron', 'tangga dermaga', 'perahu tidak dapat berlabuh di dekat tangga', 'Nuri memindah peti ke bantalan', 'pengawas mendengar nomor peti dibaca'],
    ['sisi kapal', 'papan miring', 'angkatan kedua perlu dilakukan bergantian', 'Nuri menukar urutan pemanggil', 'peti terlalu tinggi untuk lubang sisi'],
    ['ruang angkut', 'label kain', 'label luar serupa dengan label peti lain', 'Nuri meminta pemeriksa membuka pengikat', 'tanggal asli dapat dicocokkan'],
    ['pintu kapal', 'segel peti', 'asal dan tempat tiba sudah diverifikasi', 'Nuri menyaksikan peti dipasang segel', 'tanda awal terbaca hingga akhir'],
    ['pos keluar', 'catatan muat', 'peti masih harus masuk daftar giliran', 'Nuri menyalin urutan saksi', 'nama pengantar tidak ditambah sesudahnya'],
    ['ujung papan', 'papan muat', 'keberangkatan menunggu laporan peti terakhir', 'Nuri mengembalikan tanda selesai', 'kapal melepas tali setelah laporan lengkap']
  ]],
  ['Detur Taman Abu', 'Gita', 'peta berjalan', 'river', [
    ['pos lama', 'peta usang', 'jalan utara digambar sebelum hujan besar', 'Gita menandai tanggal peta', 'gambar lama berbeda dari rambu sementara'],
    ['garis peringatan', 'debu basah', 'tangga utara runtuh sejak malam', 'Gita memeriksa penanda resmi', 'kolom akses memuat detur selatan'],
    ['pos air', 'daftar penjaga', 'seorang penjaga mengenal rute di ingatan awal', 'Gita menunjukkan rute hari ini', 'ingatan lama tidak memperbarui daftar'],
    ['jembatan selatan', 'penyangga rel', 'papan penunjuk bergeser dua meter', 'Gita mencocokkan penyangga dengan peta kini', 'sisi sungai yang benar tampak dari hilir'],
    ['jalan kapur', 'penanda gerobak', 'dinding utara tidak terlihat dari bawah', 'Gita menanyakan titik belok pada petugas', 'petugas hanya menyebut detur terbuka'],
    ['pintu taman', 'tiket rute', 'tiket lama menyebut masuk dari utara', 'Gita mencatat akses aktual di tiket baru', 'pemeriksa mengesahkan sisi selatan'],
    ['jalur tengah', 'bekas hujan', 'jejak roda mengarah kembali ke utara', 'Gita tidak mengikuti bekas roda', 'pagar balok menyangga pemisah jalan'],
    ['pos akhir', 'nota lintas', 'satu nama penunjuk perlu diperbarui', 'Gita menyimpan peta lama sebagai arsip', 'nota aktif hanya menyebut detur selatan']
  ]]
];

const bell = [
  ['kolong menara', 'tali berbintik', 'bintik putih menunjukkan tali pelayanan lama', 'Rani melepas kait dari dinding', 'tanda bawah masih dapat dibaca'],
  ['kotak tugas', 'jadwal giliran', 'nama penjaga tertukar pada salinan lembap', 'Rani membandingkan kedua halaman', 'roda cap meninggalkan lekukan yang benar'],
  ['dinding timur', 'paku kuning', 'setiap tanda diberi paku dengan kepala berbeda', 'Rani membalik papan ke arah cahaya', 'kepala paku penanda pertama kusam'],
  ['tangga bawah', 'tas tukang', 'benda terakhir tidak ada di daftar timbang', 'Rani mengembalikan tas kepada magang', 'magang mengakui barang itu dari gudang'],
  ['papan kayu', 'lubang tali', 'jalur utama terhalang serat yang memuai', 'Rani memisahkan serat dengan kuku', 'ketebalan tali dapat dicatat tanpa tarikan'],
  ['pintu servis', 'meter kertas', 'hujan mengubah permukaan kayu di sekitar ambang', 'Rani menahan pintu untuk pencatatan awal', 'lembar terakhir tetap kering di tas'],
  ['pelataran', 'bak air', 'tanda pantulan membentuk garis sebelum senja', 'Rani menaruh bak di daerah teduh', 'air cepat menjadi tenang di sana'],
  ['sisi atap', 'engsel miring', 'engsel lama bergeser saat menara bergetar', 'Rani membatasi geraknya memakai kayu sisa', 'penjaga bisa melihat retak baru dari atas'],
  ['lorong atas', 'penanda jadwal', 'waktu percobaan mendahului kedatangan warga', 'Rani mengunci jalur ke lorong tinggi', 'suara uji akan didengar penjaga pelataran'],
  ['ruang lonceng', 'tali baru', 'simpul pengujian belum membawa beban penuh', 'Rani memasang tali uji pada cincin kecil', 'cincin penyangga tidak lagi berbunyi'],
  ['lubang pandang', 'catatan bunyi', 'bunyi pendek mencapai baris rumah pertama', 'Rani meminta catatan pembanding', 'penjaga melaporkan waktu tanpa memberi tafsir'],
  ['bawah balok', 'pengikat dara', 'burung mulai kembali begitu bunyi berakhir', 'Rani menunggu sampai sayap tidak terdengar', 'papan lapis tetap terangkat separuh'],
  ['jendela atas', 'isyarat telapak', 'pelataran belum kosong meski pagar ditutup', 'Rani menunda tarikan kedua', 'satu warga membawa anak keluar lewat samping'],
  ['tepi roda', 'serat serabut', 'serat pada roda bekas tidak mengikuti arah tali', 'Rani memindahkan penjepit ke sisi lain', 'tarikan kedua dapat dilakukan dari ambang'],
  ['sudut suara', 'pita kapur', 'getaran pada ujung balok jauh lebih kecil', 'Rani membandingkan garis tes pertama', 'dua hasil menunjukkan engsel tetap di tempat'],
  ['ruang timbang', 'catatan uji', 'seorang magang menawarkan perkiraan bunyi tambahan', 'Rani memisahkan perkiraan dari bunyi teramati', 'catatan uji menyisakan kolom untuk saksi'],
  ['jalur roda', 'penahan besi', 'pelat akhirnya berhenti saat penahan tersentuh', 'Rani meminta dua orang melihat posisi pelat', 'saksi berdiri pada tanda yang berbeda'],
  ['puncak tangga', 'kartu izin', 'ketua warga telah tiba dengan kartu yang masih utuh', 'Rani menunjukkan garis hasil percobaan', 'izin sudah ditandatangani sebelum tarikan akhir'],
  ['bawah lonceng', 'tali penentu', 'tali baru dapat membawa beban sesuai catatan', 'Rani membunyikan lonceng di hadapan saksi', 'bunyi melewati jendela sesuai giliran'],
  ['dekat ambang', 'daftar suara', 'waktu di pelataran cocok dengan catatan magang', 'Rani menandatangani kolom kejadian', 'tidak ada penambahan bunyi dalam kolom berikut'],
  ['lemari bawah', 'cap malam', 'cap digunakan hanya untuk kerja yang telah ditutup', 'Rani menyegel catatan tarikan resmi', 'dua lembar saksi tertinggal di map'],
  ['pintu barat', 'lentera kecil', 'lampu jalan dinyalakan untuk petugas terakhir', 'Rani mematikan lentera ruang kerja', 'warna terakhir tampak di kaca pintu'],
  ['tangga luar', 'payung lipat', 'warga bertemu kembali setelah pulang dari pelataran', 'Rani mempersilakan magang turun lebih dulu', 'anak yang tadi keluar masih membawa ember'],
  ['sebelah pagar', 'kunci cadangan', 'penyimpanan kunci disaksikan penjaga malam', 'Rani memberikan kunci tanpa membawa log keluar', 'penjaga membaca cap di tempatnya']
];
const archive = [
  ['pos bungkusan', 'cincin kunci', 'jejak kapur pada cincin milik petugas yang berhenti', 'Sari mencatat pemegang lama', 'nomor cincin berbeda dari nomor lemari'],
  ['rak rendah', 'surat hujan', 'arsip dua tahun lalu memuat kejadian yang tidak dipersoalkan', 'Sari memisahkan surat basah dari dokumen serah terima', 'surat bertanggal sebelum pemindahan pintu'],
  ['meja ambang', 'lilin biru', 'pengumuman tertera di dua lembar tembusan', 'Sari memeriksa tanggal mulai kewenangan', 'satu salinan belum dibubuhi waktu'],
  ['lorong selatan', 'gagang kuningan', 'sela pintu mengeluarkan bau minyak kayu', 'Sari memeriksa pengunci dari arah lorong', 'garis gores sesuai catatan bengkel'],
  ['kotak nomor', 'sampul saksi', 'nama calon saksi ditulis lebih dahulu dari nama pengawas', 'Sari memanggil saksi dengan daftar hari ini', 'nama mereka muncul pada halaman terpisah'],
  ['ruang peta', 'gambar gudang', 'rute penyerahan lama menembus pelataran yang telah dipagar', 'Sari menempelkan gambar lama di belakang map', 'jalur pintu kini memiliki izin lain'],
  ['meja hitung', 'satuan segel', 'peti rusak memiliki tiga segel cadangan', 'Sari menghitung segel awal bersama petugas lama', 'tidak ada segel yang harus diambil dari peti'],
  ['jendela besi', 'pulpen bertali', 'waktu uji akan didengar oleh pedagang di gang', 'Sari menahan pengumuman sampai saksi lengkap', 'orang pertama datang sebelum lonceng'],
  ['kursi tamu', 'tiket pengantar', 'nama kedatangan dipisah dari nama pemegang wewenang', 'Sari memberi tempat duduk pada pengantar', 'pengantar tidak perlu menyentuh kunci'],
  ['pintu antara', 'garis kuning', 'pemegang lama berdiri pada sisi dalam batas', 'Sari memberi tanda penerima menunggu', 'saksi melihat batas dari dekat jendela'],
  ['rak lantai', 'bekas tinta', 'tangan penjaga lama meninggalkan bekas pada sampul', 'Sari membalik sampul tanpa menghapus bekas', 'bekas tinta akan menjadi penanda salinan pertama'],
  ['tengah ruang', 'lencana penerima', 'penerima membawa lencana yang dikirim hari itu', 'Sari mencocokkan nomor dengan surat masuk', 'surat masuk diberi waktu sesudah daftar pagi'],
  ['lemari sempit', 'surat wewenang', 'tanda tangan hanya berlaku di depan dua saksi', 'Sari membacakan batas wewenang', 'larangan membawa berkas keluar tetap berlaku'],
  ['jendela tinggi', 'jam mekanik', 'jarum sudah melewati jadwal siang', 'Sari meminta dua saksi memastikan waktu', 'keduanya menyebut menit yang sama'],
  ['papan pengurus', 'kartu pemegang', 'kolom perpindahan memiliki tanda tangan asli', 'Sari menyaksikan kunci arsip berpindah tangan', 'dua saksi melihat kunci yang sama'],
  ['kaki meja', 'tali pembungkus', 'petugas baru masih berada di batas biru', 'Sari menyerahkan kartu pemegang baru', 'petugas lama meletakkan lencana di bawah lampu'],
  ['pembatas rak', 'nomor aktif', 'nomor lama belum dicabut dari papan pengumuman', 'Sari membatalkan nomor pemegang lama', 'arsip lama tetap berada dalam map tertutup'],
  ['rak surat masuk', 'surat kecil', 'surat yang diterima sebelumnya masih belum diproses', 'Sari menyebutkan status kepada penerima', 'surat dicap sebagai tugas pemegang baru'],
  ['sudut utara', 'palang lemari', 'penerima harus mencoba mengunci pintu dari luar', 'Sari menyaksikan percobaan tanpa menyentuh kunci', 'nomor pintu dan nomor segel tidak berubah'],
  ['meja keluar', 'buku giliran', 'kolom saksi telah terisi kedua nama', 'Sari menutup buku serah terima', 'waktu dan nomor pertama terbaca di halaman akhir'],
  ['gang sempit', 'pintu pagoda', 'pemegang lama hendak kembali mengambil mantel', 'Sari mengantar tanpa menyerahkan kunci kembali', 'mantel menggantung di sisi luar'],
  ['lemari keluar', 'penanda cuti', 'penjaga baru mengulang batas tugas dengan bahasanya', 'Sari mencatat penerimaan batas tanggung jawab', 'penjaga lama tidak ikut menandatangani lagi'],
  ['balkon depan', 'daftar esok', 'nama pemegang baru sudah tertera di papan kecil', 'Sari memastikan petugas pagi dapat membacanya', 'tinta halaman tidak berasal dari log lama'],
  ['ujung gang', 'bak penampung', 'angin membawa sisa air dari atap ke jalan', 'Sari meninggalkan daftar aktif di dalam gedung', 'serah terima sudah berakhir saat rumah tutup']
];

export const LONG_FORM_MATERIAL = [...short,
  ['Menara Sebelum Senja', 'Rani', 'riwayat tarikan', 'tower', bell],
  ['Sisi Dalam Garis Biru', 'Sari', 'daftar peralihan', 'transfer', archive]
];

const opening = {
  river: (who, place, item) => `Sesampainya di ${place}, ${who} menahan ${item} dengan satu tangan agar tidak terlepas. Udara dari sisi luar mendesak masuk. Ia memberi waktu kepada orang di depannya untuk melihat apa yang selama ini hanya ia dengar dari percakapan sebelumnya.`,
  pov: (who, place, item) => `Di ${place}, ${who} baru melihat ${item} ketika permukaan lantai mulai terang. Dari posisi itu, pandangannya terbatas. Ia merapatkan pakaian dan menunggu sampai satu isyarat dari arah pintu menandakan bahwa perjalanan boleh diteruskan.`,
  register: (who, place, item) => `Sebelum membuat catatan di ${place}, ${who} memperhatikan ${item} dari sisi yang paling dekat dengan jendela. Orang di sekitarnya memberi ruang. Ia masih perlu menghubungkan benda di hadapannya dengan catatan yang akan dibaca setelah tempat itu ditutup.`,
  tower: (who, place, item) => `Di ${place}, ${who} menyadari betapa banyak cara seseorang bisa mendengar suara yang sama. Ia mengamati ${item} sambil menunggu suara orang di bawah turun menjadi percakapan biasa. Seharian ia menjaga agar contoh percobaan tidak disamakan dengan peristiwa yang akan diumumkan.`,
  transfer: (who, place, item) => `Dari ${place}, ${who} bisa mengikuti gerakan orang tanpa mengulurkan tangan ke ${item}. Ada alasan mengapa jarak itu perlu dipertahankan. Sejak pagi, mereka membedakan siapa yang melihat, siapa yang memegang, dan siapa yang boleh menyatakan urusan selesai.`
};

export function writeBeat(kind, name, details, depth) {
  const [place, item, obstacle, action, resolution] = details;
  const notes = [
    opening[kind](name, place, item),
    `Ia mengulang hal yang dapat diperiksa dengan suara rendah: ${obstacle}. Orang yang bersebelahan dengannya menghadap benda yang sama sehingga catatan mereka bisa dibandingkan sebelum berpindah. ${action}. Yang tampak kemudian ialah ${resolution}.`,
    `Ia membiarkan jeda cukup panjang agar kesimpulan itu tidak menelan tindakan yang mendahuluinya. Pada tepi catatan ia menuliskan lokasi, ${place}, dan mencatat ${item} sebagai benda yang digunakan dalam pemeriksaan. Orang di belakangnya boleh menambahkan apa yang mereka saksikan sendiri pada kolom yang berbeda.`,
    `Keduanya membaca kembali baris terakhir dari tempat masing-masing. Sesudah itu ia memberi jalan kepada orang lain di ${place}. Ia menyimpan keterangan yang baru diperiksa sepenuhnya dan membiarkan pertanyaan lain dibawa ke giliran berikutnya. Di bagian kosong, ia membuat satu tanda kecil supaya batas kedua bagian dapat ditemukan lagi.`,
    `Sejenak ia memikirkan apa yang akan terjadi jika kejadian di ${place} hanya diteruskan sebagai kabar. Seseorang mungkin akan mengingat ${item} tetapi lupa siapa yang dapat melihatnya. Ia kembali menengok tempat semula. Ia ingin ketelitian yang mereka lakukan hari itu meninggalkan jejak yang masih bisa diperiksa ketika orang-orang yang hadir sudah pulang.`
  ];
  return notes.slice(0, depth).join(' ');
}
