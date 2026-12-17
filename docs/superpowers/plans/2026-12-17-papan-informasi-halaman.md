# Papan Informasi sebagai halaman — Rencana Kerja

Rancangan: `docs/superpowers/specs/2026-12-17-papan-informasi-halaman-design.md`

Tujuan: kartu Papan Informasi di Beranda berhenti membuka laci. Customer membaca
informasi di halaman `/info` yang punya daftar dan panel baca sendiri, dan
halaman itu ada di menu sidebar customer.

**Tidak diubah:** skema database, modul server `server/src/modules/info/`,
payload, aturan visibilitas, dan endpoint. Semua pekerjaan di klien.

## Aturan yang mengikat semua tugas

- Bahasa pengguna: teks antarmuka lewat kamus `src/lib/i18n/messages/{id,en}/`.
- Komponen UI memakai `src/components/ui/*` yang sudah ada. Tidak ada pustaka baru.
- Kartu dan halaman tidak boleh memakai emoji sebagai ikon; ikon dari `lucide-react`.
- Target sentuh minimal `min-h-11` (44 px) untuk baris dan tombol.
- Tiap tugas: tulis tes yang gagal dulu (RED), jalankan, baru implementasi,
  lalu jalankan lagi sampai hijau. Jangan menulis tes setelah implementasi.
- Tes API: `npx vitest run --config server/vitest.config.mts <berkas>`
- Tes frontend: perlu konfigurasi sementara dengan port bebas. Periksa
  `netsh interface ipv4 show excludedportrange protocol=tcp`, pilih port di atas
  rentang tertinggi, buat `vitest.local.config.ts` yang me-merge `vite.config.ts`
  dengan `test.browser.api = { host: '127.0.0.1', port: <bebas> }`, jalankan
  `npx vitest run --config vitest.local.config.ts --browser.headless`, lalu hapus
  berkasnya. Flag `--browser.api.port` tidak berpengaruh.
- Setelah menambah rute: `npx tsr generate` (atau biarkan plugin Vite
  meregenerasi `src/routeTree.gen.ts`), lalu pastikan berkas itu ikut ter-commit.

---

## Tugas 1 — Rute `/info` dan `/info/$id`

**Berkas**

- Baru: `src/routes/_authenticated/info.tsx`
- Baru: `src/routes/_authenticated/info/$id.tsx`
- Baru: `src/routes/_authenticated/info/route.tsx` (opsional; hanya bila
  TanStack menuntut layout untuk anak rute)
- Ubah (dibuat otomatis): `src/routeTree.gen.ts`

**Langkah**

1. RED — tambah `src/features/info-page/index.test.tsx` berisi satu tes:
   merender `<InfoRoutePage />` dengan `fetchInfoBoard` yang mengembalikan dua
   item, lalu berharap ada `heading` bernama "Papan informasi". Tes harus gagal
   karena komponen belum ada.
2. Buat `src/features/info-page/index.tsx` dengan ekspor sementara:
   ```tsx
   export function InfoRoutePage(props: {
     activeId?: string
     search: { q?: string; kind?: InfoKind }
     onNavigate: (id?: string, next?: { q?: string; kind?: InfoKind }) => void
     onBack: () => void
   }) {
     return <h1>Papan informasi</h1>
   }
   ```
   Rute memegang `Route.useSearch()`, `Route.useParams()`, `useNavigate`,
   jadi fitur tetap bisa diuji tanpa router — pola yang sama dengan
   `src/routes/_authenticated/master.tsx`.
3. `src/routes/_authenticated/info.tsx`:
   ```tsx
   const parseInfoSearch = (search: Record<string, unknown>) => {
     const q = typeof search.q === 'string' && search.q.trim() ? search.q : undefined
     const kind = isInfoKind(search.kind) ? search.kind : undefined
     return { q, kind }
   }
   ```
   Nilai asing jatuh ke `undefined`, jadi URL salah ketik tidak pernah
   menghasilkan halaman galat. Bingkai: `RequireAuth roles={['CUSTOMER']}`.
4. `src/routes/_authenticated/info/$id.tsx` memakai `Route.useParams().id` dan
   meneruskan `activeId`. `RequireAuth roles={['CUSTOMER']}`.
