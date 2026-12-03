export const infoBoard = {
  'infoBoard.title': 'Papan Informasi',
  'infoBoard.description':
    'Pengumuman, jam kantor, dan panduan yang tampil di Beranda customer.',
  'infoBoard.create': 'Tambah informasi',
  'infoBoard.listTitle': 'Daftar informasi',
  'infoBoard.count': '{count} informasi.',
  'infoBoard.loading': 'Memuat informasi...',
  'infoBoard.empty':
    'Belum ada informasi. Tambah pengumuman pertama untuk customer.',
  'infoBoard.searchPlaceholder': 'Cari judul informasi',

  'infoBoard.kind.announcement': 'Pengumuman',
  'infoBoard.kind.hours': 'Jam kantor',
  'infoBoard.kind.guide': 'Panduan',

  'infoBoard.status.active': 'Aktif',
  'infoBoard.status.scheduled': 'Terjadwal',
  'infoBoard.status.expired': 'Kedaluwarsa',
  'infoBoard.status.inactive': 'Nonaktif',

  'infoBoard.col.kind': 'Jenis',
  'infoBoard.col.title': 'Judul',
  'infoBoard.col.target': 'Sasaran',
  'infoBoard.col.status': 'Status',
  'infoBoard.col.order': 'Urutan',
  'infoBoard.col.actions': 'Aksi',

  'infoBoard.allWarehouses': 'Semua gudang',
  'infoBoard.pinned': 'Disematkan',
  'infoBoard.stepCount': '{count} langkah',

  'infoBoard.createTitle': 'Tambah informasi',
  'infoBoard.createDesc':
    'Informasi tampil di Beranda customer sesuai sasaran gudang dan masa berlakunya.',
  'infoBoard.editTitle': 'Ubah informasi',
  'infoBoard.editDesc':
    'Perbarui isi, sasaran, dan masa berlaku informasi ini.',
  'infoBoard.createAction': 'Tambah',
  'infoBoard.saveAction': 'Simpan',
  'infoBoard.saved': 'Informasi disimpan',
  'infoBoard.created': 'Informasi ditambahkan',
  'infoBoard.edit': 'Ubah informasi',

  'infoBoard.delete': 'Hapus',
  'infoBoard.deleteTitle': 'Hapus informasi?',
  'infoBoard.deleteBody':
    '"{title}" dihapus permanen, termasuk langkah dan gambarnya.',
  'infoBoard.deleted': 'Informasi dihapus',

  'infoBoard.kindChangeTitle': 'Buang langkah panduan?',
  'infoBoard.kindChangeBody':
    'Item ini masih punya {count} langkah. Mengubah jenis dari Panduan akan membuang seluruh langkah saat disimpan.',
  'infoBoard.kindChangeConfirm': 'Ubah jenis dan buang langkah',

  'infoBoard.label.kind': 'Jenis',
  'infoBoard.label.title': 'Judul',
  'infoBoard.label.body': 'Isi',
  'infoBoard.label.warehouse': 'Sasaran gudang',
  'infoBoard.label.publishedAt': 'Terbit',
  'infoBoard.label.expiresAt': 'Kedaluwarsa',
  'infoBoard.label.isPinned': 'Sematkan di atas',
  'infoBoard.label.isActive': 'Aktif',
  'infoBoard.label.order': 'Urutan',

  'infoBoard.hint.publishedAt': 'Kosongkan untuk terbit sekarang.',
  'infoBoard.hint.expiresAt': 'Kosongkan bila tidak kedaluwarsa.',
  'infoBoard.hint.warehouse': 'Kosong berarti semua gudang.',
  'infoBoard.hint.pinned': 'Item disematkan tampil lebih dulu.',
  'infoBoard.hint.active': 'Item nonaktif tidak tampil di Beranda customer.',
  'infoBoard.placeholder.title': 'Mis. Dock 3 perbaikan',
  'infoBoard.placeholder.body':
    'Isi informasi. Baris baru dipertahankan; HTML tidak dirender.',

  'infoBoard.steps.title': 'Langkah panduan',
  'infoBoard.steps.description':
    'Urutan langkah mengikuti urutan di bawah. Setiap langkah minimal berisi salah satu dari judul, isi, gambar, atau video.',
  'infoBoard.steps.add': 'Tambah langkah',
  'infoBoard.steps.empty': 'Belum ada langkah. Panduan boleh hanya berisi isi.',
  'infoBoard.steps.remove': 'Hapus langkah',
  'infoBoard.steps.up': 'Naikkan',
  'infoBoard.steps.down': 'Turunkan',
  'infoBoard.steps.number': 'Langkah {number}',
  'infoBoard.steps.labelTitle': 'Judul langkah',
  'infoBoard.steps.labelBody': 'Isi langkah',
  'infoBoard.steps.labelVideo': 'Tautan video',
  'infoBoard.steps.videoHint':
    'Tautan https:// (mis. YouTube). Tidak diunggah.',
  'infoBoard.steps.upload': 'Unggah gambar',
  'infoBoard.steps.replaceImage': 'Ganti gambar',
  'infoBoard.steps.removeImage': 'Hapus gambar',
  'infoBoard.steps.uploading': 'Mengunggah...',
  'infoBoard.steps.imageHint':
    'PNG atau JPG, diperkecil otomatis sebelum diunggah.',
  'infoBoard.steps.unreadable': 'Berkas gambar tidak bisa dibaca.',

  'infoBoard.validation.titleRequired': 'Judul wajib diisi.',
  'infoBoard.validation.titleTooLong': 'Judul maksimal {max} karakter.',
  'infoBoard.validation.bodyRequired': 'Isi wajib diisi untuk jenis ini.',
  'infoBoard.validation.bodyTooLong': 'Isi maksimal {max} karakter.',
  'infoBoard.validation.guideContent':
    'Panduan butuh isi atau minimal satu langkah.',
  'infoBoard.validation.expires': 'Kedaluwarsa harus setelah waktu terbit.',
  'infoBoard.validation.video':
    'Tautan video langkah {number} harus diawali https://.',
  'infoBoard.fixBeforeSave': 'Lengkapi isian wajib sebelum menyimpan.',
} as const
