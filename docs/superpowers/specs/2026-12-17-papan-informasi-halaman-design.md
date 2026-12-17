# Papan Informasi sebagai Halaman — Rancangan Ulang

Tanggal: 2026-12-17
Status: menunggu persetujuan

## 1. Maksud dan alasan

Papan Informasi saat ini dibuka sebagai laci (sheet) yang muncul di atas Beranda. Daftar dan
bacaannya digabung dalam satu laci yang bergulir bersama, informasi tidak punya alamat sendiri,
dan di desktop panduan bergambar terjepit di panel sempit. Pengguna tidak menyukai cara membukanya
maupun bentuk satu-panelnya.

Rancangan ulang memindahkan Papan Informasi menjadi halaman sendiri: daftar di satu sisi,
bacaan di sisi lain — sehingga berpindah informasi tidak perlu kembali ke Beranda, dan setiap
informasi bisa ditautkan, di-bookmark, dan dibuka dengan tombol kembali peramban.

## 2. Tujuan

- Membaca satu informasi punya alamat sendiri (`/info/<id>`), bisa dibagikan dan dibuka dari tautan.
- Di desktop, daftar dan bacaan tampil berdampingan; memilih baris lain langsung mengganti bacaan
  tanpa berpindah halaman.
- Di layar kecil (HP), daftar dan bacaan adalah dua layar terpisah dengan tombol kembali.
- Panduan punya lebar baca yang layak: gambar tidak terpotong, langkah bernomor terbaca.
- Menemukan informasi lebih cepat: penyaring jenis dan pencarian di daftar.
- Penanda "BARU" dan aturan tandai-baca tetap bekerja seperti sebelumnya, kini saat artikel
  benar-benar terlihat di layar baca.

## 3. Bukan tujuan

- Tidak ada perubahan API, payload, aturan visibilitas, atau skema. Semua data sudah ada di
  `GET /api/info`.
- Halaman Admin Papan Informasi (`/info-board`) tidak diubah.
- Kartu Papan Informasi di Beranda tidak dihapus; ia tetap menjadi pintu masuk dan ringkasan.
- Tidak ada laci, pop-up, atau panel ketiga untuk membaca. Tidak ada komentar, balasan, atau tanda
  suka.
- Bukan halaman gabungan semua isi yang dibentangkan tanpa batas; daftar tetap meringkas.

## 4. Anti-goals (gagal walau fitur "jalan")

- Membaca satu pengumuman menutup daftar sehingga customer tidak bisa berpindah informasi tanpanya
  kembali ke Beranda.
- URL tidak berubah saat berpindah item, sehingga "bagikan tautan" atau "kembali" membawa orang ke
  item yang salah.
- Menandai baca terjadi hanya karena daftar dibuka, bukan karena bacaannya dilihat.
- Halaman kosong atau galat memunculkan laci lama lagi sebagai cadangan diam-diam.
- Di layar sempit, dua panel dipaksakan berdampingan sampai teks terjepit.

## 5. Batasan

- Berlaku untuk peran `CUSTOMER` saja; staf tidak melihat Papan Informasi customer.
- Identitas dan visibilitas tetap ditentukan server (`visibilityWhere`); klien tidak menyaring
  ulang berdasarkan gudang atau tanggal — hanya menyaring jenis dan teks pencarian dari daftar yang
  sudah diizinkan server.
- Semua teks antarmuka lewat `useT()` dengan kunci di `id` dan `en`.
- Tidak ada migrasi baru, tidak ada dependensi baru.
- Mengikuti token tema yang ada (`src/styles/theme.css`); tidak ada palet atau huruf baru.

## 6. Pendekatan yang dipertimbangkan

**A. Memperbaiki laci yang ada** (lebih lebar, laci penuh di desktop). Cepat, tetapi masalah alamat
dan "satu panel bergulir" tetap ada. Ditolak pengguna.

**B. Halaman `/info` dengan dua panel di desktop; daftar dan baca terpisah di HP; `/info/<id>`
dapat dibagikan (dipilih).** Menjawab keluhan membuka dan menggabung, sekaligus mempertahankan
keunggulan "berpindah tanpa kembali ke Beranda". Biayanya satu tata letak responsif.

