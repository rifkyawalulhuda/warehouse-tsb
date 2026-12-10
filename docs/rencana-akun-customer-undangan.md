# Rencana: Akun Customer lewat Undangan Email

Pembuatan akun Customer berhenti memakai kata sandi yang diketik Admin. Admin
mendaftarkan **nama, email, dan nomor HP**, lalu Resend mengirim tautan agar
customer membuat kata sandinya sendiri. Fitur yang sama menopang **Lupa Kata
Sandi** untuk customer.

Dokumen ini mencatat keputusan yang dikunci lewat sesi grilling, alasan di balik
batasannya, dan cara memverifikasinya.

Rencana implementasi langkah-per-langkah ada di
[`docs/superpowers/plans/2026-12-09-customer-account-invitations.md`](superpowers/plans/2026-12-09-customer-account-invitations.md).

---

## 1. Masalah yang diselesaikan

Hari ini akun customer dibuat di dalam detail Master Data Customer, dan Admin
**mengetik kata sandi awal**. Kata sandi itu lalu dikirim lewat chat atau
diucapkan di telepon. Tiga akibatnya:

- Kata sandi awal diketahui Admin dan sering dipakai ulang oleh customer.
- Tidak ada cara customer mengganti kata sandi yang lupa; Admin harus membuat
  kata sandi baru dan mengirimkannya lagi.
- Tidak ada layanan email di server, sehingga undangan, verifikasi, dan reset
  tidak mungkin dilakukan.

Yang dibangun: undangan sekali pakai lewat email, pembuatan kata sandi yang
kuat, dan reset mandiri — tanpa pendaftaran publik dan tanpa akun customer
yang lepas dari perusahaannya.

---

## 2. Keputusan yang dikunci

| Topik | Keputusan | Alasan |
| :--- | :--- | :--- |
| Titik pendaftaran | Di dalam detail **Master Data Customer** | Perusahaan sudah pasti; akun customer tidak boleh berdiri tanpa `customerId` |
| Kata sandi awal | **Dihapus**; akun baru selalu menunggu customer membuat sandi | Admin tidak perlu tahu kata sandi customer |
| Undangan | Berlaku **7 hari**, sekali pakai | Customer sering membuka email beberapa hari kemudian |
| Reset | Berlaku **1 jam**, sekali pakai | Email bisa diteruskan atau bocor |
| Lupa Kata Sandi | **Customer saja** | Staf direset Admin lewat Master Data Pengguna; halaman tetap menjelaskan hal ini |
| Akun belum aktif | **Boleh** memakai Lupa Kata Sandi | Undangan kedaluwarsa bukan jalan buntu; tautan memakai teks undangan |
| Admin mengirim reset | **Boleh**, untuk akun aktif | Membantu tanpa Admin mengetahui kata sandi customer |
| Email gagal terkirim | Akun **tetap dibuat**; tampilkan tombol Kirim ulang | Isian Admin tidak hilang saat Resend bermasalah |
| Kebijakan kata sandi | Min. 8, maks. 72, wajib huruf besar, huruf kecil, angka, dan simbol | Berlaku untuk **semua** pembuatan/perubahan kata sandi di aplikasi |
| Pengirim email | **Resend** (REST), mode log bila kunci belum ada | Gratis; domain dan kunci bisa menyusul saat deploy |

Kata sandi lama **tidak** dipaksa berubah. Aturan baru hanya diperiksa saat
kata sandi dibuat atau diganti, jadi akun yang sudah aktif tetap bisa masuk
dengan kata sandinya sekarang.

---

## 3. Alur

### 3.1 Admin mengundang akun customer

1. Master Data → tab Customer → buka detail perusahaan → bagian **Akun login**.
2. Admin mengisi **Nama, Email, No. Telp**, lalu menekan **Kirim undangan**.
3. Server membuat `users` dengan `role = CUSTOMER`, `customerId` dari detail
   yang dibuka, dan `password_hash = NULL`. Akun belum bisa dipakai masuk.