5. Jalankan tes Tugas 1 (hijau), `npx tsc -p tsconfig.app.json --noEmit`.

**Selesai bila:** `/info` dan `/info/<uuid>` merender judul halaman tanpa galat,
`parseInfoSearch` mengabaikan `?q=` kosong dan `?kind=` asing.

---

## Tugas 2 — Logika daftar (fungsi murni)

**Berkas**

- Baru: `src/features/info-page/lib.ts`
- Baru: `src/features/info-page/lib.test.ts`

**Langkah**

1. RED — tes untuk `filterItems` dan `groupByDay`:
   - `q` mencocokkan judul atau isi, tanpa peduli huruf besar/kecil dan spasi
     berlebih di tepi.
   - `q` **tidak** mencocokkan isi langkah panduan (isi panduan panjang; mencari
     di langkah membuat hasil sulit dijelaskan).
   - `kind` menyaring persis satu jenis; `undefined` = semua.
   - `groupByDay` mengembalikan hari terurut menurun berdasarkan `publishedAt`,
     dengan label yang dihitung dari tanggal lokal (`today`, `yesterday`,
     selain itu tanggal panjang).
   - Item tanpa `publishedAt` (tidak terjadi dari server, tapi bentuknya
     `string | null`) masuk grup "Tanpa tanggal" di paling bawah.
2. Implementasi: `filterItems(items, { q, kind })` dan
   `groupByDay(items, now, locale)`. Keduanya mengembalikan larik baru; tidak
   memutasi masukan.
3. Jalankan `npx vitest run --config <konfigurasi sementara> src/features/info-page/lib.test.ts`.

**Selesai bila:** tes logika hijau dan `lib.ts` tidak mengimpor React.

---

## Tugas 3 — Kolom daftar

**Berkas**

- Baru: `src/features/info-page/components/list.tsx`
- Baru: `src/features/info-page/components/list.test.tsx`
- Ubah: `src/features/info-page/index.tsx`

**Langkah**

1. RED — tes komponen:
   - Dua item hari berbeda tampil dalam dua grup hari dengan judul hari.
   - Mengetik di kotak cari memanggil `onSearchChange` dengan nilai mentah.
   - Memilih jenis di penyaring memanggil `onKindChange('GUIDE')`; memilih
     "Semua" memanggil `onKindChange(undefined)`.
   - Item dengan `read === false` menampilkan penanda baru
     (`data-testid='info-unread'`); yang sudah dibaca tidak.
   - Item `isPinned` menampilkan ikon semat dan tetap di urutan pertama dalam
     grupnya.
   - Daftar kosong karena penyaring (bukan karena papan kosong) menampilkan
     "Tidak ada informasi yang cocok" dan tombol "Hapus penyaring".
   - Papan kosong menampilkan "Belum ada informasi dari gudang".
2. Implementasi:
   - Kepala: `heading` "Papan informasi", `Text` jumlah belum dibaca bila ada.
   - Kotak cari `Input` dengan `aria-label` "Cari informasi" dan tombol hapus
     isi bila tidak kosong.
   - `Choice`-gaya segmen jenis memakai `Button` (`variant` `secondary` saat
     tidak aktif, `default` saat aktif) — label: Semua, Pengumuman, Jam kantor,
     Panduan.
   - Baris item: `button` blok `min-h-11`, `aria-current` saat aktif, judul
     `truncate`, `Badge` jenis, penanda baru, tanggal di kanan pada layar lebar.
   - Item aktif diberi latar `bg-accent` dan garis kiri `border-s-2` — tidak
     hanya warna teks.
3. `index.tsx` merakit: `useQuery(['info'], fetchInfoBoard)` dari
   `src/lib/api/endpoints.ts` (`staleTime` 4 menit, `refetchInterval` 4 menit
   seperti kartu lama), lalu `filterItems` + `groupByDay`.

**Selesai bila:** tes komponen hijau dan semua elemen interaktif bisa dicapai
dengan Tab dan punya nama aksesibel.

---

## Tugas 4 — Panel baca

**Berkas**

- Baru: `src/features/info-page/components/reader.tsx`
- Baru: `src/features/info-page/components/reader.test.tsx`

**Langkah**

