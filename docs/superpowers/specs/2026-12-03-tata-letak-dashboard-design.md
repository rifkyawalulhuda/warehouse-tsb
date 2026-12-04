# Tata Letak Dashboard yang Bisa Diatur — Rancangan

Tanggal: 2026-12-03
Status: menunggu persetujuan

## 1. Maksud dan alasan

Dua dashboard di aplikasi ini menyusun kartunya menurut kepentingan yang kami tebak: customer butuh pita tindakan lebih dulu, Admin butuh KPI lebih dulu. Tebakan itu tidak selalu benar untuk semua orang. Customer yang mengurus satu truk sebulan sekali tidak butuh grafik tren 14 hari setinggi layar; Admin yang memantau antrean sepanjang hari mungkin ingin jadwal di atas denah dock.

Fitur ini memberi tiap akun kendali atas susunan kartunya sendiri, disimpan di akun sehingga sama di semua perangkat.

## 2. Tujuan

- Mengubah urutan kartu di dashboard tanpa menyentuh kode, dan susunan itu tetap ada setelah keluar-masuk.
- Menyembunyikan kartu yang tidak dipakai, lalu memunculkannya lagi tanpa kehilangan urutan.
- Satu tombol mengembalikan susunan ke bawaan.
- Tata letak yang rusak, kosong, atau berasal dari versi lama tidak pernah membuat dashboard gagal tampil.

## 3. Bukan tujuan

- Tidak ada drag-and-drop di halaman. Penggeseran dilakukan di panel dengan tombol naik/turun.
- Tidak ada susunan bawaan yang ditetapkan Admin. Setiap akun mulai dari susunan bawaan yang sama dan boleh menyimpang sendiri.
- Tidak ada tata letak per gudang, per peran, atau yang dibagikan antar akun.
- Tidak ada pengubahan ukuran kartu, kolom, atau tema.
- Tidak ada tata letak terpisah untuk tab "Dock" dan "Laporan" di dashboard staf; hanya tab "Ringkasan".

## 4. Anti-goals (gagal walau fitur "jalan")

- Pita "Perlu tindakan Anda" dan kartu booking berikutnya ikut tergeser ke bawah grafik. Truk bisa ditolak karena no-show sementara pemiliknya melihat tren.
- Gagal memuat preferensi membuat dashboard kosong atau menampilkan halaman galat. Preferensi adalah hiasan; dashboard harus tetap berguna tanpa ia.
- Kartu yang disembunyikan hilang dari panel sehingga tidak bisa dimunculkan lagi.
- Kartu baru yang dirilis kemudian tidak pernah muncul karena tidak ada di susunan tersimpan.
- Menyimpan susunan terasa lambat karena menunggu jawaban server sebelum layar berubah.

## 5. Batasan