4. Server membuat token `INVITE` dan mengirim email berisi tombol
   **Buat Kata Sandi**.
5. Daftar akun menampilkan status **Menunggu aktivasi** dan tombol
   **Kirim ulang undangan**.

Bila pengiriman email gagal, akun tetap ada dan respons tetap `201`. Layar
menampilkan peringatan yang menyebut tombol Kirim ulang — bukan galat yang
membuat Admin mengira akun belum dibuat.

### 3.2 Customer membuat kata sandi

1. Customer membuka tautan di email: `/set-password?token=...`.
2. Halaman memeriksa token lewat `GET` **tanpa memakainya**. Ini penting karena
   pemindai tautan di kotak masuk email ikut membuka URL; token baru dipakai
   saat form dikirim.
3. Customer mengisi kata sandi dua kali. Daftar syarat tampil langsung dan
   berubah menjadi tanda centang saat terpenuhi.
4. `POST` menyimpan hash, menandai token terpakai, menghapus token lain milik
   akun itu, dan mencabut semua sesi lama.
5. Customer diarahkan ke `/sign-in?email=...&reset=1`. Halaman masuk mengisi
   email dan menampilkan "Kata sandi berhasil dibuat. Silakan masuk."

Tautan yang rusak, kedaluwarsa, sudah dipakai, atau milik akun nonaktif
menampilkan satu pesan yang sama: tautan tidak berlaku, dengan tautan ke
Lupa Kata Sandi.

### 3.3 Masuk

Login memakai email dan kata sandi seperti sekarang. Akun dengan
`password_hash = NULL` selalu gagal dengan pesan yang sama seperti email tidak
dikenal atau kata sandi salah. Status "menunggu aktivasi" tidak dibocorkan ke
halaman masuk.

### 3.4 Lupa Kata Sandi

1. Tautan **Lupa kata sandi?** di halaman masuk membuka `/forgot-password`.
2. Customer mengisi email. Respons selalu sama: "Jika email itu terdaftar
   sebagai akun Customer, tautan sudah dikirim."
3. Hanya akun `CUSTOMER` yang aktif yang menerima email. Email tidak dikenal,
   akun staf, dan akun nonaktif tidak menerima apa pun.
4. Akun yang belum pernah punya kata sandi menerima **teks undangan** dan masa
   berlaku 7 hari; akun aktif menerima **teks reset** dan masa berlaku 1 jam.
5. Kata sandi baru langsung bisa dipakai masuk; semua sesi lama dicabut.

Halaman ini menyebut **khusus akun Customer**; staf yang lupa kata sandi
diarahkan menghubungi Admin.

### 3.5 Admin membantu akun yang sudah aktif

Di detail Customer, akun aktif punya tombol **Kirim tautan reset**. Admin tidak
pernah melihat atau menetapkan kata sandi. Pengiriman ulang dibatasi 60 detik
per akun agar klik ganda tidak mengirim beberapa email.

---

## 4. Model data

```prisma
model User {
  /// NULL = akun customer yang belum pernah membuat kata sandi. Login menolak.
  passwordHash String? @map("password_hash") @db.VarChar(120)
  passwordTokens PasswordToken[]
}

enum PasswordTokenPurpose {
  INVITE
  RESET
}

/// Token tautan kata sandi. Yang disimpan hanya hash SHA-256-nya, sehingga isi
/// tabel tidak bisa dipakai membuka tautan bila database bocor.
model PasswordToken {
  id        String              @id @default(uuid()) @db.Uuid
  userId    String              @map("user_id") @db.Uuid
  user      User                @relation(fields: [userId], references: [id], onDelete: Cascade)
  purpose   PasswordTokenPurpose
  tokenHash String              @unique @map("token_hash") @db.VarChar(64)
  expiresAt DateTime            @map("expires_at") @db.Timestamptz(3)
  usedAt    DateTime?           @map("used_at") @db.Timestamptz(3)
  createdAt DateTime            @default(now()) @map("created_at") @db.Timestamptz(3)

  @@index([userId, purpose])
  @@index([expiresAt])
  @@map("password_tokens")
}
```

