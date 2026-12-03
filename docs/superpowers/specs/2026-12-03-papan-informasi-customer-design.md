# Papan Informasi Customer — Rancangan

Tanggal: 2026-12-03
Status: menunggu persetujuan

## 1. Maksud dan alasan

Customer membuka Beranda untuk menjawab tiga hal: apa yang harus saya kerjakan, di mana truk saya, dan kapan truk berikutnya. Ketiganya sudah ada. Yang belum ada adalah tempat untuk hal yang **diketahui gudang dan perlu diketahui customer**: pengumuman sementara ("dock 3 perbaikan"), jam kantor, dan cara memakai aplikasi.

Sekarang informasi seperti itu berpindah lewat WhatsApp atau telepon, hanya sampai ke customer yang kebetulan bertanya. Papan Informasi menaruh ketiganya di Beranda, dikelola Admin, tanpa menambah halaman baru bagi customer.

## 2. Tujuan

- Admin dapat menerbitkan satu informasi dalam waktu di bawah satu menit: jenis, judul, isi, sasaran gudang, masa berlaku.
- Customer melihat informasi terbaru saat membuka Beranda; pengumuman kedaluwarsa hilang sendiri.
- Customer dapat membaca panduan langkah-per-langkah tanpa meninggalkan aplikasi.
- Jam operasional hanya punya satu sumber angka: Pengaturan, bukan teks yang diketik ulang.

## 3. Bukan tujuan

- Bukan sistem notifikasi: tidak ada push, email, atau badge di luar Beranda.
- Tidak ada penargetan per customer di versi ini; sasaran hanya global atau per gudang.
- Tidak ada konten dua bahasa per item. Isi ditulis Admin dalam satu bahasa; label antarmuka tetap `id`/`en`.
- Tidak ada editor teks kaya (HTML/markdown), komentar, suka, atau laporan siapa yang membaca.
- Tidak ada pemutar video di dalam aplikasi; video dibuka lewat tautan.

## 4. Anti-goals (gagal walau fitur "jalan")

- Papan menutupi atau mendahului "Perlu tindakan Anda" — satu-satunya hal yang menghentikan truk.
- Jam kerja di papan berbeda dari jam yang dipakai mesin slot.
- Info kedaluwarsa tetap tampil karena Admin lupa menghapusnya.
- Gambar panduan terhapus job pembersih karena tabelnya tidak didaftarkan sebagai rujukan.
- Kegagalan memuat papan membuat seluruh Beranda kosong.

## 5. Batasan

