/**
 * Dashboard customer — halaman pertama setelah masuk.
 *
 * Berkas ini adalah SUMBER kunci (lihat catatan di `account.ts`): tipenya objek
 * biasa supaya `MessageKey` bisa diturunkan darinya tanpa lingkaran.
 *
 * Nada kalimatnya operasional ("truk Anda sedang bongkar", "lengkapi data"),
 * bukan analitis. Angka 30 hari di sini hanya konteks; pembacaan rinci ada di
 * halaman Laporan, jadi teksnya tidak memakai istilah laporan seperti
 * "utilisasi" atau "rata-rata pemanfaatan slot".
 */
export const customerDashboard = {
  'customerDashboard.title': 'Dashboard',
  'customerDashboard.subtitle': 'Ringkasan operasional {name}.',

  /* Perlu tindakan */
  'customerDashboard.actions.title': 'Perlu tindakan Anda',
  'customerDashboard.actions.desc':
    'Ada {count} booking yang menunggu Anda. Tanpa ini, truk tidak bisa berjalan sesuai jadwal.',
  'customerDashboard.actions.clear':
    'Tidak ada yang perlu dikerjakan. Semua booking Anda sudah beres.',
  'customerDashboard.actions.incomplete':
    'Data booking belum lengkap — isi plat nomor dan jenis truk.',
  'customerDashboard.actions.approval':
    'Menunggu persetujuan Admin. Anda tidak perlu melakukan apa pun selain memastikan datanya benar.',
  'customerDashboard.actions.open': 'Buka booking',
  'customerDashboard.actions.dueIn': 'sisa {count} menit',
  'customerDashboard.actions.duePassed': 'batas lewat',

  /* Di gudang */
  'customerDashboard.onsite.title': 'Truk Anda di gudang',
  'customerDashboard.onsite.desc':
    'Posisi truk hari ini, diperbarui otomatis saat petugas memperbarui status.',
  'customerDashboard.onsite.empty': 'Belum ada truk Anda di gudang saat ini.',
  'customerDashboard.onsite.processing': 'Sedang bongkar muat · {count} menit',
  'customerDashboard.onsite.assigned':
    'Di dock, menunggu mulai · {count} menit',
  'customerDashboard.onsite.waiting': 'Menunggu di gerbang · {count} menit',
  'customerDashboard.onsite.justNow': 'Baru diperbarui',

  /* KPI 30 hari */
  'customerDashboard.kpi.title': '30 hari terakhir',
  'customerDashboard.kpi.window': '{from} – {to}',
  'customerDashboard.kpi.trips': 'Total trip',
  'customerDashboard.kpi.tripsHint':
    '{completed} selesai · {cancelled} batal · {noShow} tidak datang',
  'customerDashboard.kpi.onTime': 'Tepat waktu',
  'customerDashboard.kpi.onTimeHint': 'Truk masuk sesuai jadwalnya.',
  'customerDashboard.kpi.wait': 'Rata-rata tunggu',
  'customerDashboard.kpi.waitHint': 'Dari gerbang masuk sampai mulai dilayani.',
  'customerDashboard.kpi.turnaround': 'Rata-rata total waktu',
  'customerDashboard.kpi.turnaroundHint':
    'Dari gerbang masuk sampai keluar gudang.',

  /* Tren */
  'customerDashboard.trend.title': 'Trip 14 hari terakhir',
  'customerDashboard.trend.desc': '{count} trip dalam dua minggu.',
  'customerDashboard.trend.empty':
    'Belum ada trip dalam dua minggu terakhir. Grafik akan muncul setelah booking pertama Anda berjalan.',
  'customerDashboard.trend.aria':
    'Grafik batang trip per hari: {total} trip, terbanyak {peak} trip pada {date}.',
  'customerDashboard.trend.tooltip': 'trip',

  /* Booking berikutnya */
  'customerDashboard.next.title': 'Booking berikutnya',
  'customerDashboard.next.empty':
    'Belum ada booking berikutnya. Buat booking agar truk Anda mendapat slot.',
  'customerDashboard.next.waiting':
    'Semua booking berikutnya masih menunggu tindakan Anda.',
  'customerDashboard.next.create': 'Buat booking',

  /* Papan informasi */
  'customerDashboard.info.title': 'Papan informasi',
  'customerDashboard.info.hours': 'Jam operasional {open}–{close}',
  'customerDashboard.info.empty': 'Belum ada informasi lain.',
  'customerDashboard.info.error': 'Informasi dari gudang gagal dimuat.',
  'customerDashboard.info.viewAll': 'Lihat semua',
  'customerDashboard.info.new': 'Baru',
  'customerDashboard.info.open': 'Baca',
  'customerDashboard.info.validUntil': 'Berlaku sampai {date}',
  'customerDashboard.info.published': 'Terbit {date}',
  'customerDashboard.info.stepsTitle': 'Langkah',
  'customerDashboard.info.watchVideo': 'Tonton video',
  'customerDashboard.info.sheetDescription':
    'Pengumuman, jam kantor, dan panduan dari gudang.',
  'customerDashboard.info.stepNumber': 'Langkah {number}',

  'customerDashboard.loading': 'Memuat ringkasan…',
  'customerDashboard.error': 'Ringkasan gagal dimuat.',
} as const