Migrasi baru: `add_password_tokens` (kolom `password_hash` menjadi nullable,
tabel `password_tokens`, enum). Tidak ada backfill: akun lama sudah punya hash
dan tetap berlaku.

Status akun **tidak** disimpan sebagai kolom baru. "Menunggu aktivasi" adalah
turunan `passwordHash === null`. Dengan begitu tidak ada dua sumber kebenaran
untuk status yang sama, dan akun yang dinonaktifkan tetap memakai `isActive`
yang sudah ada.

`password_tokens` ditambahkan ke daftar `TRUNCATE` di
`server/test/helpers.ts`, sebelum `users`.

---

## 5. Server

### 5.1 Endpoint

| Metode | Jalur | Keterangan |
| :--- | :--- | :--- |
| `POST` | `/api/auth/password/forgot` | Publik; respons selalu generik |
| `GET` | `/api/auth/password/token?token=` | Publik; memeriksa token tanpa memakainya |
| `POST` | `/api/auth/password/set` | Publik; menyimpan kata sandi, memakai token |
| `POST` | `/api/customers/:id/users` | Admin; membuat akun pending + mengirim undangan |
| `POST` | `/api/customers/:id/users/:userId/invitation` | Admin; kirim ulang undangan (akun pending) |
| `POST` | `/api/customers/:id/users/:userId/password-reset` | Admin; kirim tautan reset (akun aktif) |
| `PATCH` | `/api/customers/:id/users/:userId` | Admin; nama/email/HP/aktif — **tanpa** kolom password |
| `POST` | `/api/auth/login` | Diubah: hash `NULL` selalu gagal |

Akun pada `GET /api/customers/:id` dan hasil pembuatan membawa
`hasPassword: boolean` (turunan hash, bukan hash-nya). `passwordHash` tidak
pernah ikut di payload.

### 5.2 Aturan token

- Token mentah: 32 byte acak `base64url`. Yang disimpan `sha256(token)`.
- Satu permintaan baru menghapus semua token belum terpakai milik akun itu,
  jadi hanya tautan terakhir yang berlaku.
- `INVITE` 7 hari; `RESET` 1 jam. Kedaluwarsa dihitung dari `createdAt`.
- Token dipakai di dalam transaksi: `usedAt` diisi, hash pengguna diperbarui,
  dan semua sesi dicabut. Pemakaian kedua ditolak.
- Mengirim email dilakukan **sebelum** token disimpan/diputar. Bila Resend
  gagal, tautan lama tetap berlaku dan Admin bisa mencoba lagi; tidak ada
  jendela di mana tautan lama sudah mati tetapi tautan baru tidak pernah sampai.
- Menonaktifkan akun, mengubah emailnya, atau mengganti kata sandi sendiri
  menghapus semua token belum terpakai. Tautan ke email lama tidak boleh tetap
  hidup, dan tautan reset tidak boleh mengalahkan kata sandi yang baru diganti.
- `GET` hanya membaca; tidak pernah mengubah `usedAt`.

### 5.3 Kode galat

| Kode | Status | Kapan |
| :--- | :--- | :--- |
| `INVALID_CREDENTIALS` | 401 | Login akun pending, email tidak ada, atau sandi salah |
| `PASSWORD_TOKEN_INVALID` | 400 | Token rusak, kedaluwarsa, sudah dipakai, atau akun nonaktif |
| `EMAIL_SEND_FAILED` | 502 | Kirim ulang undangan/reset gagal; tautan lama tetap berlaku |
| `INVITE_COOLDOWN` | 429 | Kirim ulang dalam 60 detik terakhir |
| `ACCOUNT_ALREADY_ACTIVE` | 409 | Kirim undangan ke akun yang sudah punya kata sandi |
| `ACCOUNT_NOT_ACTIVE` | 409 | Kirim reset ke akun yang belum punya kata sandi |
| `ACCOUNT_INACTIVE` | 409 | Kirim undangan/reset ke akun nonaktif |
| `PASSWORD_VIA_INVITATION` | 400 | PATCH akun customer masih mengirim kolom `password` |
| `EMAIL_TAKEN` | 409 | Email sudah dipakai akun lain |