1. RED — tes komponen:
   - Merender satu item `GUIDE` menampilkan judul, jenis, gudang (atau
     "Semua gudang" bila `null`), tanggal terbit, dan semua langkah bernomor
     berurutan.
   - Langkah tanpa gambar tidak merender `<img>`; langkah bergambar merender
     `<img>` dengan `alt` = judul langkah.
   - `videoUrl` dirender sebagai tautan keluar dengan `target='_blank'` dan
     `rel='noreferrer noopener'`, berlabel "Buka video".
   - Isi dirender sebagai teks biasa dengan `whitespace-pre-line` (pola yang
     sudah dipakai `info-sheet.tsx`), sehingga baris baru dan paragraf dari
     Admin tetap terlihat. **Tidak** ada parser markdown baru: isi disimpan
     sebagai teks, dan menambah `dangerouslySetInnerHTML` untuk fitur ini akan
     membuka celah XSS tanpa manfaat yang diminta.
   - Item kosong (tidak ada `activeId`) merender pesan "Pilih informasi di
     kiri" hanya di layar lebar — di layar sempit panel ini tidak dirender.
2. Tandai baca: panel memanggil `onVisible()` sekali per item ketika item itu
   sudah dirender dan terlihat (pakai `IntersectionObserver` yang sama seperti
   `info-sheet.tsx` lama, **dengan ambang dan akar gulir yang sama**). Jangan
   menandai terbaca hanya karena panel dirender.
3. Penandaan optimistis seperti sekarang: cache diubah seketika, POST
   `markInfoRead`, gagal → `invalidateQueries(['info'])` sehingga penanda baru
   kembali.

**Selesai bila:** tes panel hijau, termasuk kasus gagal menandai baca.

---

## Tugas 5 — Dua panel di layar lebar, dua layar di ponsel

**Berkas**

- Ubah: `src/features/info-page/index.tsx`
- Ubah: `src/features/info-page/index.test.tsx`
- Baru: `src/features/info-page/components/back-link.tsx`

**Langkah**

1. RED — tes perakitan:
   - Tanpa `activeId` di layar lebar, item pertama yang **lolos penyaring**
     otomatis dipilih dan `onNavigate` dipanggil sekali dengan id itu.
     (Bila daftar kosong: tidak memanggil apa pun.)
   - `activeId` yang tidak ada di daftar tidak memanggil `onNavigate` berulang
     (tidak ada loop).
   - Dengan `activeId`, hanya panel baca yang tampil di bawah ambang `lg`
     (kelas `hidden lg:block` di panel daftar) dan tautan kembali ada.
   - `onBack` dipanggil saat tautan "Papan informasi" diklik.
2. Implementasi:
   - Tiga wilayah: kepala halaman, `lg:grid lg:grid-cols-[22rem_1fr] lg:gap-8`.
   - Panel daftar: `scroll` sendiri (`lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] overflow-y-auto`).
   - Rute meneruskan `onNavigate` yang memanggil `navigate({ to: '/info/$id',
     params: { id }, search: { q, kind } })`, dan `onBack` ke `/info` dengan
     `search` yang sama.
3. Memilih item di layar sempit memakai `replace: false` (menumpuk riwayat)
   supaya tombol kembali mengembalikan daftar; di layar lebar `replace: true`
   supaya riwayat tidak dipenuhi tiap klik.

**Selesai bila:** tes perakitan hijau, tidak ada loop navigasi, dan memuat
`/info/<id>` langsung (tautan dibagikan) menampilkan bacaan itu.

---

## Tugas 6 — Menu sidebar dan kamus

**Berkas**

- Ubah: `src/components/layout/data/sidebar-data.ts`
- Ubah: `src/lib/i18n/messages/id/nav.ts`, `.../en/nav.ts` (dan berkas kamus
  papan informasi)
- Ubah: `src/components/layout/mobile-nav.test.tsx` bila ada jumlah menu yang
  diperiksa

**Langkah**

1. RED — tes `navGroupsForRole('CUSTOMER')`:
   - berisi entri `url: '/info'` dengan judul "Papan informasi" (`id`) dan
     "Information board" (`en`).
   - urutannya setelah Beranda dan sebelum Booking Saya.