- Hanya `ADMIN` yang menulis. Customer hanya membaca.
- Unggahan gambar: PNG/JPG, maks 2 MB, nama berkas berawalan `info-`; video tidak diunggah.
- Isi teks disimpan sebagai teks biasa. Baris baru dipertahankan; HTML tidak dirender.
- Endpoint customer memakai `requireExactRole('CUSTOMER')`; identitas dari sesi.
- Semua teks antarmuka lewat `useT()` dengan kunci di `id` dan `en`.
- Migrasi baru; jangan menyunting migrasi yang sudah diterapkan (batasan #37).
- Hentikan dev server sebelum `prisma generate` (batasan #29).

## 6. Pendekatan yang dipertimbangkan

**A. Kolom di `warehouse_settings`.** Satu blok teks panjang. Termurah. Ditolak: tidak ada daftar, tidak ada kedaluwarsa per pengumuman, panduan panjang bercampur dengan pengumuman.

**B. Tabel item + langkah + catatan baca (dipilih).** Satu item satu informasi; jenis menentukan tampilan; langkah hanya untuk panduan.

**C. Skema sendiri per jenis.** Pengumuman, jam kerja, dan panduan masing-masing punya tabel/bentuk. Ditolak: tiga mesin untuk satu layar, dan setiap jenis baru butuh migrasi.

## 7. Keputusan

Diambil pengguna:

1. Bentuk: **daftar item**, bukan satu blok teks.
2. Jam kerja: **keduanya** — jam dock dihitung dari Pengaturan, jam kantor ditulis manual sebagai item.
3. Panduan: **langkah bergambar/video**.

Panggilan saya, boleh dikoreksi:

4. Video memakai **tautan** (YouTube/URL `https`), bukan unggahan. Unggahan yang ada hanya menerima PNG/JPG maksimal 2 MB.
5. Sasaran **per gudang opsional**; kosong = semua gudang.
6. Penanda **titik "BARU" per akun**, hanya untuk pengumuman.
7. Letak kartu: **setelah booking berikutnya**, sebelum grid Truk Anda/KPI.
8. Layar Admin: **halaman `/info-board`** di menu Manajemen, bukan tab Pengaturan.
9. Isi satu bahasa; label antarmuka dua bahasa.
10. Gagal memuat papan **tidak menjatuhkan Beranda**; kartu punya status memuat/galat sendiri.

## 8. Model data

Enum:

```prisma
enum InfoKind {
  ANNOUNCEMENT
  HOURS
  GUIDE
}
```

`info_items`:

| Kolom | Tipe | Catatan |
|---|---|---|
| `id` | uuid | |
| `kind` | `InfoKind` | |
| `title` | varchar(120) | |
| `body` | varchar(4000) | Boleh kosong hanya untuk `GUIDE` yang punya langkah |
| `warehouse_id` | int null | null = semua gudang |
| `sort_order` | int, default 0 | |
| `is_pinned` | bool, default false | |
| `is_active` | bool, default true | |
| `published_at` | timestamptz, default now | Bisa diisi tanggal masa depan = terjadwal |
| `expires_at` | timestamptz null | null = tidak kedaluwarsa |
| `created_by_id` | uuid null | Set null saat akun dihapus |
| `created_at`, `updated_at` | timestamptz | |

`info_steps` (hanya untuk `GUIDE`):

| Kolom | Tipe |
|---|---|
| `id` | uuid |
| `item_id` | uuid, cascade |
| `sort_order` | int |
| `title` | varchar(120) null |
| `body` | varchar(2000) null |
| `image_url` | varchar(255) null |
| `video_url` | varchar(500) null |

`info_reads`:

| Kolom | Tipe |
|---|---|
| `item_id` | uuid, cascade |
| `user_id` | uuid, cascade |
| `read_at` | timestamptz, default now |

Primary key `(item_id, user_id)`.

Relasi balik yang ditambahkan: `Warehouse.infoItems`, `User.infoItems`, `User.infoReads`.

`info_reads` terpisah dari item karena "sudah dibaca" milik satu akun. Menaruh `read_at` di item akan membuat satu customer menghilangkan titik "BARU" untuk semua orang.

`created_by_id` disimpan sebagai jejak penulis, tetapi tidak ditampilkan di layar Admin versi ini.

## 9. Aturan tampil (server)

Item terlihat oleh customer bila **semua** benar:

1. `is_active = true`
2. `published_at <= now`
3. `expires_at IS NULL OR expires_at > now`
4. `warehouse_id IS NULL` **atau** aturan gudang customer kosong **atau** `warehouse_id` ada di aturan gudangnya.

Aturan gudang kosong berarti customer tidak dibatasi (lihat memori #30), jadi ia memang berhak melihat item untuk semua gudang; ini bukan kebocoran. Customer yang dibatasi hanya melihat item global dan item untuk gudang di daftarnya.

Urutan: `is_pinned DESC`, jenis (pengumuman → jam kerja → panduan), `sort_order ASC`, `published_at DESC`, `created_at DESC`.

Jam operasional tidak disimpan di item. Server membaca `operating_start_minute`/`operating_end_minute` dari `warehouse_settings` dan mengirimkannya sebagai `operatingHours: { open, close }` memakai `minuteToLabel`.

Item berjenis `HOURS` adalah catatan tambahan (jam kantor, shift, hari libur). Jam dock tetap dihitung dari Pengaturan dan selalu tampil.

## 10. API

Customer:

- `GET /api/info` → `{ operatingHours, items: [{ ...item, read, warehouseName, steps }] }`
- `POST /api/info/:id/read` → 204. Hanya bila item terlihat oleh customer; kalau tidak, 404. Idempoten (upsert).

Admin:

- `GET /api/info/items` → semua item + langkah + nama gudang.
- `POST /api/info/items` → buat item; langkah ditulis dalam satu transaksi.
- `PATCH /api/info/items/:id` → ubah item; langkah diganti utuh dalam satu transaksi.
- `DELETE /api/info/items/:id` → hapus.

Unggahan:

- `PUT /api/uploads/info` (ADMIN) → `handleUpload('info')`.

Router: satu `infoRouter` di `/api/info` dengan penjagaan per rute (pola modul `reports`), bukan dua prefix. Rute `/items` didaftarkan sebelum rute `/:id/read`. Respons customer sudah tersaring dan terurut di server; klien tidak menyaring ulang.

Validasi:

- `title` 1..120; `body` 1..4000 untuk `ANNOUNCEMENT`/`HOURS`, boleh kosong untuk `GUIDE` yang punya langkah.
- `warehouseId` harus ada bila diisi.
- `expiresAt` harus setelah `publishedAt` bila keduanya diisi.
- `steps` maksimal 30; tiap langkah minimal punya satu dari `title`/`body`/`imageUrl`/`videoUrl`.
- `videoUrl` harus `https://` dan ≤ 500 karakter.
- `imageUrl` harus hasil unggahan kita dan berawalan `info-`. Tanpa syarat ini, logo atau denah bisa dipasang sebagai gambar langkah lalu terhapus saat diganti.
- `HOURS` dan `ANNOUNCEMENT` tidak boleh punya langkah.

## 11. Layar Admin `/info-board`

- Tabel: jenis, judul, sasaran gudang, status (tayang / terjadwal / kedaluwarsa / nonaktif), urutan, aksi. Tanpa kolom penulis atau jumlah pembaca.
- Tombol "Tambah informasi" membuka dialog.
- Form: jenis, judul, isi, gudang (Semua + daftar), sematkan, aktif, terbit, kedaluwarsa.
- Untuk `GUIDE`: editor langkah (tambah/hapus/urutkan). Tiap langkah: judul, isi, unggah gambar dengan pratinjau, tautan video.
- Hapus dengan konfirmasi. Mengubah jenis item yang sudah punya langkah meminta konfirmasi bahwa langkah akan dibuang.
- Menu `nav.infoBoard` di grup Manajemen, ikon `Megaphone`.
- Rute berkas: `src/routes/_authenticated/info-board.tsx` dengan `RequireAuth roles={['ADMIN']}`; route tree diregenerasi setelah berkas ditambahkan.

## 12. Kartu di Beranda

- Komponen `InfoBoard` mandiri dengan query sendiri (`['info']`).
- Urutan halaman: `AttentionBand` → `NextBookingCard` → `InfoBoard` → grid `OnSiteCard`/`Metrics` → `TrendChart`.
- Isi:
  - Baris jam: "Jam operasional 08:00–17:00" dari `operatingHours`.
  - Maksimal tiga item teratas; pengumuman yang belum dibaca lebih dulu di dalam jenisnya.
  - Tiap item: ikon + label jenis, judul, satu baris ringkas, tanggal (terbit/berlaku sampai), titik "BARU" untuk pengumuman belum dibaca.
  - Tombol "Lihat semua" membuka seluruh item.
- Membuka item → Sheet berisi isi penuh + langkah. Untuk pengumuman, sheet terbuka seketika lalu menandai baca secara optimistis; `POST /read` berjalan di latar. Bila gagal, titik "BARU" dikembalikan tanpa mengganggu layar.
- Tidak ada event socket baru di versi ini. Query `['info']` memakai `staleTime` 60 detik dan refetch saat jendela kembali fokus; terbitan Admin terlihat pada pembukaan atau navigasi berikutnya.
- Status: skeleton sendiri saat memuat; galat ringkas + "Coba lagi" di dalam kartu. Tidak memakai `ErrorBlock` halaman, supaya kegagalan papan tidak mengosongkan Beranda.
- Kosong: baris jam tetap tampil + "Belum ada informasi lain."
- Seluler: satu kolom; sheet setinggi layar.

## 13. Pembersihan unggahan

`pruneOrphanUploads` wajib menambahkan `info_steps.image_url` ke daftar rujukan. Tanpa itu, semua gambar panduan dihapus dalam 24 jam (lihat memori #41). Gambar yang diganti atau item yang dihapus menjadi yatim dan dibersihkan setelah tenggang 24 jam.

URL disimpan dalam bentuk `/api/uploads/info-...` seperti unggahan lain, sehingga `uploadedFileName()` mengenalinya. Validasi memakai dua syarat: URL berawalan `/api/uploads/info-` **dan** nama berkasnya berawalan `info-`. Nilai lama dari jenis unggahan lain ditolak, bukan dibersihkan diam-diam.

## 14. Pengujian

Server (`server/test/info.test.ts`):

- Hanya item aktif, sudah terbit, dan belum kedaluwarsa yang terlihat.
- Sasaran gudang: customer terbatas melihat item global + gudangnya, tidak melihat gudang lain.
- `read`: POST mengubah `read` menjadi true; item tak terlihat → 404; idempoten.
- CRUD hanya ADMIN; CUSTOMER mendapat 403.
- Langkah diganti utuh; validasi video dan gambar.
- `pruneOrphanUploads` tidak menghapus gambar langkah yang masih dirujuk.

Klien:

- Titik "BARU" hanya pada pengumuman yang belum dibaca; membuka sheet memanggil read dan titik hilang.
- Galat papan tidak menjatuhkan kartu lain di Beranda.
- Validasi form Admin: tanggal, langkah, gambar.
- Kamus `id`/`en` lengkap (tes paritas yang sudah ada).

## 15. Urutan kerja

1. Skema + migrasi + `prisma generate`.
2. Modul server + tes.
3. Unggahan `info` + pendaftaran pembersih.
4. API klien + tipe.
5. Layar Admin + menu + route tree.
6. Kartu Beranda + sheet.
7. Kamus `id`/`en`.
8. Tes klien + pemeriksaan manual.

## 16. Yang diserahkan ke pelaksana

- Nama komponen/berkas persis dan susunan rinci tabel Admin.
- Apakah "Lihat semua" berupa Sheet atau Dialog; saya condong ke Sheet karena panduan panjang lebih nyaman di ponsel.
- Cara menandai langkah yang punya gambar tanpa judul.
- Format tanggal lokal yang dipakai di kartu. Panggilan saya: `formatDateShort` untuk "berlaku sampai" dan `formatDateTime` untuk status terjadwal di layar Admin; tidak ada rentang tanggal dalam satu label.