Galat validasi kata sandi memakai jalur `parse()` yang sudah ada (400 dengan
detail per aturan). Pesannya menyebut syarat yang belum terpenuhi, bukan
"minimal 7 karakter".

### 5.4 Kebijakan kata sandi

Modul baru `server/src/lib/password.ts`:

- minimal 8 karakter, maksimal 72 **byte** UTF-8 (batas bcrypt), bukan 72 karakter;
- wajib ada huruf kecil, huruf besar, angka, dan simbol (bukan huruf/angka);
- tidak memangkas spasi; spasi dihitung simbol.

Dipakai di **semua** tempat kata sandi dibuat atau diganti:

- `POST /api/auth/password/set` (customer),
- `PATCH /api/account/password` (semua peran),
- `POST /api/users` dan `PATCH /api/users/:id` (staf oleh Admin),
- `seed.ts` memeriksa `SEED_PASSWORD` bila diisi dan menghasilkan kata sandi
  yang memenuhi aturan bila kosong.

`verifyPassword` di `server/src/lib/auth.ts` menerima `string | null` dan
mengembalikan `false` untuk `null`. Login tidak perlu menebak.

Klien memakai aturan yang sama di `src/lib/password.ts` untuk daftar syarat,
tetapi server tetap penentu akhir.

### 5.5 Audit dan pembersihan

Aksi audit baru:

- `CUSTOMER_ACCOUNT_INVITED` — akun dibuat dan status kirim email,
- `CUSTOMER_ACCOUNT_INVITE_RESENT`,
- `CUSTOMER_ACCOUNT_RESET_SENT`,
- `ACCOUNT_PASSWORD_CREATED` — token berhasil dipakai (tanpa token mentah).

Permintaan Lupa Kata Sandi **tidak** dicatat per percobaan; mencatatnya akan
membanjiri log dan membocorkan alamat email yang dicoba.

Job baru `server/src/jobs/password-tokens.ts` menghapus token kedaluwarsa setiap
6 jam (timer `unref`, pola sama seperti job pemindaian). Token terpakai sudah
dihapus saat dipakai, jadi job ini hanya menyapu sisa kedaluwarsa.

### 5.6 Pembatas laju

| Aksi | Kunci | Batas |
| :--- | :--- | :--- |
| Lupa kata sandi | email yang dicoba | 5 / 15 menit |
| Set kata sandi | IP | 20 / 15 menit |
| Kirim ulang undangan/reset | akun | 1 / 60 detik |
| Login | email (sudah ada) | 10 / 15 menit, hanya yang gagal |

`apiLimiter` dan `floodLimiter` tetap berlaku seperti sekarang.

---

## 6. Email (Resend)

### 6.1 Pengiriman

Modul baru `server/src/lib/mailer.ts` memakai REST Resend lewat `fetch`
(tanpa menambah dependensi SDK):

```
POST https://api.resend.com/emails
Authorization: Bearer $RESEND_API_KEY
{ "from": "$MAIL_FROM", "to": [...], "subject": "...", "html": "...", "text": "..." }
```

- Kunci ada → kirim sungguhan; galat HTTP diterjemahkan menjadi
  `EmailSendError` tanpa menulis token ke log produksi.
- Kunci kosong dan bukan produksi → **mode log**: subjek, penerima, dan isi teks
  (termasuk tautan) dicetak ke konsol. Ini yang dipakai di mesin dev dan tes.
- Kunci kosong di produksi → API menolak start lewat pemeriksaan `env.ts`,
  bukan diam-diam kehilangan email.

Konfigurasi baru:

```
# --- Email (Resend) ---
RESEND_API_KEY=
MAIL_FROM="TSB <no-reply@contoh.com>"
MAIL_REPLY_TO=
```