**C. Dua halaman terpisah di semua ukuran** (daftar `/info`, baca `/info/<id>`, tanpa panel kanan).
Paling sederhana, tetapi di desktop setiap perpindahan informasi berarti kembali dulu ke daftar.

**D. Semua item dibentangkan di Beranda dengan anchor.** Ditolak: papan panjang menenggelamkan
booking dan pita tindakan; pengumuman lama memenuhi Beranda.

## 7. Keputusan

Diambil pengguna:

1. Arah **B**: master–detail di desktop, daftar dan baca terpisah di layar kecil.
2. Papan menjadi halaman, dan mendapat tautan di sidebar customer: **Papan informasi** → `/info`.
3. Kartu di Beranda tetap ada sebagai pintu masuk.

Keputusan teknis (kami):

4. Dua rute customer: `/info` dan `/info/$itemId`, dijaga `RequireAuth roles={['CUSTOMER']}`.
   Nama berkas mengikuti pola `bookings/`: `routes/_authenticated/info/index.tsx` dan
   `routes/_authenticated/info/$itemId.tsx`; pohon rute di-regenerate.
5. Item yang sedang dibaca disimpan di URL. Di desktop, membuka `/info` tanpa id otomatis memilih
   item pertama yang terlihat dan mengganti URL (`replace`) menjadi `/info/<id>`, sehingga panel
   kanan tidak pernah kosong saat papan berisi dan URL-nya selalu bisa dibagikan. Di layar kecil
   `/info` tetap daftar; berpindah ke baca berarti rute `/info/<id>`.
6. Penyaring `jenis` (`announcement` | `hours` | `guide`) dan pencarian `q` disimpan di search
   param, dengan pola `validateSearch` yang sudah dipakai (`queue`, `master`). Nilai tak dikenal
   diabaikan (dianggap Semua / kosong). Dengan begitu "kembali" dari layar baca di HP mengembalikan
   daftar dalam keadaan yang sama, dan daftar tersaring bisa dibagikan.
7. Bila penyaring atau pencarian menyembunyikan item yang sedang dibaca, panel kanan **tetap
   menampilkan item itu** sampai pengguna memilih item lain — pilihan tidak dicabut diam-diam. Di
   `/info` tanpa pilihan (desktop), item pertama dari daftar tersaring yang dipilih; bila daftar
   tersaring kosong, panel kanan menampilkan ajakan memilih informasi.
8. Aturan tandai-baca tidak berubah (hanya pengumuman; optimistis; gagal = "BARU" kembali), hanya
   cara mengukur "terlihat" berganti dari tinggi laci ke tinggi viewport.
9. Dari Beranda tidak ada saringan yang dibawa: baris kartu menaut ke `/info/<id>` polos dan "Buka
   papan" ke `/info`. Tautan antaritem di dalam halaman membawa search param daftar yang sedang
   tampil, supaya daftar tersaring tidak hilang saat berpindah atau kembali.

## 8. Peta layar

### 8.1 Kartu Papan Informasi di Beranda (tetap)

- Kepala kartu: ikon, judul "Papan informasi", cap **`N baru`** bila ada pengumuman belum dibaca
  (dihitung dari seluruh papan, bukan hanya tiga baris yang tampil), dan jam operasional di kanan.
- Tiga baris teratas menurut `sortInfoItems` (tidak berubah: disematkan dulu, pengumuman belum
  dibaca di depan kelompok pengumumannya). Tiap baris adalah tautan ke `/info/<id>`: ubin ikon
  jenis, judul (ikon semat bila disematkan), meta `Jenis · tanggal`, cap `BARU` untuk pengumuman
  yang belum dibaca, chevron.
- Kaki kartu: tautan **Buka papan** dengan jumlah seluruh item → `/info`. Bila papan kosong,
  kalimat kosong seperti sekarang dan tanpa tautan.
- Tinggi kartu tetap seperti sekarang agar tata letak Beranda tidak bergeser.
- Memuat dan galat tetap ringkas di dalam kartu: kegagalan papan tidak pernah menjatuhkan Beranda.
- Laci `info-sheet.tsx` dihapus seluruhnya.