2. Implementasi: tambah `{ titleKey: 'nav.infoBoardCustomer', url: '/info',
   icon: Megaphone }` ke `customerNav`.
3. Kunci kamus baru di `id` dan `en` untuk seluruh teks halaman:
   `infoPage.title`, `infoPage.search`, `infoPage.filter.all`,
   `infoPage.filter.announcement`, `infoPage.filter.hours`,
   `infoPage.filter.guide`, `infoPage.empty`, `infoPage.emptyFiltered`,
   `infoPage.clearFilter`, `infoPage.pick`, `infoPage.back`,
   `infoPage.new`, `infoPage.pinned`, `infoPage.video`,
   `infoPage.allWarehouses`, `infoPage.noDate`, `infoPage.today`,
   `infoPage.yesterday`, `infoPage.unreadCount`.
   Tidak ada kalimat Inggris yang tersisa di komponen.

**Selesai bila:** menu customer menampilkan entri baru, dan `npx tsc` tidak
mengeluh soal kunci kamus yang hilang (tipe `MessageKey` menangkapnya).

---

## Tugas 7 — Kartu Beranda berhenti membuka laci

**Berkas**

- Ubah: `src/features/customer-dashboard/components/info-card.tsx`
- Hapus: `src/features/customer-dashboard/components/info-sheet.tsx`
- Ubah: `src/features/customer-dashboard/info-card.test.tsx`
- Ubah: `src/features/customer-dashboard/index.tsx` (hapus state `openId`)

**Langkah**

1. RED — tes kartu:
   - Menampilkan paling banyak tiga baris; bila ada lebih dari tiga, tautan
     "Lihat semua informasi" menuju `/info`.
   - Klik satu baris **tidak** membuka panel apa pun di halaman; ia
     menavigasi ke `/info/<id>` (diuji lewat `onOpen(id)` yang diteruskan,
     bukan laci).
   - Kepala kartu menampilkan cap jumlah belum dibaca hanya bila > 0.
   - Kartu kosong tetap dirender dengan "Belum ada informasi dari gudang".
2. Implementasi: kartu meneruskan `onOpen(id)` dan `onSeeAll()`; panggilan
   `useNavigate` pindah ke Beranda. Hapus seluruh impor sheet.
3. Hapus `info-sheet.tsx` dan tesnya. Periksa dengan `grep -r info-sheet src`
   bahwa tidak ada sisa impor.
4. Jalankan seluruh tes frontend.

**Selesai bila:** 68+ berkas tes hijau, tidak ada rujukan `info-sheet`, dan
`data-testid='info-new'` tetap dipakai untuk penanda baru (tes lama memakainya).

---

## Verifikasi akhir

1. `npx tsc -p tsconfig.app.json --noEmit` dan `npx tsc -p server --noEmit` —
   server tidak berubah, jadi harus tetap bersih.
2. `npx eslint src/features/info-page src/features/customer-dashboard src/components/layout`
3. Seluruh tes API dan frontend.
4. Periksa manual di peramban:
   - Beranda: kartu tampil, "Lihat semua" membuka `/info`; klik baris membuka
     `/info/<id>`; tombol kembali mengembalikan Beranda.
   - `/info` di lebar 1440: dua panel, item pertama otomatis terpilih, URL
     berubah menjadi `/info/<id>`.
   - `/info` di lebar 390: daftar penuh lebar; memilih item membuka bacaan
     dengan "← Papan informasi"; kembali memulihkan daftar dan penyaring.
   - Item `read: false` kehilangan penanda baru setelah benar-benar tergulir
     ke layar, bukan saat panel dibuka.
   - Penyaring + pencarian bertahan saat halaman dimuat ulang (ada di URL).

## Yang sengaja tidak dikerjakan

- Menambah endpoint untuk hanya mengambil satu item. Papan kecil; mengambil
  seluruh daftar sekali lalu memilih di klien lebih sederhana dan masih
  memakai kontrak yang sudah diuji.
- Animasi transisi antar panel. Bukan kebutuhan; menambah risiko CLS.
- Menyembunyikan kartu Beranda otomatis saat papan kosong. Kartu kosong tetap
  tampil sebagai penanda bahwa fiturnya ada.