`MAIL_FROM` wajib di produksi dan harus memakai domain yang terverifikasi di
Resend. `PUBLIC_APP_URL` dipakai untuk menyusun tautan dan URL logo absolut.

### 6.2 Isi email

`server/src/lib/email-templates.ts` menyusun HTML sederhana (tabel + inline
style) dan versi teks:

- Subjek undangan: **Buat kata sandi akun {appName}**
- Subjek reset: **Atur ulang kata sandi akun {appName}**
- Isi: sapaan nama, penjelasan satu paragraf, tombol, tautan cadangan, masa
  berlaku, dan kalimat "abaikan bila bukan Anda".
- Nama aplikasi, logo, dan footer diambil dari `warehouse_settings`; logo
  dijadikan URL absolut memakai `PUBLIC_APP_URL`.
- Nilai dari database di-escape sebelum masuk HTML.
- Email berbahasa Indonesia; aplikasi tetap mendukung dua bahasa di layar.

### 6.3 Mode tes

Saat `NODE_ENV === 'test'`, setiap email yang dikirim dicatat di outbox
dalam memori (`getSentMails()`, `clearMailOutbox()`). Tes mengambil tautan dari
sana; tidak ada permintaan jaringan sungguhan. Di produksi outbox tidak diisi.

### 6.4 Prasyarat deploy

1. Akun Resend gratis (100 email/hari, 3.000/bulan).
2. Domain pengirim terverifikasi (record SPF dan DKIM di DNS).
3. `RESEND_API_KEY`, `MAIL_FROM` (dan opsional `MAIL_REPLY_TO`) di
   `.env.production`.
4. `PUBLIC_APP_URL` menunjuk domain publik aplikasi, bukan localhost.

Tanpa langkah 1–3, build dan tes tetap selesai; hanya pengiriman email asli yang
belum aktif. Ini sengaja: implementasi tidak menunggu domain.

---

## 7. Klien

### 7.1 Rute dan halaman

| Berkas | Isi |
| :--- | :--- |
| `src/routes/(auth)/forgot-password.tsx` | Rute publik |
| `src/routes/(auth)/set-password.tsx` | Rute publik; membaca `?token=` |
| `src/features/auth/forgot-password/index.tsx` | Form email + keadaan berhasil yang generik |
| `src/features/auth/set-password/index.tsx` | Periksa token, form sandi, redirect ke masuk |
| `src/components/password-requirements.tsx` | Daftar syarat dengan centang langsung |
| `src/lib/password.ts` | Aturan klien, diuji tanpa DOM |

Halaman baru memakai `AuthLayout` yang sudah dipakai halaman masuk, sehingga
logo, warna, dan panel kanan tetap konsisten.

### 7.2 Halaman masuk

- Tambah tautan **Lupa kata sandi?** di bawah kolom kata sandi.
- `validateSearch` menerima `email` dan `reset`.
- Email dari tautan dipakai sebagai nilai awal; `reset=1` menampilkan pemberitahuan
  hijau di atas form.
- Pengguna tetap bisa mengubah email sebelum menekan Masuk.

### 7.3 Master Data Customer

Bagian **Akun login** di dialog Customer berubah:

- Form tambah: Nama, Email, No. Telp, tombol **Kirim undangan**. Kolom kata
  sandi dihapus.
- Kolom status: **Menunggu aktivasi** (kuning), **Aktif** (hijau), **Nonaktif**
  (abu-abu).
- Aksi per akun: **Ubah**; untuk akun pending **Kirim ulang undangan**; untuk
  akun aktif **Kirim tautan reset**. Tombol kirim mati saat permintaan berjalan
  dan menampilkan sisa waktu cooldown bila server menolak.
- Dialog Ubah tidak lagi punya kolom kata sandi. Bila email diubah, server
  membatalkan tautan lama; layar mengingatkan Admin untuk mengirim tautan baru
  bila akun masih pending.