- Berlaku untuk `CUSTOMER` di `/home` dan `ADMIN` di `/dashboard`. `GATE_OFFICER` dan `CHECKER` tidak punya dashboard berkartu.
- Simpanan milik satu akun; tidak ada endpoint yang membaca susunan akun lain.
- Identitas selalu dari sesi (`req.user.id`), tidak pernah dari isi permintaan.
- Semua teks antarmuka lewat `useT()` dengan kunci di `id` dan `en`.
- Migrasi baru; jangan menyunting migrasi yang sudah diterapkan (batasan #37).
- Hentikan dev server sebelum `prisma generate` (batasan #29).

## 6. Pendekatan yang dipertimbangkan

**A. `localStorage` saja.** Tanpa server, paling murah. Ditolak pengguna: susunan harus ikut akun, bukan peramban.

**B. Kolom JSON di `users`.** Satu kolom `dashboard_layouts jsonb`. Cukup untuk dua dashboard, tetapi mencampur preferensi tampilan ke baris identitas akun, dan setiap pembacaan profil ikut membawa blob yang jarang dipakai.

**C. Tabel `user_dashboard_layouts`, satu baris per akun per dashboard (dipilih).** Kunci `(user_id, surface)`; `card_order` dan `hidden` sebagai `text[]`. Ringkas, bisa diperiksa dengan SQL biasa, dan satu dashboard rusak tidak menyeret yang lain.

**D. Satu baris per kartu.** `(user_id, surface, card_key, position, hidden)`. Paling "relasional", tetapi menulis ulang susunan berarti menghapus dan menambah belasan baris, dan validasi keunikan posisi jadi urusan kita. Ditolak: lebih banyak bagian bergerak tanpa manfaat.

## 7. Keputusan

Diambil pengguna:

1. Dua dashboard: **Beranda Customer dan Dashboard staf**.
2. Simpanan: **di akun, lintas perangkat**.
3. Admin **tidak** menentukan susunan siapa pun; tiap orang mengatur sendiri.
4. Di Beranda Customer, **pita tindakan dan booking berikutnya tetap di atas** dan tidak ikut diatur.
5. Satuan pengaturan: **per kartu**.
6. Kartu **boleh disembunyikan**.
7. Cara mengatur: **panel "Atur tampilan"**, bukan geser langsung.
8. Di dashboard staf **tidak ada kartu yang dikunci**, termasuk KPI.

Panggilan saya, boleh dikoreksi:

9. Hanya tab **Ringkasan** di dashboard staf yang bisa diatur; tab "Dock" dan "Laporan" tetap.
10. Panel berupa **Sheet** dari kanan (ponsel: dari bawah), dengan tombol naik/turun, bukan drag.
11. Susunan disimpan **optimistis**: layar berubah seketika, permintaan berjalan di latar; gagal = susunan lama dikembalikan dan muncul toast.
12. Kartu yang belum dikenal (dari versi lama atau lebih baru) **diabaikan**; kartu yang belum ada di susunan tersimpan **ditaruh paling bawah**.
13. Bila semua kartu disembunyikan, dashboard menampilkan satu baris "Semua kartu disembunyikan" dengan tombol membuka panel.

## 8. Model data

```prisma
enum DashboardSurface {
  CUSTOMER_HOME
  STAFF_DASHBOARD
}

model UserDashboardLayout {
  userId    String           @map("user_id") @db.Uuid
  surface   DashboardSurface
  cardOrder String[]         @map("card_order")
  hidden    String[]         @default([])
  createdAt DateTime         @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt DateTime         @default(now()) @updatedAt @map("updated_at") @db.Timestamptz(3)

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([userId, surface])
  @@map("user_dashboard_layouts")
}
```

- `card_order`: **semua** kartu yang dikenal klien saat menyimpan, termasuk yang disembunyikan. Urutan yang disembunyikan tetap tersimpan supaya muncul kembali di tempat semula.
- `hidden`: himpunan bagian dari `card_order`.
- Tanpa baris = pakai susunan bawaan. Tidak ada penyemaian baris saat akun dibuat; baris muncul saat akun pertama kali menyimpan.
- `String[]` Prisma memetakan ke `text[]` PostgreSQL, jadi tidak perlu kolom JSON.

Relasi balik: `User.dashboardLayouts UserDashboardLayout[]`.

## 9. Kunci kartu

Kunci adalah string pendek stabil, bukan nomor posisi dan bukan nama komponen. Mengganti nama komponen tidak boleh mengubah susunan tersimpan.

Beranda Customer (4 kartu yang bisa diatur):

| Kunci | Kartu | Bawaan |
|---|---|---|
| `info` | Papan Informasi | 1 |
| `onsite` | Truk Anda di gudang | 2 |
| `metrics` | KPI 30 hari | 3 |
| `trend` | Tren 14 hari | 4 |

Dashboard staf, tab Ringkasan (6 kartu):

| Kunci | Kartu | Bawaan |
|---|---|---|
| `kpi` | KPI hari ini | 1 |
| `docks` | Denah dock | 2 |
| `late` | Antrean terlambat | 3 |
| `schedule` | Jadwal hari ini | 4 |
| `activity` | Aktivitas terbaru | 5 |
| `charts` | Grafik kedatangan & waktu proses | 6 |

Catatan: `charts` memuat kedua grafik dalam satu kartu. Sebelumnya keduanya berdampingan; membiarkannya satu kartu menjaga pasangan itu tetap bersama dan mencegah dua blok grafik tinggi menumpuk.

## 10. Aturan penyusunan (klien)

Fungsi murni `normalizeLayout(saved, known)` mengubah susunan tersimpan menjadi susunan yang bisa dirender:

1. Buang kunci yang tidak ada di `known` (kartu yang sudah dihapus dari kode).
2. Buang duplikat, sisakan kemunculan pertama.
3. Tambahkan kartu `known` yang tidak ada di susunan, di akhir, menurut urutan bawaan.
4. `hidden` disaring ke kunci yang tersisa.

Hasilnya: `order` selalu memuat semua kartu yang dikenal, dan `hidden ⊆ order`. Dengan begitu, kartu baru selalu muncul (di bawah), dan susunan lama tidak pernah menyembunyikan sesuatu yang tidak pernah dilihat pemiliknya.

Operasi panel:

- `moveCard(order, key, -1 | 1)` — menukar dengan tetangga; di batas tidak melakukan apa-apa.
- `toggleHidden(hidden, key)` — menambah atau membuang.
- `resetLayout(known)` — susunan bawaan, semua tampil.

Saat menyimpan, klien mengirim `order` hasil normalisasi (lengkap), bukan potongan.

## 11. API

Semua di bawah `/api/account`, memakai `requireAuth` yang sudah terpasang di router itu:

- `GET /api/account/layouts` → `{ layouts: [{ surface, cardOrder, hidden, updatedAt }] }`.
  Hanya surface yang bisa dicapai peran pemanggil: `CUSTOMER` → `CUSTOMER_HOME`; `ADMIN` → `STAFF_DASHBOARD`. Peran lain → daftar kosong.
- `PUT /api/account/layouts/:surface` → body `{ cardOrder: string[], hidden: string[] }` → 200 `{ surface, cardOrder, hidden, updatedAt }`.
  Upsert pada `(userId, surface)`. Surface di luar jangkauan peran → 403. Surface tidak dikenal → 400.

Validasi (Zod):

- `cardOrder`: 1..40 entri; tiap entri 1..40 karakter, pola `^[a-z][a-z0-9-]*$`; tidak boleh duplikat.
- `hidden`: 0..40 entri, aturan karakter sama; setiap entri **wajib ada** di `cardOrder`; tidak boleh duplikat.
- Server **tidak** memegang daftar kunci kartu. Daftar itu milik klien; server hanya menjaga bentuk dan konsistensi. Kalau server ikut memegang daftar, setiap kartu baru menuntut dua tempat diubah dan versi lama akan menolak susunan versi baru.

Bentrok tulis (dua tab menyimpan bersamaan): yang terakhir menang. Tidak ada versi/ETag di versi ini.

## 12. Panel "Atur tampilan"

- Tombol ikon di `PageHeader` kedua dashboard, di samping tombol refresh. Ikon `LayoutGrid`, label `dashboardLayout.open`.
- Sheet berisi daftar kartu **sesuai urutan sekarang, termasuk yang disembunyikan**:
  - Ikon + nama kartu.
  - Tombol naik dan turun (`ChevronUp`/`ChevronDown`), nonaktif di ujung.
  - Sakelar tampil/sembunyi, dengan label yang menyebut nama kartu untuk pembaca layar.
  - Baris yang disembunyikan diredupkan, bukan dibuang.
- Setelah kartu digeser, fokus tetap pada tombol yang barusan ditekan **pada kartu itu**, sehingga menekan berulang kali tetap menggeser kartu yang sama.
- Kaki sheet: "Kembalikan ke susunan awal" (tombol outline) dan "Selesai".
- Tombol kembali ke susunan awal langsung bekerja tanpa konfirmasi: tidak ada isi yang hilang, hanya susunan.
- Untuk Beranda Customer, sheet diawali satu baris keterangan: "Pita tindakan dan jadwal berikutnya selalu di atas."

## 13. Pemakaian di halaman

Tiap dashboard mendeklarasikan kartunya sekali:

```ts
// src/features/customer-dashboard/cards.tsx
export const CUSTOMER_CARDS = [
  { key: 'info', labelKey: 'dashboardLayout.card.info', node: <InfoCard /> },
  ...
]
```

Halaman merender hasil hook:

```ts
const layout = useDashboardLayout('CUSTOMER_HOME', CUSTOMER_CARDS)
...
{layout.cards.map((card) => <Fragment key={card.key}>{card.node}</Fragment>)}
```

- `useDashboardLayout` mengembalikan `cards` (terurut, hanya yang tampil), `all` (untuk panel), `save`, `isSaving`.
- Selama preferensi dimuat, halaman merender **susunan bawaan** — tidak ada layar tunggu. Bila preferensi datang, susunan menyesuaikan. Karena muatannya satu permintaan kecil dan biasanya selesai sebelum data dashboard, kedipan jarang terlihat.
- Bila permintaan preferensi gagal, halaman tetap memakai susunan bawaan dan tidak menampilkan galat. Panel tetap bisa dibuka; menyimpan akan mencoba lagi.
- Kartu yang disembunyikan **tidak dirender sama sekali**, jadi query miliknya tidak berjalan. Ini disengaja: menyembunyikan grafik tren juga menghentikan permintaannya.

Di Beranda Customer, urutan tetap: `AttentionBand` → `NextBookingCard` (atau baris kosong) → kartu hasil susunan. Pita dan kartu booking berikutnya berada di luar sistem susunan.

## 14. Pengujian

Server (`server/test/account-layouts.test.ts`):

- Tanpa baris tersimpan, `GET` mengembalikan daftar kosong (bukan galat).
- `PUT` menyimpan lalu `GET` mengembalikan nilai yang sama.
- `PUT` kedua menimpa, tidak menambah baris.
- `hidden` yang tidak ada di `cardOrder` → 400.
- Duplikat di `cardOrder` → 400; kunci dengan karakter aneh → 400; lebih dari 40 → 400.
- `CUSTOMER` menyimpan `STAFF_DASHBOARD` → 403; `ADMIN` menyimpan `CUSTOMER_HOME` → 403; surface asing → 400.
- `GATE_OFFICER` mendapat daftar kosong dan ditolak saat menyimpan.
- Akun A tidak bisa membaca atau menimpa susunan akun B (identitas dari sesi; tidak ada parameter id).
- Tanpa sesi → 401.
- Menghapus akun menghapus barisnya (cascade).

Klien (`src/features/dashboard-layout/model.test.ts` + tes halaman):

- `normalizeLayout`: kunci asing dibuang, duplikat dibuang, kartu baru ditambahkan di akhir, `hidden` disaring.
- Susunan tersimpan yang kosong/rusak menghasilkan susunan bawaan, bukan galat.
- Panel: menggeser kartu mengubah urutan di halaman setelah ditutup; tombol di ujung nonaktif.
- Menyembunyikan kartu membuangnya dari halaman tetapi tetap ada di panel dan bisa dimunculkan lagi.
- Kembalikan ke susunan awal memulihkan bawaan.
- Semua kartu disembunyikan → baris "Semua kartu disembunyikan" + tombol panel.
- Simpan gagal → susunan lama kembali dan toast muncul.
- Pita tindakan dan booking berikutnya tetap di atas apa pun susunannya.
- Kamus `id`/`en` lengkap (tes paritas yang sudah ada).

## 15. Urutan kerja

1. Skema + migrasi + `prisma generate`.
2. Endpoint `GET`/`PUT` `/api/account/layouts` + tes server.
3. Tipe + endpoint klien.
4. `normalizeLayout` + hook + tes model.
5. Panel "Atur tampilan".
6. Sambungkan dashboard staf (6 kartu).
7. Sambungkan Beranda Customer (4 kartu, pita tetap di atas).
8. Kamus `id`/`en`.
9. Tes halaman + pemeriksaan manual.

## 16. Yang diserahkan ke pelaksana

- Nama berkas persis dan susunan komponen panel.
- Apakah kartu yang disembunyikan tetap memuat query-nya bila datanya sudah di-cache halaman lain. Panggilan saya: tidak — kartu tidak dirender, jadi tidak ada query baru; cache yang sudah ada tidak perlu dibuang.
- Jarak dan ukuran ikon di panel; ikuti `PageHeader` dan Sheet yang sudah ada.
- Apakah "Kembalikan ke susunan awal" perlu konfirmasi. Panggilan saya: tidak.