### 8.2 `/info` — daftar (layar kecil) / dua panel (≥1024px)

- `PageHeader` yang ada: judul **Papan informasi**, deskripsi satu baris, dan di sisi kanan pelat
  **Jam operasional 08.00–17.00** (dari Pengaturan, sama dengan kartu).
- `≥lg`: grid dua kolom — daftar `minmax(20rem, 26rem)` di kiri, bacaan `minmax(0, 1fr)` di kanan,
  jarak 16–24px, sejajar atas. Kolom kiri menempel (`sticky`) di bawah tepi atas dan bergulir
  sendiri bila daftar lebih tinggi dari layar; halaman yang bergulir untuk bacaan, bukan panel
  kanan — satu gulungan utama.
- Kolom kiri: kartu **Daftar** berisi:
  - penyaring jenis sebagai deretan tombol pil dengan jumlah: **Semua N**, **Pengumuman n**,
    **Jam kantor n**, **Panduan n**; tombol aktif ditandai `aria-pressed` dan warna, bukan warna
    saja;
  - kotak **Cari informasi** (mencocokkan judul, isi, dan judul/isi langkah, tanpa peka huruf
    besar-kecil; dihitung di klien atas daftar yang sudah diizinkan server);
  - baris daftar: **rel tanggal** di kiri (nomor hari dua digit di atas singkatan bulan),
    chip jenis, judul (ikon semat bila disematkan), cuplikan satu baris dari isi, cap `BARU` untuk
    pengumuman belum dibaca, chevron. Baris terpilih: latar `muted`, garis kiri 2px, `aria-current`.
  - keadaan kosong: "Belum ada informasi dari gudang." bila papan memang kosong; "Tidak ada
    informasi yang cocok." bila penyaring/pencarian tidak menemukan apa pun (dengan tautan
    menghapus saringan).
- Kolom kanan: kartu **bacaan** (lihat 8.4). Bila `/info` tanpa pilihan dan daftar tersaring kosong,
  kartu menampilkan ajakan tenang "Pilih informasi di sebelah kiri."
- `<lg`: hanya kepala, penyaring, pencarian, dan daftar selebar layar. Baris adalah tautan ke
  `/info/<id>`.

### 8.3 `/info/$itemId` — bacaan

- `≥lg`: tata letak dua panel yang sama dengan `/info`, dengan item itu terpilih di daftar dan
  tampil di kanan. Daftar tetap bisa dipakai untuk berpindah item.
- `<lg`: hanya bacaan. Di atas artikel ada tautan **← Papan informasi** yang menuju `/info` dengan
  search param daftar yang sama. Judul bilah atas halaman mengikuti judul informasi
  (`PageHeader` dengan `title` = judul item, `eyebrow` = jenis), sehingga pengguna tahu bacaan mana
  yang sedang terbuka.
- Item yang tidak ada di daftar server (kedaluwarsa, nonaktif, gudang lain, atau salah ketik):
  keadaan **Informasi tidak ditemukan** dengan tautan ke daftar. Di desktop, daftar tetap tampil di
  kiri dan pesannya berada di panel kanan.
- Judul artikel adalah `h2` di desktop; di `<lg` judul tidak diulang (sudah di `PageHeader`).

### 8.4 Isi bacaan (kartu artikel)

- Bagian atas ("pelat pengumuman"): deretan chip jenis + cap `BARU` (bila belum dibaca) + penanda
  disematkan, judul, meta `Terbit <tanggal>` atau `Berlaku sampai <tanggal>` dan nama gudang bila
  ada, lalu **garis ganda** tipis sebagai pembatas — bahasa visual papan pengumuman.
- Isi: paragraf `whitespace-pre-line`; bila ada langkah, daftar bernomor dengan nomor bulat,
  judul langkah, isi, gambar 4:3 `loading="lazy"` dengan ruang terpesan, dan tautan video yang
  membuka tab baru (`noopener noreferrer`). Perilaku langkah tidak berubah dari sekarang.
- Kaki artikel: tautan **Berikutnya: <judul>** ke item berikutnya di daftar yang sedang tampil
  (daftar tersaring), bila ada. Di layar kecil bermanfaat untuk membaca berurutan.