Hasil pembuatan memuat `invitationSent`. Bila `false`, layar menampilkan toast
peringatan dan baris akun tetap muncul dengan tombol kirim ulang.

### 7.4 Form kata sandi lain

- Halaman Akun (`password-section.tsx`) memakai daftar syarat yang sama; pesan
  "minimal 7 karakter" diganti pesan aturan lengkap.
- Dialog tambah/ubah akun staf (`src/features/users/`) memakai daftar syarat
  yang sama dan tidak mengaktifkan tombol simpan sebelum aturan terpenuhi.
- `src/lib/i18n/messages/{id,en}/` mendapat kunci baru untuk halaman masuk,
  undangan, status, dan syarat kata sandi. Tes paritas pesan yang ada akan
  menangkap kunci yang hanya ditambahkan di satu bahasa.

---

## 8. Keamanan

- **Tidak ada pendaftaran publik.** Akun customer hanya lahir dari Admin.
- **Anti-enumerasi**: respons Lupa Kata Sandi selalu sama; login akun pending
  memakai pesan yang sama dengan kata sandi salah. Perbedaan waktu respons
  karena pengiriman email diterima sebagai risiko kecil (dibatasi 5/15 menit
  per email).
- **Token tidak disimpan mentah** dan tidak pernah masuk log produksi.
- **Sekali pakai**, berumur pendek untuk reset, dan token lama mati saat token
  baru dibuat.
- **Pemindai email aman**: `GET` tidak memakai token; hanya `POST` form.
- **Sesi dicabut** setelah kata sandi dibuat/diubah.
- **Hash tidak bocor** ke payload Admin; yang dikirim hanya `hasPassword`.
- **Rate limit** pada ketiga aksi publik dan kirim ulang.
- **Akun nonaktif** tidak bisa memakai tautan apa pun; tautan barunya juga
  dibatalkan saat akun dinonaktifkan.
- Token di URL dihapus dari address bar (`history.replaceState`) setelah dibaca,
  sehingga tidak tertinggal di riwayat atau referrer.

---

## 9. Yang sengaja tidak dilakukan

| Ditolak | Sebab |
| :--- | :--- |
| Akun customer tanpa perusahaan | Booking dan laporan bertumpu pada `customerId` |
| Kata sandi awal dari Admin | Kata sandi lalu diketahui Admin dan dibagikan lewat chat |
| Login otomatis setelah membuat sandi | Alur yang diminta berakhir di halaman masuk; sesi baru juga menandakan kata sandi sudah terbukti |
| Lupa kata sandi untuk staf | Staf punya Admin; halaman masuk menjelaskan hal ini |
| Verifikasi email saat mengganti email sendiri | Fitur terpisah; tautan reset sudah memberi jalur pemulihan |
| Email pemberitahuan setelah kata sandi berubah | Bukan kebutuhan alur ini; menambah volume email |
| Antrean kirim ulang otomatis | Kegagalan Resend ditangani dengan tombol Kirim ulang; antrean menambah kompleksitas dan risiko email ganda |
| Memaksa semua akun lama mengganti sandi | Mengunci operasional gudang; aturan baru berlaku saat sandi dibuat/diganti |

---

## 10. Tes

| Berkas | Cakupan |
| :--- | :--- |
| `server/test/password-policy.test.ts` | Aturan panjang/komposisi, batas 72, penolakan di endpoint staf dan akun |
| `server/test/customer-invite.test.ts` | Akun baru `hasPassword:false`, hash `NULL`, email masuk outbox, token berlaku, set sandi, login, sekali pakai, kedaluwarsa, kirim ulang membatalkan tautan lama, cooldown, akun nonaktif, ubah email membatalkan token |
| `server/test/password-reset.test.ts` | Lupa kata sandi generik untuk email tak dikenal/staf/nonaktif, akun aktif dapat `RESET` 1 jam, akun pending dapat `INVITE` 7 hari, sesi dicabut, Admin bisa mengirim reset |
| `server/test/customer.test.ts` | Diperbarui: pembuatan akun tidak lagi menerima `password`; uji login memakai token dari outbox |
| `server/test/account.test.ts`, `users.test.ts`, `flow-e2e.test.ts` | Kata sandi uji dan kata sandi baru memenuhi aturan |
| `server/test/env.test.ts` | Produksi menolak start tanpa `RESEND_API_KEY`/`MAIL_FROM`; dev tetap jalan |
| `src/lib/password.test.ts` | Semua cabang aturan klien |
| `src/features/auth/set-password/index.test.tsx` | Token tidak valid, sandi lemah, sandi tidak sama, berhasil mengarahkan ke masuk |
| `src/features/auth/forgot-password/index.test.tsx` | Pesan generik, email kosong, galat jaringan |
| `src/features/master/customer-section.test.tsx` | Form undangan tanpa kolom sandi, peringatan saat email gagal, tombol kirim ulang |

`TEST_PASSWORD` berubah menjadi `Rahasia123!` (punya simbol). Nilai kata sandi
baru di `account.test.ts` dan `account-limiter.test.ts` ikut disesuaikan.

---

## 11. Urutan implementasi

1. **Skema dan migrasi** — `password_hash` nullable, enum + tabel
   `password_tokens`; `db:generate`; tambahkan tabel ke `TRUNCATE` tes.
2. **Aturan kata sandi** — `server/src/lib/password.ts`, `src/lib/password.ts`,
   komponen daftar syarat; tes unit.
3. **Email** — `env.ts`, `mailer.ts`, `email-templates.ts`, outbox tes;
   `.env.example` dan `.env.production.example`.
4. **Server auth** — endpoint publik, guard login, audit, job pembersihan,
   pembatas laju.
5. **Server customer** — pembuatan akun pending, kirim ulang, kirim reset,
   `hasPassword`, pembatalan token saat email/nonaktif berubah.
6. **Kebijakan global** — endpoint staf, endpoint akun, seed, tes yang ada.
7. **Klien API dan i18n** — fungsi endpoint, tipe, kunci pesan id/en.
8. **Halaman publik** — `/forgot-password`, `/set-password`, perubahan halaman
   masuk.
9. **Master Data Customer** — form undangan, status, aksi kirim ulang/reset.
10. **Tes dan verifikasi** — tes server/klien baru, perbaikan tes lama,
    pemeriksaan manual dengan mode log.

---

## 12. Verifikasi

```bash
npm run db:generate
npm run typecheck
npm run lint
npm run test:api
npm test
```

Pemeriksaan manual (tanpa kunci Resend, tautan tercetak di log API):

1. Buat akun customer baru; pastikan status **Menunggu aktivasi**.
2. Buka tautan dari log; buat kata sandi lemah → ditolak dengan syarat yang
   jelas; buat kata sandi kuat → diarahkan ke halaman masuk dengan email terisi.
3. Masuk dengan kata sandi baru → berhasil.
4. Keluar, buka tautan yang sama → ditolak karena sudah dipakai.
5. Lupa kata sandi untuk akun itu → email reset masuk log; tautan berlaku
   1 jam; sandi baru bisa dipakai masuk.
6. Lupa kata sandi untuk email staf dan email acak → pesan tetap generik,
   tidak ada email di log.
7. Kirim ulang undangan dua kali cepat → yang kedua kena cooldown; tautan
   pertama tidak berlaku lagi.
8. Nonaktifkan akun lalu buka tautannya → ditolak; aktifkan lagi dan kirim
   ulang → berhasil.

---

## 13. Hal yang masih menunggu pemilik produk

- **Domain pengirim Resend** dan **API key** belum ada. Kode selesai dengan mode
  log; pengiriman asli baru aktif setelah domain diverifikasi dan nilai
  `RESEND_API_KEY`/`MAIL_FROM` diisi di produksi.
- Alamat balasan (`MAIL_REPLY_TO`) opsional; bila diisi, customer yang membalas
  email akan sampai ke alamat itu, bukan ke `no-reply`.