- Penandaan baca: artikel mengamati dirinya terhadap viewport (bukan kontainer laci). Aturan sama:
  hanya pengumuman belum dibaca, ditandai setelah bagian yang cukup dari artikel terlihat
  (`min(tinggi artikel, tinggi viewport, maks(360px, 50% tinggi artikel))`), sekali per item per
  pembukaan. Gagal → "BARU" kembali.

### 8.5 Keadaan halaman

- Memuat: blok pemuatan (daftar dan bacaan), mempertahankan kepala halaman.
- Galat: `ErrorBlock` dengan **Coba lagi** menggantikan isi halaman (berbeda dari kartu Beranda
  yang tetap ringkas), karena halaman ini memang seluruhnya papan.
- Papan kosong: keadaan kosong yang tenang, tanpa ilustrasi; satu kalimat.

## 9. Data dan state

- Satu query `['info']` → `fetchInfoBoard`, kunci dan `refetchInterval` sama dengan kartu, jadi
  berpindah Beranda → Papan tidak memicu permintaan ulang yang tidak perlu.
- Penyuntingan baca: mutasi `markInfoRead` yang sekarang ada di `info-card.tsx` diekstrak ke satu
  hook bersama (`useMarkInfoRead`) dengan pembaruan optimistis dan pemulihan saat gagal; dipakai
  artikel di kedua rute. Kartu Beranda ikut membacanya (tanpa laci, kartu tidak lagi menandai baca
  sendiri).
- Fungsi murni baru (di `src/features/info-board/shared.ts` atau dekat halaman): saring jenis,
  cocokkan teks, hitung jumlah per jenis, cari item berdasarkan id, item berikutnya. Semuanya
  diuji unit.
- `sortInfoItems` tetap tinggal di `info-card.tsx` (dipakai kartu dan halaman); tidak diubah
  perilakunya.

## 10. Tampilan

- **Akar**: papan pengumuman gudang — daftar register bertanggal, pengumuman yang ditempel, aturan
  garis koran. Bukan kartu SaaS bergradien.
- **Palet**: token yang ada saja (`background`, `card`, `foreground`, `muted`, `muted-foreground`,
  `border`). Dua aksen yang sudah dipakai fitur ini: `sky` **hanya** untuk belum dibaca, `amber`
  **hanya** untuk disematkan. Tidak ada warna dekoratif lain; tidak ada `hex` mentah.
- **Huruf**: keluarga huruf aplikasi (Inter/Manrope dari pengaturan huruf pengguna), tanpa huruf
  baru. Hierarki lewat ukuran dan bobot: judul halaman `text-2xl font-semibold tracking-tight`
  (dari `PageHeader`), judul artikel `text-xl font-semibold tracking-tight sm:text-2xl`, isi
  `text-sm leading-relaxed`, meta `text-xs text-muted-foreground`. Angka tanggal dan nomor langkah
  memakai `tabular-nums`.
- **Tanda tangan**: **rel tanggal** di kiri setiap baris daftar (hari di atas bulan) — satu-satunya
  elemen yang membuat halaman ini bisa dikenali sebagai papan informasi, bukan daftar biasa — dan
  **garis ganda** di bawah judul artikel. Selain dua itu semuanya tenang.
- **Interaksi**: baris daftar `hover:bg-muted/60`, fokus keyboard terlihat (`focus-visible:ring`),
  transisi 150ms. Tidak ada animasi dekoratif; `prefers-reduced-motion` dihormati (tidak ada gerak
  yang perlu).
- **Responsif**: diuji 375, 768, 1024, 1440. Tidak ada gulir horizontal. Baris daftar minimal
  setinggi ~56px agar nyaman disentuh; tombol penyaring dan kotak cari nyaman di layar sentuh.
- **Ikon**: Lucide saja (`Megaphone`, `Clock`, `Pin`, `BookOpen`, `Search`, `ArrowLeft`,
  `ArrowRight`, `Play`, `SquareArrowOutUpRight`, `ChevronRight`); tanpa emoji.

## 11. Aksesibilitas

- Satu `h1` per layar (`PageHeader`); daftar memakai `h2` sr-only "Daftar informasi"; judul artikel
  `h2` di desktop. Urutan heading tanpa lompatan.
- Setiap baris daftar adalah tautan dengan nama yang deskriptif (jenis, judul, "Baru" bila belum
  dibaca); baris terpilih `aria-current="page"`. Fokus tidak dipindahkan paksa setelah klik — di
  desktop rutenya tetap sama, fokus harus tinggal pada tautan yang diklik. Perubahan artikel
  diumumkan lewat wilayah `aria-live="polite"` berisi "Menampilkan <judul>".
- Penyaring: grup dengan `aria-label`, tombol `aria-pressed`; kotak cari berlabel (bukan
  placeholder saja) dan tombol bersihkan bila ada isi.
- Langkah: daftar terurut; nomor visual `aria-hidden` dengan kalimat "Langkah N" sr-only seperti
  sekarang; gambar `alt` dari judul langkah atau "Langkah N".
- Tautan video membuka tab baru dengan ikon tautan keluar dan teks yang menyebut video.
- Kontras teks memakai token yang ada; cap `BARU` tidak mengandalkan warna saja (ada teks).

## 12. Apa yang berubah di kode

- Baru: halaman customer papan (`src/features/info-board/customer/` — halaman, daftar, artikel,
  hook tandai-baca) dan dua berkas rute (`info/index.tsx`, `info/$itemId.tsx`).
- Diubah: `src/features/customer-dashboard/components/info-card.tsx` (baris jadi tautan, cap jumlah
  baru, tanpa laci), `src/components/layout/data/sidebar-data.ts` (menu customer **Papan informasi**
  → `/info`), kamus `id`/`en`, tes lama yang menyebut laci.
- Dihapus: `src/features/customer-dashboard/components/info-sheet.tsx`.
- Tidak disentuh: `server/`, halaman Admin `/info-board`, `InfoCard` di dalam tata letak kartu
  Beranda (`CUSTOMER_CARDS` tetap punya kunci `info`).

## 13. Pengujian

- Unit: penyaring jenis, pencocokan teks (judul/isi/langkah, tanpa peka huruf), jumlah per jenis,
  item berikutnya, parsing search param.
- Browser (komponen, API di-mock seperti tes Papan sekarang):
  - kartu Beranda: baris menaut ke `/info/<id>`, cap `N baru` muncul dan hilang, "Buka papan"
    ke `/info`, papan kosong tanpa tautan;
  - `/info` desktop: item pertama terpilih, URL diganti ke `/info/<id>`, klik baris mengganti
    artikel tanpa memuat ulang;
  - penyaring dan pencarian: menyempitkan daftar, menghitung jumlah, mempertahankan item terpilih
    bila tersembunyi, keadaan "tidak ada yang cocok", search param terbaca di awal;
  - `/info/<id>`: tautan langsung memilih item; id tak dikenal → "Informasi tidak ditemukan";
  - tandai baca: hanya pengumuman, hanya setelah artikel terlihat, gagal mengembalikan "BARU";
  - layar kecil (viewport 390px): `/info` hanya daftar, `/info/<id>` hanya bacaan dengan tautan
    kembali yang membawa search param.
- Pemeriksaan lama tetap: paritas kunci kamus `id`/`en`, `tsc`, eslint, seluruh suite server
  (tidak berubah) dan frontend.

## 14. Risiko dan hal yang diterima

- **Tata letak dua panel menambah satu tingkat kerumitan responsif.** Ditekan dengan satu komponen
  halaman yang bercabang pada satu titik (`lg`), dan tes pada dua lebar viewport.
- **Daftar tersaring bisa tidak memuat item yang sedang dibaca** — diterima dengan alasan di
  keputusan 7: bacaan tidak dicabut diam-diam.
- **Menandai baca kini terjadi di halaman, bukan di laci** — perilaku pengguna berubah sedikit:
  membuka Beranda saja tidak menandai apa pun (dulu pun begitu); yang berubah hanya wadah gulirnya.
- **Kartu Beranda bisa disembunyikan lewat Atur tampilan**; karena itu tautan sidebar wajib ada,
  supaya Papan Informasi tidak pernah hilang dari jangkauan customer.
