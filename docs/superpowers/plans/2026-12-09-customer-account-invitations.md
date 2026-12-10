# Akun Customer lewat Undangan Email — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin mendaftarkan akun Customer dengan nama, email, dan nomor HP; customer membuat kata sandi sendiri lewat tautan email Resend, lalu bisa masuk dan memakai Lupa Kata Sandi.

**Architecture:** Akun customer baru dibuat dengan `password_hash = NULL` (status "menunggu aktivasi"). Tautan undangan/reset adalah token acak sekali pakai yang hanya disimpan sebagai hash SHA-256 di tabel `password_tokens`. Endpoint publik memvalidasi token tanpa memakainya (`GET`) dan baru memakainya saat `POST` kata sandi. Email dikirim lewat REST Resend; tanpa kunci di dev/test, tautan dicetak ke log atau ditangkap outbox tes.

**Tech Stack:** Express + Prisma/PostgreSQL, Zod, bcryptjs, Vitest (API + browser), React + TanStack Router/Query, Tailwind/shadcn, Resend REST via `fetch`.

**Spec:** `docs/rencana-akun-customer-undangan.md`

## Global Constraints

- Tidak menambah dependensi runtime; Resend dipanggil dengan `fetch`.
- Kata sandi: minimal **8 karakter**, maksimal **72 byte UTF-8**, wajib huruf kecil, huruf besar, angka, dan simbol. Spasi dihitung simbol.
- Undangan berlaku **7 hari**; reset berlaku **1 jam**; keduanya sekali pakai.
- Tidak ada pendaftaran publik. Akun customer selalu punya `customerId`.
- `passwordHash` tidak pernah dikirim ke klien; payload hanya membawa `hasPassword`.
- Respons Lupa Kata Sandi selalu generik, termasuk untuk email tak dikenal, staf, dan akun nonaktif.
- Produksi wajib punya `RESEND_API_KEY` dan `MAIL_FROM`; dev/test memakai mode log/outbox.
- Semua tautan email absolut dari `PUBLIC_APP_URL`.
- Tes API memakai database `warehouse_tsb_test`; jangan pernah menjatuhkan kolom database dev `warehouse_tsb` untuk membuktikan RED.
- Copy UI berbahasa Indonesia; kamus `en` wajib punya kunci yang sama.
- Envelope API tetap `{ data: ... }`.
- Batas laju: lupa sandi 5/15 menit per email; set sandi 20/15 menit per IP; kirim ulang 1/60 detik per akun.

## Review Focus

1. **Batas 72 byte, bukan 72 karakter.** Kata sandi 20 emoji lolos hitungan karakter tetapi melebihi 72 byte; bcrypt akan memotongnya diam-diam. Harapan: ditolak dengan pesan maksimal 72 byte.
2. **Tautan aman dari pemindai email.** `GET` token tidak boleh memakai token; membuka tautan dua kali lalu mengirim form sekali harus berhasil, sedangkan `POST` kedua harus ditolak.
3. **Kirim ulang yang gagal tidak mematikan tautan lama.** Bila Resend menolak, token baru dibuang dan token lama tetap bisa dipakai.
4. **Email berubah atau akun dinonaktifkan mematikan tautan.** Tautan yang dikirim ke email lama tidak boleh tetap hidup setelah Admin mengganti email atau mematikan akun.
5. **Keadaan akun tidak bocor.** Login akun pending, email tak dikenal, dan staf yang lupa sandi menghasilkan respons yang sama dengan kasus biasa; tidak ada petunjuk "akun belum aktivasi" dari endpoint publik.

---

## Peta Berkas

**Server baru**

- `server/src/lib/password.ts` — aturan kata sandi + skema Zod.
- `server/src/lib/password-tokens.ts` — buat/cari/pakai/cabut token, pembersihan.
- `server/src/lib/mailer.ts` — Resend, mode log, outbox tes.
- `server/src/lib/email-templates.ts` — HTML/teks undangan dan reset.
- `server/src/lib/password-email.ts` — orkestrasi token + email + rotasi aman.
- `server/src/modules/auth/password-routes.ts` — tiga endpoint publik.
- `server/src/jobs/password-tokens.ts` — sapu token kedaluwarsa.

**Server diubah**

- `server/prisma/schema.prisma` + migrasi baru.
- `server/src/config/env.ts`, `server/src/server.ts`, `server/src/app.ts` (tidak perlu rute baru di app).
- `server/src/modules/auth/routes.ts` (login + mount router).
- `server/src/modules/customers/routes.ts`.
- `server/src/modules/users/routes.ts`, `server/src/modules/account/routes.ts`.
- `server/src/lib/auth.ts`, `server/src/lib/http-error.ts`, `server/src/middleware/rate-limit.ts`.
- `server/prisma/seed.ts`, `server/test/helpers.ts`, tes-tes yang memakai kata sandi.

**Klien baru**

- `src/lib/password.ts` — aturan yang sama untuk UI.
- `src/components/password-requirements.tsx` — daftar syarat dengan centang.
- `src/features/auth/forgot-password/index.tsx`.
- `src/features/auth/set-password/index.tsx`.
- `src/routes/(auth)/forgot-password.tsx`, `src/routes/(auth)/set-password.tsx`.
- `src/features/master/customer-accounts.tsx` — panel akun hasil ekstraksi.

**Klien diubah**

- `src/lib/api/endpoints.ts`, `src/lib/api/types.ts`.
- `src/features/auth/sign-in/index.tsx`, `components/user-auth-form.tsx`.
- `src/features/master/customer-section.tsx`.
- `src/features/account/password-section.tsx`, `src/features/account/form.ts`.
- `src/features/users/create-user-dialog.tsx`, `edit-user-dialog.tsx`.
- `src/lib/i18n/messages/{id,en}/auth.ts`, `common.ts`, `master.ts`, `users.ts`, `account.ts`.
- `.env.example`, `.env.production.example`, `README.md`.

---

### Task 1: Skema token dan kolom kata sandi opsional

**Files:**
- Modify: `server/prisma/schema.prisma` (model `User`)
- Create: `server/prisma/migrations/<timestamp>_add_password_tokens/migration.sql`
- Modify: `server/test/helpers.ts:18-41`
- Test: `server/test/password-token-schema.test.ts`

**Interfaces:**
- Produces: `prisma.passwordToken` dan `User.passwordHash: string | null`; enum `PasswordTokenPurpose { INVITE RESET }`.
- Produces: `resetDatabase()` juga mengosongkan `password_tokens`.

- [ ] **Step 1: Tulis tes skema yang gagal**

```ts
import { beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma'
import { resetDatabase, seedBase } from './helpers'

describe('skema token kata sandi', () => {
  beforeEach(async () => {
    await resetDatabase(prisma)
    await seedBase(prisma)
  })

  it('menerima akun tanpa kata sandi dan token ber-hash', async () => {
    const user = await prisma.user.create({
      data: { name: 'Belum Aktif', email: 'belum@test.local', role: 'CUSTOMER', passwordHash: null },
    })
    const token = await prisma.passwordToken.create({
      data: {
        userId: user.id,
        purpose: 'INVITE',
        tokenHash: 'a'.repeat(64),
        expiresAt: new Date(Date.now() + 60_000),
      },
    })

    const stored = await prisma.passwordToken.findUniqueOrThrow({ where: { id: token.id } })
    expect(stored.purpose).toBe('INVITE')
    expect(stored.usedAt).toBeNull()
  })
})
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npm run test:api -- password-token-schema`
Expected: FAIL karena `prisma.passwordToken` belum ada / tipe `passwordHash` belum nullable.

- [ ] **Step 3: Ubah skema**

Di `model User`, ubah `passwordHash String @map("password_hash")` menjadi nullable dan tambahkan relasi:

```prisma
passwordHash   String?          @map("password_hash") @db.VarChar(120)
passwordTokens PasswordToken[]
```

Tambahkan enum dan model:

```prisma
enum PasswordTokenPurpose {
  INVITE
  RESET
}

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

- [ ] **Step 4: Buat migrasi dan generate klien**

Run: `npm run db:migrate -- --name add_password_tokens`
Run: `npm run db:generate`

Migrasi ini hanya menambah kolom nullable dan tabel baru; tidak menjatuhkan apa pun.

- [ ] **Step 5: Tambahkan tabel ke pembersih tes**

Di `server/test/helpers.ts`, sisipkan `password_tokens,` sebelum `refresh_sessions,` di daftar `TRUNCATE`.

- [ ] **Step 6: Jalankan tes**

Run: `npm run test:api -- password-token-schema`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add server/prisma/schema.prisma server/prisma/migrations server/test/helpers.ts server/test/password-token-schema.test.ts
git commit -m "feat(db): add password token storage"
```

---

### Task 2: Aturan kata sandi kuat (server, klien, komponen)

**Files:**
- Create: `server/src/lib/password.ts`
- Create: `src/lib/password.ts`
- Create: `src/components/password-requirements.tsx`
- Modify: `src/lib/i18n/messages/id/common.ts:170-173`, `src/lib/i18n/messages/en/common.ts:170-175`
- Test: `server/test/password-policy.test.ts`, `src/lib/password.test.ts`

**Interfaces:**
- Produces (server): `PASSWORD_MIN_LENGTH = 8`, `PASSWORD_MAX_BYTES = 72`, `type PasswordRule = 'minLength' | 'maxBytes' | 'lower' | 'upper' | 'digit' | 'symbol'`, `passwordChecks(value: string): Record<PasswordRule, boolean>`, `isStrongPassword(value: string): boolean`, `strongPasswordSchema: z.ZodType<string>`.
- Produces (klien): `PASSWORD_MIN_LENGTH`, `PASSWORD_MAX_BYTES`, `passwordChecks`, `isStrongPassword` dengan nama dan arti yang sama.
- Produces (komponen): `<PasswordRequirements value={string} />` menampilkan lima syarat (panjang, huruf kecil, huruf besar, angka, simbol) dan baris galat bila melebihi 72 byte.

- [ ] **Step 1: Tulis tes unit klien yang gagal**

```ts
import { describe, expect, it } from 'vitest'
import { isStrongPassword, passwordChecks } from './password'

describe('aturan kata sandi', () => {
  it('menerima kata sandi yang memenuhi semua syarat', () => {
    expect(isStrongPassword('Rahasia123!')).toBe(true)
  })

  it('menolak kata sandi tanpa simbol, angka, atau huruf besar', () => {
    expect(passwordChecks('rahasiaku').symbol).toBe(false)
    expect(passwordChecks('Rahasia123').symbol).toBe(false)
    expect(passwordChecks('rahasia123!').upper).toBe(false)
    expect(passwordChecks('Rahasia!!!').digit).toBe(false)
  })

  it('menolak yang terlalu pendek dan menghitung panjang sebagai karakter', () => {
    expect(passwordChecks('Aa1!').minLength).toBe(false)
  })

  it('menolak lebih dari 72 byte walau karakternya sedikit', () => {
    const emoji = '😀'.repeat(19) + 'Aa1!' // 80 byte, 23 karakter
    expect(passwordChecks(emoji).minLength).toBe(true)
    expect(passwordChecks(emoji).maxBytes).toBe(false)
    expect(isStrongPassword(emoji)).toBe(false)
  })

  it('menerima tepat 72 byte', () => {
    const value = 'A'.repeat(68) + 'a1!?' // 72 byte
    expect(isStrongPassword(value)).toBe(true)
  })
})
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npm test -- src/lib/password.test.ts`
Expected: FAIL karena modul belum ada.

- [ ] **Step 3: Implementasikan aturan klien**

Di `src/lib/password.ts`:

```ts
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_BYTES = 72

export type PasswordRule =
  | 'minLength' | 'maxBytes' | 'lower' | 'upper' | 'digit' | 'symbol'

export function passwordChecks(value: string): Record<PasswordRule, boolean> {
  return {
    minLength: [...value].length >= PASSWORD_MIN_LENGTH,
    maxBytes: new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES,
    lower: /[a-z]/.test(value),
    upper: /[A-Z]/.test(value),
    digit: /[0-9]/.test(value),
    symbol: /[^A-Za-z0-9]/.test(value),
  }
}

export function isStrongPassword(value: string): boolean {
  return Object.values(passwordChecks(value)).every(Boolean)
}
```

- [ ] **Step 4: Implementasikan aturan server**

Di `server/src/lib/password.ts`, fungsi pemeriksa sama tetapi memakai `Buffer.byteLength(value, 'utf8')` untuk `maxBytes` dan `[...value].length` untuk `minLength`. Tambahkan skema Zod yang memakai `superRefine`, satu issue per aturan gagal:

```ts
import { z } from 'zod'

export const strongPasswordSchema = z.string().superRefine((value, ctx) => {
  const checks = passwordChecks(value)
  const messages: Record<PasswordRule, string> = {
    minLength: 'Kata sandi minimal 8 karakter.',
    maxBytes: 'Kata sandi maksimal 72 byte.',
    lower: 'Kata sandi harus memuat huruf kecil.',
    upper: 'Kata sandi harus memuat huruf besar.',
    digit: 'Kata sandi harus memuat angka.',
    symbol: 'Kata sandi harus memuat simbol.',
  }
  for (const rule of Object.keys(checks) as PasswordRule[]) {
    if (!checks[rule]) ctx.addIssue({ code: 'custom', message: messages[rule] })
  }
})
```

- [ ] **Step 5: Tulis tes server yang gagal**

Salin kasus di Step 1 ke `server/test/password-policy.test.ts` dengan impor dari `../src/lib/password`. Tambahkan:

```ts
it('skema Zod menolak kata sandi lemah dengan pesan yang spesifik', () => {
  const result = strongPasswordSchema.safeParse('rahasiaku')
  expect(result.success).toBe(false)
  expect(result.error?.issues.map((issue) => issue.message)).toEqual(
    expect.arrayContaining(['Kata sandi harus memuat huruf besar.'])
  )
})
```

Run: `npm run test:api -- password-policy`
Expected: FAIL sebelum `server/src/lib/password.ts` ada.

- [ ] **Step 6: Buat komponen syarat dan kunci kamus**

`src/components/password-requirements.tsx` menerima `value` dan merender daftar `<ul>` berisi lima syarat. Setiap item memakai `Check` (hijau) saat terpenuhi dan `X` (muted) saat belum. Bila `passwordChecks(value).maxBytes` false, tampilkan satu `<p role="alert">` berisi `t('password.rule.maxBytes')`.

Kunci baru di `id/common.ts` dan `en/common.ts` (nilai Inggris mengikuti):

```ts
'password.rule.minLength': 'Minimal 8 karakter',
'password.rule.maxBytes': 'Maksimal 72 byte',
'password.rule.lower': 'Huruf kecil',
'password.rule.upper': 'Huruf besar',
'password.rule.digit': 'Angka',
'password.rule.symbol': 'Simbol',
'password.rule.weak': 'Kata sandi belum memenuhi semua syarat.',
```

- [ ] **Step 7: Jalankan tes**

Run: `npm test -- src/lib/password.test.ts`
Run: `npm run test:api -- password-policy`
Run: `npm test -- src/lib/i18n/messages.test.ts`
Expected: semuanya PASS.

- [ ] **Step 8: Commit**

```bash
git add server/src/lib/password.ts server/test/password-policy.test.ts src/lib/password.ts src/lib/password.test.ts src/components/password-requirements.tsx src/lib/i18n/messages
git commit -m "feat: enforce strong password policy"
```

---

### Task 3: Email Resend, template, dan konfigurasi

**Files:**
- Modify: `server/src/config/env.ts:92-115`
- Create: `server/src/lib/mailer.ts`, `server/src/lib/email-templates.ts`
- Modify: `server/test/env.test.ts:9-45`
- Create: `server/test/mailer.test.ts`
- Modify: `.env.example`, `.env.production.example`

**Interfaces:**
- Produces: `type OutgoingMail = { to: string; subject: string; html: string; text: string }`.
- Produces: `sendMail(mail: OutgoingMail): Promise<void>`, `getSentMails(): readonly SentMail[]`, `clearMailOutbox(): void`, `class EmailSendError extends Error`.
- Produces: `buildPasswordEmail(input: { to; purpose: 'INVITE' | 'RESET'; name; link; appName; logoUrl: string | null; footerCompany?: string | null; footerLocation?: string | null }): OutgoingMail`.
- Produces: `env.mail = { resendApiKey: string; from: string; replyTo: string }`.

- [ ] **Step 1: Tulis tes mailer yang gagal**

```ts
import { beforeEach, describe, expect, it } from 'vitest'
import { clearMailOutbox, getSentMails, sendMail } from '../src/lib/mailer'
import { buildPasswordEmail } from '../src/lib/email-templates'

describe('pengiriman email', () => {
  beforeEach(() => clearMailOutbox())

  it('mencatat email di outbox saat NODE_ENV=test', async () => {
    await sendMail({ to: 'a@test.local', subject: 'Halo', html: '<p>Halo</p>', text: 'Halo' })
    expect(getSentMails()).toHaveLength(1)
    expect(getSentMails()[0]?.to).toBe('a@test.local')
  })

  it('membuat email undangan dengan tautan dan nama', () => {
    const mail = buildPasswordEmail({
      to: 'budi@test.local',
      purpose: 'INVITE',
      name: 'Budi',
      link: 'https://tsb.test/set-password?token=abc',
      appName: 'Gudang TSB',
      logoUrl: null,
    })
    expect(mail.subject).toBe('Buat kata sandi akun Gudang TSB')
    expect(mail.text).toContain('Budi')
    expect(mail.text).toContain('https://tsb.test/set-password?token=abc')
  })

  it('meng-escape nama aplikasi di HTML', () => {
    const mail = buildPasswordEmail({
      to: 'budi@test.local', purpose: 'RESET', name: 'Budi',
      link: 'https://tsb.test/set-password?token=abc',
      appName: '<b>Gudang</b>', logoUrl: null,
    })
    expect(mail.html).not.toContain('<b>Gudang</b>')
    expect(mail.html).toContain('&lt;b&gt;Gudang&lt;/b&gt;')
  })
})
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npm run test:api -- mailer`
Expected: FAIL karena modul belum ada.

- [ ] **Step 3: Tambahkan konfigurasi email**

Di `env.ts`:

```ts
const resendApiKey = process.env.RESEND_API_KEY?.trim() ?? ''
const mailFrom = process.env.MAIL_FROM?.trim() || 'TSB <no-reply@localhost>'

if (process.env.NODE_ENV === 'production') {
  if (!resendApiKey) throw new Error('RESEND_API_KEY wajib diisi di produksi')
  if (!process.env.MAIL_FROM?.trim()) throw new Error('MAIL_FROM wajib diisi di produksi')
  if (!mailFrom.includes('@')) throw new Error('MAIL_FROM harus berisi alamat email')
}
```

Tambahkan ke objek `env`:

```ts
mail: {
  resendApiKey,
  from: mailFrom,
  replyTo: process.env.MAIL_REPLY_TO ?? '',
},
```

- [ ] **Step 4: Implementasikan mailer**

`sendMail` memilih tiga jalur:

1. `env.nodeEnv === 'test'` → dorong ke outbox (maksimal 50 baris), selesai.
2. kunci kosong dan bukan produksi → `console.info('[mail] ke=%s subjek=%s\n%s', ...)` dengan isi teks, selesai.
3. selain itu → `fetch('https://api.resend.com/emails', { ..., signal: AbortSignal.timeout(10_000) })`. Bila `!response.ok`, baca body dan lempar `EmailSendError('Resend <status>: <message>')`.

Jangan menulis token ke log produksi; log hanya penerima dan subjek.

- [ ] **Step 5: Implementasikan template**

Buat `escapeHtml` lokal. HTML memakai satu tabel selebar 560 px, tombol `background:#0f172a;color:#fff`, dan tautan cadangan. Teks selalu tersedia. **Escape setiap nilai dinamis** yang masuk HTML (`name`, `appName`, `footerCompany`, `footerLocation`, dan `link` di atribut `href`), bukan hanya `appName`. Subjek:

- `INVITE` → `Buat kata sandi akun ${appName}`
- `RESET` → `Atur ulang kata sandi akun ${appName}`

Bila `logoUrl` ada, tampilkan `<img src="...">`; `password-email.ts` yang membuat URL absolut.

- [ ] **Step 6: Perbarui tes env**

Tambahkan `RESEND_API_KEY` dan `MAIL_FROM` ke `KEYS`. Ubah `load` agar selalu mengisi nilai email yang valid untuk produksi kecuali opsi `{ mail: false }`. Tambahkan tes:

```ts
it('menolak produksi tanpa RESEND_API_KEY', async () => {
  await expect(
    load({ NODE_ENV: 'production', JWT_ACCESS_SECRET: ACCESS, JWT_REFRESH_SECRET: REFRESH }, { mail: false })
  ).rejects.toThrow(/RESEND_API_KEY wajib/)
})

it('menerima produksi dengan email lengkap', async () => {
  const { env } = await load({
    NODE_ENV: 'production', JWT_ACCESS_SECRET: ACCESS, JWT_REFRESH_SECRET: REFRESH,
    RESEND_API_KEY: 're_test', MAIL_FROM: 'TSB <no-reply@test.local>',
  })
  expect(env.mail.from).toContain('@')
})
```

- [ ] **Step 7: Perbarui contoh environment**

Di `.env.example` dan `.env.production.example`, tambahkan:

```
# --- Email (Resend) ---
RESEND_API_KEY=
MAIL_FROM="TSB <no-reply@contoh.com>"
MAIL_REPLY_TO=
```

- [ ] **Step 8: Jalankan tes**

Run: `npm run test:api -- mailer`
Run: `npm run test:api -- env`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add server/src/config/env.ts server/src/lib/mailer.ts server/src/lib/email-templates.ts server/test/mailer.test.ts server/test/env.test.ts .env.example .env.production.example
git commit -m "feat: add Resend email delivery"
```

---

### Task 4: Penyimpanan dan pemakaian token

**Files:**
- Create: `server/src/lib/password-tokens.ts`
- Create: `server/src/jobs/password-tokens.ts`
- Modify: `server/src/server.ts:7-20`
- Test: `server/test/password-tokens.test.ts`

**Interfaces:**
- Produces: `INVITE_TTL_MS`, `RESET_TTL_MS`, `type PasswordTokenPurpose = 'INVITE' | 'RESET'`.
- Produces: `generatePasswordToken(): string`, `hashPasswordToken(token: string): string`.
- Produces: `createPasswordToken(userId, purpose, now?): Promise<{ id: string; token: string; expiresAt: Date }>` — hanya menyisipkan, tidak menghapus token lain.
- Produces: `findPasswordToken(token): Promise<{ id; userId; purpose; expiresAt; usedAt; user: { id; name; email; role; isActive; customerId } } | null>`.
- Produces: `consumePasswordToken(token, passwordHash, now?): Promise<{ userId; email; purpose } | null>` — memakai token secara atomik, menulis hash, mencabut sesi, menghapus token lain.
- Produces: `revokePasswordTokens(userId, db?)`, `deleteOtherPasswordTokens(userId, keepId, db?)`, `deletePasswordToken(id)`, `latestPasswordToken(userId)`.
- Produces: `prunePasswordTokens(now?): Promise<number>`, `startPasswordTokenPruneJob(): NodeJS.Timeout`.

- [ ] **Step 1: Tulis tes token yang gagal**

```ts
import { beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma'
import { passwordHash, resetDatabase, seedBase } from './helpers'
import {
  INVITE_TTL_MS, createPasswordToken, findPasswordToken,
  consumePasswordToken, revokePasswordTokens, prunePasswordTokens,
} from '../src/lib/password-tokens'

describe('token kata sandi', () => {
  let userId: string
  beforeEach(async () => {
    await resetDatabase(prisma); const seed = await seedBase(prisma); userId = seed.customer.id
  })

  it('menyimpan hash, bukan token mentah', async () => {
    const { token } = await createPasswordToken(userId, 'INVITE')
    const row = await prisma.passwordToken.findFirstOrThrow({ where: { userId } })
    expect(row.tokenHash).not.toBe(token)
    expect(await findPasswordToken(token)).not.toBeNull()
  })

  it('hanya bisa dipakai sekali', async () => {
    const { token } = await createPasswordToken(userId, 'RESET')
    expect(await consumePasswordToken(token, await passwordHash())).not.toBeNull()
    expect(await consumePasswordToken(token, await passwordHash())).toBeNull()
  })

  it('menolak token kedaluwarsa', async () => {
    const { token } = await createPasswordToken(userId, 'RESET')
    await prisma.passwordToken.updateMany({ where: { userId }, data: { expiresAt: new Date(Date.now() - 1000) } })
    expect(await findPasswordToken(token)).toBeNull()
  })

  it('token baru tidak otomatis menghapus token lama', async () => {
    const first = await createPasswordToken(userId, 'INVITE')
    await createPasswordToken(userId, 'INVITE')
    expect(await findPasswordToken(first.token)).not.toBeNull()
  })

  it('revoke menghapus semua token belum terpakai', async () => {
    await createPasswordToken(userId, 'INVITE')
    await revokePasswordTokens(userId)
    expect(await prisma.passwordToken.count({ where: { userId } })).toBe(0)
  })

  it('membersihkan token kedaluwarsa', async () => {
    await createPasswordToken(userId, 'INVITE')
    await prisma.passwordToken.updateMany({ where: { userId }, data: { expiresAt: new Date(Date.now() - 1000) } })
    expect(await prunePasswordTokens()).toBe(1)
  })

  it('undangan berlaku 7 hari', async () => {
    const { expiresAt } = await createPasswordToken(userId, 'INVITE')
    expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(INVITE_TTL_MS - 5000)
  })
})
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npm run test:api -- password-tokens`
Expected: FAIL karena modul belum ada.

- [ ] **Step 3: Implementasikan penyimpanan**

`generatePasswordToken` = `randomBytes(32).toString('base64url')`; `hashPasswordToken` = `createHash('sha256').update(token).digest('hex')`.

`findPasswordToken` mencari `tokenHash`, lalu mengembalikan `null` bila `usedAt` terisi, `expiresAt <= now`, atau `user.isActive` false.

`consumePasswordToken` menjalankan satu `prisma.$transaction`:

1. cari baris + user,
2. `updateMany({ where: { id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })`,
3. bila `count !== 1` → `null`,
4. `user.update({ passwordHash })`,
5. `deleteMany` token lain milik user,
6. `revokeUserSessions(tx, userId)`.

- [ ] **Step 4: Implementasikan job pembersihan**

`prisma.passwordToken.deleteMany({ where: { expiresAt: { lt: now } } })`; interval 6 jam; `timer.unref()`; pola `console.log`/`console.error` sama seperti `jobs/scan-attempts.ts`. Panggil `startPasswordTokenPruneJob()` di `server.ts` setelah job pemindaian.

- [ ] **Step 5: Jalankan tes**

Run: `npm run test:api -- password-tokens`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add server/src/lib/password-tokens.ts server/src/jobs/password-tokens.ts server/src/server.ts server/test/password-tokens.test.ts
git commit -m "feat: add single-use password tokens"
```

---

### Task 5: Orkestrasi email + rotasi aman

**Files:**
- Create: `server/src/lib/password-email.ts`
- Test: `server/test/password-email.test.ts`

**Interfaces:**
- Consumes: `createPasswordToken`, `deleteOtherPasswordTokens`, `deletePasswordToken` dari Task 4; `sendMail`, `buildPasswordEmail` dari Task 3; `env.publicAppUrl`.
- Produces: `issuePasswordEmail(input: { user; purpose; send?: (mail: OutgoingMail) => Promise<void>; now?: Date }): Promise<{ sent: boolean; expiresAt: Date }>`.
  `user` berbentuk `{ id; name; email; role; isActive; customerId }`.
- Perilaku: buat token → kirim → bila sukses hapus token lain milik user; bila kirim gagal hapus HANYA token baru dan kembalikan `{ sent: false }` (token lama tetap hidup).

- [ ] **Step 1: Tulis tes rotasi yang gagal**

```ts
import { beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma'
import { resetDatabase, seedBase } from './helpers'
import { createPasswordToken, findPasswordToken } from '../src/lib/password-tokens'
import { issuePasswordEmail } from '../src/lib/password-email'

describe('penerbitan email kata sandi', () => {
  let user: Awaited<ReturnType<typeof seedBase>>['customer']
  beforeEach(async () => {
    await resetDatabase(prisma)
    user = (await seedBase(prisma)).customer
  })

  it('menghapus tautan lama setelah email baru terkirim', async () => {
    const old = await createPasswordToken(user.id, 'INVITE')
    const result = await issuePasswordEmail({ user, purpose: 'INVITE', send: async () => {} })
    expect(result.sent).toBe(true)
    expect(await findPasswordToken(old.token)).toBeNull()
  })

  it('mempertahankan tautan lama bila pengiriman gagal', async () => {
    const old = await createPasswordToken(user.id, 'INVITE')
    const result = await issuePasswordEmail({
      user, purpose: 'INVITE',
      send: async () => { throw new Error('resend down') },
    })
    expect(result.sent).toBe(false)
    expect(await findPasswordToken(old.token)).not.toBeNull()
  })
})
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npm run test:api -- password-email`
Expected: FAIL karena modul belum ada.

- [ ] **Step 3: Implementasikan**

1. Ambil `warehouseSetting` id 1 (`appName`, `appLogoUrl`, `footerCompany`, `footerLocation`); nilai null jatuh ke `appName = 'Warehouse TSB'`.
2. Buat `link = ${env.publicAppUrl.replace(/\/$/, '')}/set-password?token=${token}`.
3. `logoUrl` yang diawali `/` dipasangi `env.publicAppUrl`.
4. `buildPasswordEmail({ to: user.email, ... })`.
5. `send(mail)`; pada sukses `deleteOtherPasswordTokens(user.id, id)`.
6. Pada galat apa pun saat kirim: `deletePasswordToken(id)`, `console.error('[mail] gagal mengirim ...', error)`, kembalikan `{ sent: false, expiresAt }`.

- [ ] **Step 4: Jalankan tes**

Run: `npm run test:api -- password-email`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/lib/password-email.ts server/test/password-email.test.ts
git commit -m "feat: issue password emails without killing old links on failure"
```

---

### Task 6: Endpoint publik dan penjagaan login akun pending

**Files:**
- Create: `server/src/modules/auth/password-routes.ts`
- Modify: `server/src/modules/auth/routes.ts:19-22`, `141-152`
- Modify: `server/src/lib/auth.ts:29-31`
- Modify: `server/src/lib/http-error.ts` (tambah `tooManyRequests`)
- Modify: `server/src/middleware/rate-limit.ts`
- Test: `server/test/password-reset.test.ts`

**Interfaces:**
- Produces: `passwordRouter` dengan `POST /forgot`, `GET /token`, `POST /set`.
- Produces: `forgotPasswordLimiter`, `setPasswordLimiter`.
- Mengubah: `verifyPassword(plain: string, hash: string | null): Promise<boolean>`; `null` selalu `false`.
- Response sukses:
  - `POST /forgot` → `{ data: { ok: true } }` selalu.
  - `GET /token?token=` → `{ data: { valid: true; name; email; purpose } }` atau `{ data: { valid: false } }`.
  - `POST /set` → `{ data: { email } }`.
- Galat: `PASSWORD_TOKEN_INVALID` 400, `TOO_MANY_REQUESTS` 429, `VALIDATION_ERROR` 400.

- [ ] **Step 1: Tulis tes endpoint yang gagal**

```ts
import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app'
import { prisma } from '../src/lib/prisma'
import { clearMailOutbox, getSentMails } from '../src/lib/mailer'
import { createPasswordToken } from '../src/lib/password-tokens'
import { resetDatabase, seedBase, loginCookie } from './helpers'

const app = createApp()

describe('endpoint kata sandi publik', () => {
  let customerEmail: string
  beforeEach(async () => {
    await resetDatabase(prisma); clearMailOutbox()
    const seed = await seedBase(prisma); customerEmail = seed.customer.email
  })

  it('memeriksa token tanpa memakainya, lalu memakainya sekali', async () => {
    const { token } = await createPasswordToken((await prisma.user.findUniqueOrThrow({ where: { email: customerEmail } })).id, 'RESET')

    for (let i = 0; i < 2; i++) {
      const check = await request(app).get('/api/auth/password/token').query({ token })
      expect(check.status).toBe(200)
      expect(check.body.data.valid).toBe(true)
    }

    const first = await request(app).post('/api/auth/password/set').send({ token, password: 'Rahasia123!' })
    expect(first.status).toBe(200)
    const second = await request(app).post('/api/auth/password/set').send({ token, password: 'Rahasia123!' })
    expect(second.status).toBe(400)
    expect(second.body.error.code).toBe('PASSWORD_TOKEN_INVALID')
  })

  it('menolak token kedaluwarsa', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: customerEmail } })
    const { token } = await createPasswordToken(user.id, 'RESET')
    await prisma.passwordToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    const check = await request(app).get('/api/auth/password/token').query({ token })
    expect(check.body.data.valid).toBe(false)
  })

  it('menolak token milik akun nonaktif', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: customerEmail } })
    const { token } = await createPasswordToken(user.id, 'RESET')
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } })
    const check = await request(app).get('/api/auth/password/token').query({ token })
    expect(check.body.data.valid).toBe(false)
  })

  it('akun pending tidak bisa login dengan pesan yang sama', async () => {
    await prisma.user.update({ where: { email: customerEmail }, data: { passwordHash: null } })
    const login = await request(app).post('/api/auth/login').send({ email: customerEmail, password: 'Rahasia123!' })
    expect(login.status).toBe(401)
    expect(login.body.error.code).toBe('INVALID_CREDENTIALS')
  })

  it('lupa sandi selalu generik', async () => {
    for (const email of ['tidak-ada@test.local', 'gate@test.local']) {
      const response = await request(app).post('/api/auth/password/forgot').send({ email })
      expect(response.status).toBe(200)
      expect(response.body.data.ok).toBe(true)
    }
    expect(getSentMails()).toHaveLength(0)
  })

  it('mengirim undangan untuk akun pending dan reset untuk akun aktif', async () => {
    await request(app).post('/api/auth/password/forgot').send({ email: customerEmail })
    expect(getSentMails()[0]?.subject).toContain('Atur ulang')

    await prisma.user.update({ where: { email: customerEmail }, data: { passwordHash: null } })
    await request(app).post('/api/auth/password/forgot').send({ email: customerEmail })
    expect(getSentMails()[1]?.subject).toContain('Buat kata sandi')
  })

  it('mencabut sesi setelah kata sandi dibuat', async () => {
    const cookie = await loginCookie(app, customerEmail)
    const user = await prisma.user.findUniqueOrThrow({ where: { email: customerEmail } })
    const { token } = await createPasswordToken(user.id, 'RESET')
    await request(app).post('/api/auth/password/set').send({ token, password: 'KataBaru123!' })
    const refresh = await request(app).post('/api/auth/refresh').set('Cookie', cookie)
    expect(refresh.status).toBe(401)
  })

  it('membatasi permintaan lupa sandi menjadi 5 per 15 menit per email', async () => {
    for (let i = 0; i < 5; i++) {
      const response = await request(app)
        .post('/api/auth/password/forgot')
        .send({ email: 'spam@test.local' })
      expect(response.status).toBe(200)
    }
    const blocked = await request(app)
      .post('/api/auth/password/forgot')
      .send({ email: 'spam@test.local' })
    expect(blocked.status).toBe(429)
    expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS')
  })
})
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npm run test:api -- password-reset`
Expected: FAIL pada 404/401 karena router belum ada.

- [ ] **Step 3: Tambahkan pembatas laju**

```ts
export const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60_000, limit: 5,
  standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: loginKey,
  message: tooMany('TOO_MANY_REQUESTS', 'Terlalu banyak permintaan. Coba lagi dalam 15 menit.'),
})

export const setPasswordLimiter = rateLimit({
  windowMs: 15 * 60_000, limit: 20,
  standardHeaders: 'draft-7', legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `ip:${ipKeyGenerator(req.ip ?? '')}`,
  message: tooMany('TOO_MANY_REQUESTS', 'Terlalu banyak percobaan. Coba lagi nanti.'),
})
```

- [ ] **Step 4: Implementasikan rute**

`POST /forgot`:
- parse `{ email }`.
- `findUnique` user dengan email; hanya proses bila `role === 'CUSTOMER'` dan `isActive`.
- `purpose = user.passwordHash === null ? 'INVITE' : 'RESET'`.
- `await issuePasswordEmail({ user, purpose })`; abaikan `sent:false`.
- selalu `res.json({ data: { ok: true } })`.

`GET /token`:
- parse query `token` (min 20, max 200).
- `findPasswordToken`; bila null → `{ valid: false }`.
- `{ valid: true, name, email: maskEmail(email), purpose }`.
- `maskEmail('budi@x.com')` → `b***@x.com`.

`POST /set`:
- parse `{ token, password: strongPasswordSchema }`.
- `consumePasswordToken(token, await hashPassword(password))`; null → `badRequest('PASSWORD_TOKEN_INVALID', 'Tautan tidak berlaku atau sudah dipakai.')`.
- `writeAudit({ userId, userRole: user.role, action: 'ACCOUNT_PASSWORD_CREATED', meta: { purpose } })`.
- `{ data: { email } }`.

- [ ] **Step 5: Perbaiki login dan verifikasi kata sandi**

`verifyPassword`:

```ts
export async function verifyPassword(plain: string, hash: string | null): Promise<boolean> {
  if (!hash) return false
  return bcrypt.compare(plain, hash)
}
```

Tidak ada perubahan lain di login; `!user.isActive` dan hash null sama-sama jatuh ke `invalidCredentials()`.

- [ ] **Step 6: Mount router**

Di `auth/routes.ts`: `import { passwordRouter } from './password-routes'` dan `authRouter.use('/password', passwordRouter)` sebelum route `/login`.

- [ ] **Step 7: Jalankan tes**

Run: `npm run test:api -- password-reset`
Run: `npm run test:api -- auth`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add server/src/modules/auth server/src/lib/auth.ts server/src/lib/http-error.ts server/src/middleware/rate-limit.ts server/test/password-reset.test.ts
git commit -m "feat: add public password set and reset endpoints"
```

---

### Task 7: Pembuatan akun customer pending dan penjagaan PATCH

**Files:**
- Modify: `server/src/modules/customers/routes.ts:84-114`, `408-581`
- Test: `server/test/customer.test.ts:170-199`
- Test: `server/test/customer-invite.test.ts` (baru)

**Interfaces:**
- Consumes: `issuePasswordEmail` (Task 5), `revokePasswordTokens` (Task 4).
- Produces: `POST /api/customers/:id/users` menerima `{ name, email, phone? }`; membalas `{ data: CustomerAccount & { invitationSent: boolean } }`.
- Produces: setiap akun yang dikirim membawa `hasPassword: boolean`, tanpa `passwordHash`.
- Mengubah: `PATCH /api/customers/:id/users/:userId` tidak lagi menerima `password`; bila dikirim → 400 `PASSWORD_VIA_INVITATION`.

- [ ] **Step 1: Tulis tes pembuatan akun yang gagal**

Di `server/test/customer-invite.test.ts`:

```ts
import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app'
import { prisma } from '../src/lib/prisma'
import { clearMailOutbox, getSentMails } from '../src/lib/mailer'
import { loginCookie, resetDatabase, seedBase } from './helpers'

const app = createApp()

describe('undangan akun customer', () => {
  let adminCookie: string
  let companyId: string

  beforeEach(async () => {
    await resetDatabase(prisma)
    clearMailOutbox()
    await seedBase(prisma)
    adminCookie = await loginCookie(app, 'admin@test.local')
    companyId = (await prisma.customer.findFirstOrThrow({ where: { name: 'PT Alpha Logistik' } })).id
  })

  it('membuat akun pending dan mengirim undangan', async () => {
    const response = await request(app)
      .post(`/api/customers/${companyId}/users`)
      .set('Cookie', adminCookie)
      .send({ name: 'Staf Baru', email: 'staf.baru@alpha.test', phone: '0812' })

    expect(response.status).toBe(201)
    expect(response.body.data.hasPassword).toBe(false)
    expect(response.body.data.invitationSent).toBe(true)
    const stored = await prisma.user.findUniqueOrThrow({ where: { email: 'staf.baru@alpha.test' } })
    expect(stored.passwordHash).toBeNull()
    expect(getSentMails()[0]?.to).toBe('staf.baru@alpha.test')
  })
})
```


- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npm run test:api -- customer-invite`
Expected: FAIL karena endpoint masih mewajibkan `password` dan menyimpan hash.

- [ ] **Step 3: Tambahkan serialisasi akun**

```ts
const accountSelect = {
  id: true, name: true, email: true, phone: true, isActive: true,
  canApproveBooking: true, createdAt: true, passwordHash: true,
} as const

function toAccount<T extends { passwordHash: string | null }>(row: T) {
  const { passwordHash, ...rest } = row
  return { ...rest, hasPassword: passwordHash !== null }
}
```

Gunakan `toAccount` di detail `GET /:id`, pembuatan, dan PATCH. Tambahkan `passwordHash: true` ke select `users` di detail.

- [ ] **Step 4: Ubah skema dan pembuatan**

`accountCreateSchema` menjadi `{ name, email, phone? }` tanpa `password`. Buat user dengan `passwordHash: null`, lalu:

```ts
const issued = await issuePasswordEmail({ user, purpose: 'INVITE' })
await writeAudit({
  userId: req.user!.id, userRole: req.user!.role,
  action: 'CUSTOMER_ACCOUNT_INVITED',
  meta: { customerId: id, userId: user.id, email: user.email, emailSent: issued.sent },
})
res.status(201).json({ data: { ...toAccount(user), invitationSent: issued.sent } })
```

- [ ] **Step 5: Uji jalur email gagal di berkas terpisah**

Tes unit Task 5 sudah membuktikan `sent:false`; yang perlu dibuktikan di endpoint adalah akun tetap dibuat. Buat `server/test/customer-invite-email-failure.test.ts` yang me-mock modul sebelum `createApp` diimpor:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { prisma } from '../src/lib/prisma'
import { loginCookie, resetDatabase, seedBase } from './helpers'

vi.mock('../src/lib/password-email', () => ({
  issuePasswordEmail: vi.fn(async () => ({ sent: false, expiresAt: new Date() })),
}))

const { createApp } = await import('../src/app')
const app = createApp()

describe('undangan saat email gagal', () => {
  it('tetap membuat akun pending dan melaporkan invitationSent=false', async () => {
    await resetDatabase(prisma)
    await seedBase(prisma)
    const adminCookie = await loginCookie(app, 'admin@test.local')
    const company = await prisma.customer.findFirstOrThrow({ where: { name: 'PT Alpha Logistik' } })

    const response = await request(app)
      .post(`/api/customers/${company.id}/users`)
      .set('Cookie', adminCookie)
      .send({ name: 'Tetap Ada', email: 'tetap@alpha.test' })

    expect(response.status).toBe(201)
    expect(response.body.data.invitationSent).toBe(false)
    expect(await prisma.user.count({ where: { email: 'tetap@alpha.test' } })).toBe(1)
  })
})
```

- [ ] **Step 6: Ubah PATCH**

Hapus `password` dari `accountUpdateSchema`. Bila body masih mengandung `password`, lempar:

```ts
throw badRequest(
  'PASSWORD_VIA_INVITATION',
  'Kata sandi customer tidak diubah dari sini. Kirim tautan reset.'
)
```

Pada transaksi PATCH, bila `emailChanged` atau `body.isActive === false`, panggil `revokePasswordTokens(userId, tx)`. Hapus pemanggilan `hashPassword` untuk customer. Ubah respons menjadi `toAccount(updated)`.

- [ ] **Step 7: Tulis tes PATCH, perubahan email, dan penonaktifan**

Tambahkan ke `customer-invite.test.ts`:

```ts
function tokenFromText(text: string): string {
  const url = text.match(/https?:\/\/\S+/)![0]
  return new URL(url).searchParams.get('token')!
}

it('detail customer membawa hasPassword, bukan passwordHash', async () => {
  await request(app)
    .post(`/api/customers/${companyId}/users`)
    .set('Cookie', adminCookie)
    .send({ name: 'Punya Status', email: 'status@alpha.test' })

  const detail = await request(app)
    .get(`/api/customers/${companyId}`)
    .set('Cookie', adminCookie)
  const account = detail.body.data.users.find((u: { email: string }) => u.email === 'status@alpha.test')
  expect(account.hasPassword).toBe(false)
  expect(account).not.toHaveProperty('passwordHash')
})

it('menolak kolom password pada PATCH', async () => {
  const created = await request(app)
    .post(`/api/customers/${companyId}/users`)
    .set('Cookie', adminCookie)
    .send({ name: 'Tanpa Sandi', email: 'tanpa@alpha.test' })

  const response = await request(app)
    .patch(`/api/customers/${companyId}/users/${created.body.data.id}`)
    .set('Cookie', adminCookie)
    .send({ password: 'Rahasia123!' })

  expect(response.status).toBe(400)
  expect(response.body.error.code).toBe('PASSWORD_VIA_INVITATION')
})

it('mengubah email membatalkan tautan lama', async () => {
  const created = await request(app)
    .post(`/api/customers/${companyId}/users`)
    .set('Cookie', adminCookie)
    .send({ name: 'Ganti Email', email: 'ganti@alpha.test' })
  const token = tokenFromText(getSentMails()[0]!.text)

  await request(app)
    .patch(`/api/customers/${companyId}/users/${created.body.data.id}`)
    .set('Cookie', adminCookie)
    .send({ email: 'ganti.baru@alpha.test' })

  const check = await request(app).get('/api/auth/password/token').query({ token })
  expect(check.body.data.valid).toBe(false)
})

it('menonaktifkan akun membatalkan tautan', async () => {
  const created = await request(app)
    .post(`/api/customers/${companyId}/users`)
    .set('Cookie', adminCookie)
    .send({ name: 'Nonaktif', email: 'nonaktif@alpha.test' })
  const token = tokenFromText(getSentMails()[0]!.text)

  await request(app)
    .patch(`/api/customers/${companyId}/users/${created.body.data.id}`)
    .set('Cookie', adminCookie)
    .send({ isActive: false })

  const check = await request(app).get('/api/auth/password/token').query({ token })
  expect(check.body.data.valid).toBe(false)
  // Token juga harus benar-benar dicabut, bukan sekadar ditolak karena akun nonaktif.
  expect(await prisma.passwordToken.count({ where: { userId: created.body.data.id } })).toBe(0)
})
```

- [ ] **Step 8: Perbarui tes lama**

Di `server/test/customer.test.ts`:
- hapus `password: TEST_PASSWORD` dari pembuatan akun;
- ganti uji login langsung dengan: ambil tautan dari `getSentMails()[0].text`, buka `GET /api/auth/password/token`, `POST /api/auth/password/set`, lalu `loginCookie`;
- tambahkan `expect(created.body.data.hasPassword).toBe(false)`.

- [ ] **Step 9: Jalankan tes**

Run: `npm run test:api -- customer-invite`
Run: `npm run test:api -- customer`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add server/src/modules/customers/routes.ts server/test/customer.test.ts server/test/customer-invite.test.ts server/test/customer-invite-email-failure.test.ts
git commit -m "feat: create customer accounts pending invitation"
```

---

### Task 8: Kirim ulang undangan dan kirim tautan reset dari Admin

**Files:**
- Modify: `server/src/modules/customers/routes.ts` (setelah PATCH)
- Test: `server/test/customer-invite.test.ts`

**Interfaces:**
- Produces: `POST /api/customers/:id/users/:userId/invitation` → `{ data: { sent: true } }`.
- Produces: `POST /api/customers/:id/users/:userId/password-reset` → `{ data: { sent: true } }`.
- Galat: 409 `ACCOUNT_ALREADY_ACTIVE`, 409 `ACCOUNT_NOT_ACTIVE`, 409 `ACCOUNT_INACTIVE`, 429 `INVITE_COOLDOWN`, 502 `EMAIL_SEND_FAILED`.

- [ ] **Step 1: Tulis tes aksi Admin yang gagal**

Tambahkan ke `customer-invite.test.ts` (memakai `adminCookie`, `companyId`, dan `tokenFromText` dari Task 7):

```ts
async function createPending(email: string) {
  const response = await request(app)
    .post(`/api/customers/${companyId}/users`)
    .set('Cookie', adminCookie)
    .send({ name: 'Undangan', email })
  return {
    userId: response.body.data.id as string,
    token: tokenFromText(getSentMails().at(-1)!.text),
  }
}

it('kirim ulang menghormati cooldown lalu membatalkan tautan lama', async () => {
  const { userId, token } = await createPending('ulang@alpha.test')

  const tooSoon = await request(app)
    .post(`/api/customers/${companyId}/users/${userId}/invitation`)
    .set('Cookie', adminCookie)
  expect(tooSoon.status).toBe(429)
  expect(tooSoon.body.error.code).toBe('INVITE_COOLDOWN')

  await prisma.passwordToken.updateMany({
    where: { userId },
    data: { createdAt: new Date(Date.now() - 61_000) },
  })

  const resent = await request(app)
    .post(`/api/customers/${companyId}/users/${userId}/invitation`)
    .set('Cookie', adminCookie)
  expect(resent.status).toBe(200)

  const oldCheck = await request(app).get('/api/auth/password/token').query({ token })
  expect(oldCheck.body.data.valid).toBe(false)
})

it('menolak undangan untuk akun yang sudah aktif', async () => {
  const active = await prisma.user.findFirstOrThrow({
    where: { customerId: companyId, passwordHash: { not: null } },
  })
  const response = await request(app)
    .post(`/api/customers/${companyId}/users/${active.id}/invitation`)
    .set('Cookie', adminCookie)
  expect(response.status).toBe(409)
  expect(response.body.error.code).toBe('ACCOUNT_ALREADY_ACTIVE')
})

it('menolak reset untuk akun yang belum aktif', async () => {
  const { userId } = await createPending('belum@alpha.test')
  const response = await request(app)
    .post(`/api/customers/${companyId}/users/${userId}/password-reset`)
    .set('Cookie', adminCookie)
  expect(response.status).toBe(409)
  expect(response.body.error.code).toBe('ACCOUNT_NOT_ACTIVE')
})

it('mengirim tautan reset untuk akun aktif', async () => {
  const active = await prisma.user.findFirstOrThrow({
    where: { customerId: companyId, passwordHash: { not: null } },
  })
  const response = await request(app)
    .post(`/api/customers/${companyId}/users/${active.id}/password-reset`)
    .set('Cookie', adminCookie)
  expect(response.status).toBe(200)
  expect(getSentMails().at(-1)?.subject).toContain('Atur ulang')
})
```

Tambahkan juga tes 502 di `customer-invite-email-failure.test.ts`:

```ts
it('melaporkan 502 saat kirim ulang gagal', async () => {
  await resetDatabase(prisma)
  await seedBase(prisma)
  const adminCookie = await loginCookie(app, 'admin@test.local')
  const company = await prisma.customer.findFirstOrThrow({ where: { name: 'PT Alpha Logistik' } })
  const created = await request(app)
    .post(`/api/customers/${company.id}/users`)
    .set('Cookie', adminCookie)
    .send({ name: 'Gagal Kirim', email: 'gagal@alpha.test' })

  const response = await request(app)
    .post(`/api/customers/${company.id}/users/${created.body.data.id}/invitation`)
    .set('Cookie', adminCookie)

  expect(response.status).toBe(502)
  expect(response.body.error.code).toBe('EMAIL_SEND_FAILED')
})
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npm run test:api -- customer-invite`
Expected: FAIL 404.

- [ ] **Step 3: Implementasikan pemeriksaan bersama**

```ts
async function assertInviteCooldown(userId: string) {
  const latest = await latestPasswordToken(userId)
  if (latest && Date.now() - latest.createdAt.getTime() < 60_000) {
    throw tooManyRequests('INVITE_COOLDOWN', 'Tunggu 60 detik sebelum mengirim lagi.')
  }
}
```

- [ ] **Step 4: Implementasikan endpoint undangan**

Cari user `{ id: userId, customerId: id }`. Bila tidak ada → 404. Bila `passwordHash !== null` → 409 `ACCOUNT_ALREADY_ACTIVE`. Bila `!isActive` → 409 `ACCOUNT_INACTIVE`. Cek cooldown. `issuePasswordEmail` dengan `purpose: 'INVITE'`; bila `!sent` → 502 `EMAIL_SEND_FAILED`; bila sukses audit `CUSTOMER_ACCOUNT_INVITE_RESENT` dan `{ data: { sent: true } }`.

- [ ] **Step 5: Implementasikan endpoint reset**

Sama, tetapi `passwordHash === null` → 409 `ACCOUNT_NOT_ACTIVE`, `purpose: 'RESET'`, audit `CUSTOMER_ACCOUNT_RESET_SENT`.

- [ ] **Step 6: Jalankan tes**

Run: `npm run test:api -- customer-invite`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add server/src/modules/customers/routes.ts server/test/customer-invite.test.ts server/test/customer-invite-email-failure.test.ts
git commit -m "feat: let admins resend invitations and reset links"
```

---

### Task 9: Terapkan kebijakan kuat ke staf, akun, dan seed

**Files:**
- Modify: `server/src/modules/users/routes.ts:57-65`, `113-134`
- Modify: `server/src/modules/account/routes.ts:249-257`
- Modify: `server/prisma/seed.ts:34-50`
- Modify: `server/test/helpers.ts:5`
- Modify: `server/test/account.test.ts:163`, `server/test/account-limiter.test.ts:38`
- Test: `server/test/users.test.ts`, `server/test/account.test.ts`

**Interfaces:**
- Consumes: `strongPasswordSchema`, `isStrongPassword` dari Task 2.
- Mengubah: `TEST_PASSWORD = 'Rahasia123!'`.

- [ ] **Step 1: Tulis tes penolakan yang gagal**

Di `server/test/users.test.ts`:

```ts
it('menolak kata sandi staf yang lemah', async () => {
  const response = await request(app)
    .post('/api/users')
    .set('Cookie', adminCookie)
    .send({ name: 'Checker Lemah', email: 'lemah@test.local', role: 'CHECKER', password: 'rahasiaku' })
  expect(response.status).toBe(400)
  expect(response.body.error.code).toBe('VALIDATION_ERROR')
  expect(JSON.stringify(response.body)).toContain('huruf besar')
})

it('menolak kata sandi lebih dari 72 byte', async () => {
  const response = await request(app)
    .post('/api/users')
    .set('Cookie', adminCookie)
    .send({ name: 'Checker Panjang', email: 'panjang@test.local', role: 'CHECKER', password: 'Aa1!' + '😀'.repeat(20) })
  expect(response.status).toBe(400)
  expect(JSON.stringify(response.body)).toContain('72 byte')
})
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npm run test:api -- users`
Expected: FAIL karena aturan lama masih `min(7)`.

- [ ] **Step 3: Ganti skema staf dan akun**

Di `users/routes.ts`: `password: strongPasswordSchema` dan `password: strongPasswordSchema.optional()`.
Di `account/routes.ts`: `newPassword: strongPasswordSchema`. Hapus pesan `minimal 7 karakter`.

Selain itu, pada rute `PATCH /account/email` dan `PATCH /account/password`, panggil `revokePasswordTokens(req.user!.id, tx)` setelah perubahan berhasil, di dalam transaksi yang sama. Tautan reset yang beredar tidak boleh mengalahkan kata sandi baru atau tetap menunjuk email lama.

Tambahkan tes di `server/test/account.test.ts`:

```ts
it('mengganti kata sandi membatalkan tautan reset yang beredar', async () => {
  const cookie = await loginCookie(app, 'admin@test.local')
  const user = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@test.local' } })
  const { token } = await createPasswordToken(user.id, 'RESET')

  const change = await request(app)
    .patch('/api/account/password')
    .set('Cookie', cookie)
    .send({ currentPassword: TEST_PASSWORD, newPassword: 'Kata-sandi-baru-9' })
  expect(change.status).toBe(200)

  const check = await request(app).get('/api/auth/password/token').query({ token })
  expect(check.body.data.valid).toBe(false)
})
```

Tambahkan impor `createPasswordToken` di kepala `account.test.ts`. Baris `NEW_PASSWORD` di berkas itu juga diperbarui menjadi `'Kata-sandi-baru-9'` (Step 5).

- [ ] **Step 4: Perbarui seed dan helper**

`seed.ts`:
- impor `isStrongPassword` dari `../src/lib/password`;
- `SEED_PASSWORD` dari env wajib `isStrongPassword`, selain minimal 12;
- kata sandi acak menjadi `randomBytes(12).toString('base64url') + '!Aa1'` agar pasti memenuhi aturan.

Bila `.env` lokal berisi `SEED_PASSWORD` lama yang lemah, perbarui nilainya sekarang; tanpa itu `npm run db:seed` akan berhenti dengan pesan yang jelas.

`helpers.ts`: `TEST_PASSWORD = 'Rahasia123!'`.

- [ ] **Step 5: Sesuaikan tes lama**

- `account.test.ts`: `NEW_PASSWORD = 'Kata-sandi-baru-9'`.
- `account-limiter.test.ts`: kata sandi baru `'Kata-sandi-baru-123'`.
- `flow-e2e.test.ts` sudah memakai `SI_SECRET_PASSWORD_7G4LM2PQ` (memenuhi aturan).
- `auth.test.ts` yang memakai `'Rahasia123'` sebagai kata sandi salah boleh tetap, karena login tidak memeriksa kekuatan.

- [ ] **Step 6: Jalankan tes**

Run: `npm run test:api -- users`
Run: `npm run test:api -- account`
Run: `npm run test:api -- flow-e2e`
Expected: PASS. Bila `users` gagal karena uji lama memakai kata sandi lemah, perbarui nilai uji ke `TEST_PASSWORD`.

- [ ] **Step 7: Commit**

```bash
git add server/src/modules/users/routes.ts server/src/modules/account/routes.ts server/prisma/seed.ts server/test
git commit -m "feat: apply strong password policy to all accounts"
```

---

### Task 10: Klien API, tipe, dan kamus

**Files:**
- Modify: `src/lib/api/endpoints.ts:708-731`
- Modify: `src/lib/api/types.ts:679-693`
- Modify: `src/features/master/customer-section.tsx` (hapus kolom kata sandi akun saja)
- Modify: `src/lib/i18n/messages/{id,en}/auth.ts`, `master.ts`, `users.ts`, `account.ts`
- Test: `src/lib/i18n/messages.test.ts` (sudah ada)

**Interfaces:**
- Produces (tipe):

```ts
export type CustomerAccount = {
  id: string; name: string; email: string; phone: string | null
  isActive: boolean; canApproveBooking: boolean; createdAt: string
  hasPassword: boolean
}

export type PasswordTokenCheck =
  | { valid: true; name: string; email: string; purpose: 'INVITE' | 'RESET' }
  | { valid: false }
```

- Produces (endpoint):

```ts
export function checkPasswordToken(token: string): Promise<PasswordTokenCheck>
export function setPasswordWithToken(token: string, password: string): Promise<{ email: string }>
export function requestPasswordReset(email: string): Promise<{ ok: true }>
export function resendCustomerInvitation(customerId: string, userId: string): Promise<{ sent: boolean }>
export function sendCustomerPasswordReset(customerId: string, userId: string): Promise<{ sent: boolean }>
export function createCustomerAccount(customerId: string, payload: { name: string; email: string; phone?: string }): Promise<CustomerAccount & { invitationSent: boolean }>
```

`updateCustomerAccount` tidak lagi menerima `password`.

- [ ] **Step 1: Ubah tipe**

Tambahkan `hasPassword` ke `CustomerAccount` (wajib). Ubah `createCustomerAccount` dan `updateCustomerAccount` sesuai di atas.

Sekaligus hapus kolom kata sandi dari form tambah dan ubah akun customer di `customer-section.tsx` serta berhenti mengirim `password` dari kedua handler. Tanpa langkah ini, tipe baru akan gagal dikompilasi dan form lama akan mengirim kolom yang sekarang ditolak server. Penataan panel penuh tetap di Task 12.

- [ ] **Step 2: Tambahkan endpoint**

`checkPasswordToken` memakai `getData<PasswordTokenCheck>('/auth/password/token', { params: { token } })`.
`setPasswordWithToken` memakai `postData<{ email: string }>('/auth/password/set', { token, password })`.
`requestPasswordReset` memakai `postData<{ ok: true }>('/auth/password/forgot', { email })`.
Dua aksi Admin memakai `postData<{ sent: boolean }>`.

- [ ] **Step 3: Tambahkan kunci kamus**

`auth` (Indonesia):

```
'auth.forgotLink': 'Lupa kata sandi?'
'auth.resetSuccess': 'Kata sandi berhasil dibuat. Silakan masuk dengan kata sandi baru.'
'auth.forgotTitle': 'Lupa kata sandi'
'auth.forgotSubtitle': 'Masukkan email akun Customer Anda. Kami akan mengirim tautan untuk membuat kata sandi baru.'
'auth.forgotHint': 'Khusus akun Customer. Staf yang lupa kata sandi silakan menghubungi Admin.'
'auth.forgotSubmit': 'Kirim tautan'
'auth.forgotSent': 'Jika email itu terdaftar sebagai akun Customer, tautan sudah dikirim. Periksa kotak masuk dan folder spam.'
'auth.forgotBack': 'Kembali ke halaman masuk'
'auth.setTitle': 'Buat kata sandi'
'auth.setResetTitle': 'Atur ulang kata sandi'
'auth.setSubtitle': 'Buat kata sandi baru untuk akun {email}.'
'auth.setInviteSubtitle': 'Buat kata sandi untuk akun {email}.'
'auth.setPassword': 'Kata sandi baru'
'auth.setRepeat': 'Ulangi kata sandi'
'auth.setSubmit': 'Simpan kata sandi'
'auth.setInvalidTitle': 'Tautan tidak berlaku'
'auth.setInvalidBody': 'Tautan ini sudah dipakai, kedaluwarsa, atau bukan untuk akun yang aktif.'
'auth.setRequestNew': 'Minta tautan baru'
'auth.setMismatch': 'Kedua kata sandi belum sama.'
```

`master`:

```
'master.customers.inviteAccount': 'Kirim undangan'
'master.customers.accountPending': 'Menunggu aktivasi'
'master.customers.accountActive': 'Aktif'
'master.customers.accountInactive': 'Nonaktif'
'master.customers.invitationSent': 'Undangan dikirim ke {email}'
'master.customers.invitationFailed': 'Akun dibuat, tetapi email undangan gagal dikirim. Gunakan Kirim ulang undangan.'
'master.customers.resendInvitation': 'Kirim ulang undangan'
'master.customers.resendSent': 'Undangan baru dikirim'
'master.customers.resetLink': 'Kirim tautan reset'
'master.customers.resetSent': 'Tautan reset dikirim'
'master.customers.cooldown': 'Tunggu sebentar sebelum mengirim lagi.'
'master.customers.emailChangedPending': 'Undangan lama sudah dibatalkan. Kirim ulang undangan ke email baru.'
```

Hapus kunci yang tidak dipakai lagi setelah Task 12/13 (`initialPassword`, `passwordHint`, `newPasswordLabel`, `passwordMinHint`) hanya bila tidak ada pemakai tersisa; `messages.test.ts` akan menangkap ketidakseimbangan id/en.

`users`: ganti `'users.passwordPlaceholder'` menjadi `'Minimal 8 karakter, huruf besar, angka, simbol'`; `'users.label.initialPassword'` menjadi `'Kata sandi awal'`.

`account`: ganti `'account.password.tooShort'` menjadi `'account.password.weak': 'Kata sandi baru belum memenuhi semua syarat.'`.

- [ ] **Step 4: Jalankan tes kamus**

Run: `npm test -- src/lib/i18n/messages.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/api src/lib/i18n/messages
git commit -m "feat: add password invitation API client and copy"
```

---

### Task 11: Halaman Lupa Kata Sandi, Buat Kata Sandi, dan perubahan halaman masuk

**Files:**
- Create: `src/routes/(auth)/forgot-password.tsx`, `src/routes/(auth)/set-password.tsx`
- Create: `src/features/auth/forgot-password/index.tsx`, `src/features/auth/set-password/index.tsx`
- Modify: `src/routes/(auth)/sign-in.tsx`, `src/features/auth/sign-in/index.tsx`, `src/features/auth/sign-in/components/user-auth-form.tsx`
- Test: `src/features/auth/forgot-password/index.test.tsx`, `src/features/auth/set-password/index.test.tsx`, `src/features/auth/sign-in/components/user-auth-form.test.tsx`

**Interfaces:**
- Produces: `ForgotPassword(): JSX.Element` dan `SetPassword({ token }: { token?: string })`.
- `SetPassword` memakai `checkPasswordToken` saat mount, menampilkan tiga keadaan: memeriksa, tidak valid, form.
- Sukses `POST` → `navigate({ to: '/sign-in', search: { email, reset: 1 }, replace: true })`.
- `UserAuthForm` menerima `initialEmail?: string` dan `resetNotice?: boolean`.

- [ ] **Step 1: Tulis tes halaman set yang gagal**

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { SetPassword } from '.'

const mocks = vi.hoisted(() => ({ check: vi.fn(), set: vi.fn(), navigate: vi.fn() }))
vi.mock('@/lib/api/endpoints', () => ({
  checkPasswordToken: mocks.check, setPasswordWithToken: mocks.set,
}))
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => mocks.navigate,
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}))

it('menolak tautan yang tidak berlaku', async () => {
  mocks.check.mockResolvedValue({ valid: false })
  const screen = await render(<SetPassword token="tok" />)
  await expect.element(screen.getByText(/Tautan tidak berlaku/)).toBeInTheDocument()
})

it('menampilkan syarat dan menolak kata sandi lemah', async () => {
  mocks.check.mockResolvedValue({ valid: true, name: 'Budi', email: 'b***@test.local', purpose: 'INVITE' })
  const screen = await render(<SetPassword token="tok" />)
  await expect.element(screen.getByText(/Minimal 8 karakter/)).toBeInTheDocument()
  await screen.getByLabelText(/Kata sandi baru/).fill('lemah')
  await screen.getByLabelText(/Ulangi kata sandi/).fill('lemah')
  await expect.element(screen.getByRole('button', { name: /Simpan kata sandi/ })).toBeDisabled()
})

it('mengarahkan ke halaman masuk setelah berhasil', async () => {
  mocks.check.mockResolvedValue({ valid: true, name: 'Budi', email: 'b***@test.local', purpose: 'RESET' })
  mocks.set.mockResolvedValue({ email: 'budi@test.local' })
  const screen = await render(<SetPassword token="tok" />)
  await screen.getByLabelText(/Kata sandi baru/).fill('Rahasia123!')
  await screen.getByLabelText(/Ulangi kata sandi/).fill('Rahasia123!')
  await screen.getByRole('button', { name: /Simpan kata sandi/ }).click()
  expect(mocks.navigate).toHaveBeenCalledWith({
    to: '/sign-in', search: { email: 'budi@test.local', reset: 1 }, replace: true,
  })
})
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npm test -- src/features/auth/set-password`
Expected: FAIL karena komponen belum ada.

- [ ] **Step 3: Implementasikan halaman set**

- `useEffect` memanggil `checkPasswordToken(token)` saat mount dan menyimpan hasilnya di state; tidak memakai `useQuery` agar halaman ini tidak bergantung pada `QueryClientProvider` (tes komponen merender langsung).
- Tanpa token atau `valid:false` → panel "Tautan tidak berlaku" dengan tautan `/forgot-password`.
- Form memakai `PasswordInput`, `PasswordRequirements`, dan `isStrongPassword`; tombol mati bila lemah atau kedua isian berbeda.
- Setelah `POST` sukses: hapus token dari address bar (`history.replaceState({}, '', '/set-password')`), lalu navigasi.
- Judul memakai `purpose`.

- [ ] **Step 4: Implementasikan halaman lupa sandi**

Form email; saat submit `requestPasswordReset(email)`. Sukses menampilkan kalimat generik `auth.forgotSent` dan tautan kembali; galat jaringan ditampilkan di form. Tidak pernah menyebut email terdaftar/tidak.

- [ ] **Step 5: Buat rute**

`forgot-password.tsx` tanpa search. `set-password.tsx`:

```tsx
const searchSchema = z.object({ token: z.string().optional() })
export const Route = createFileRoute('/(auth)/set-password')({
  component: function SetPasswordRoute() {
    const { token } = Route.useSearch()
    return <SetPassword token={token} />
  },
  validateSearch: searchSchema,
})
```

Setelah membuat kedua berkas rute, jalankan `npm run dev:web` sebentar (atau `npm run build`) agar plugin TanStack Router menulis ulang `src/routeTree.gen.ts`. Tanpa langkah ini `npm run typecheck` akan mengeluh route baru belum terdaftar.

- [ ] **Step 6: Ubah halaman masuk**

- search schema: tambah `email: z.string().optional()`, `reset: z.coerce.number().optional()`.
- `SignIn` meneruskan `initialEmail={email}` dan `resetNotice={reset === 1}`.
- `UserAuthForm` memakai `defaultValues: { email: initialEmail ?? '', password: '' }`.
- Tambahkan tautan `Link to='/forgot-password'` dengan teks `auth.forgotLink` di bawah kolom kata sandi.
- Bila `resetNotice`, tampilkan pemberitahuan hijau di atas form.
- `Subtitle` tidak lagi berbunyi "password yang diberikan Admin"; ganti menjadi "Masuk dengan email dan kata sandi akun Anda."

- [ ] **Step 7: Perbarui tes halaman masuk**

Tambah kasus: email awal terisi; tautan lupa sandi ada; pemberitahuan reset tampil saat `resetNotice`. Mock `useSearch` tidak diperlukan bila `initialEmail` diuji langsung pada `UserAuthForm`.

- [ ] **Step 8: Jalankan tes**

Run: `npm test -- src/features/auth/set-password`
Run: `npm test -- src/features/auth/forgot-password`
Run: `npm test -- src/features/auth/sign-in`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add "src/routes/(auth)" src/features/auth
git commit -m "feat: add forgot and set password pages"
```

---

### Task 12: Panel akun di Master Data Customer

**Files:**
- Create: `src/features/master/customer-accounts.tsx`
- Modify: `src/features/master/customer-section.tsx:322-485`, `706-774`, `803-970`
- Test: `src/features/master/customer-accounts.test.tsx`

**Interfaces:**
- Produces: `<CustomerAccountsPanel customerId={string} accounts={CustomerAccount[]} onChanged={() => void} />`.
- Panel memuat tabel, form undangan (Nama, Email, No. HP), sakelar aktif, tombol Kirim ulang/Tautan reset, dan dialog Ubah.
- Produces: `<EditCustomerAccountDialog customerId account onOpenChange onSaved />` tetap tidak diekspor publik.

- [ ] **Step 1: Tulis tes panel yang gagal**

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { CustomerAccountsPanel } from './customer-accounts'

const mocks = vi.hoisted(() => ({
  create: vi.fn(), resend: vi.fn(), reset: vi.fn(), update: vi.fn(),
  toastWarning: vi.fn(),
}))
vi.mock('@/lib/api/endpoints', () => ({
  createCustomerAccount: mocks.create,
  resendCustomerInvitation: mocks.resend,
  sendCustomerPasswordReset: mocks.reset,
  updateCustomerAccount: mocks.update,
}))
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), warning: mocks.toastWarning, error: vi.fn() },
}))

const pendingAccount = {
  id: 'u1', name: 'Budi', email: 'budi@test.local', phone: null,
  isActive: true, canApproveBooking: false, createdAt: new Date().toISOString(),
  hasPassword: false,
}

it('menampilkan status menunggu aktivasi dan tidak punya kolom kata sandi', async () => {
  const screen = await render(
    <CustomerAccountsPanel customerId="c1" accounts={[pendingAccount]} onChanged={() => {}} />
  )
  await expect.element(screen.getByText('Menunggu aktivasi')).toBeInTheDocument()
  expect(screen.container.querySelector('input[type="password"]')).toBeNull()
})

it('memperingatkan saat email undangan gagal', async () => {
  mocks.create.mockResolvedValue({ ...pendingAccount, id: 'u2', invitationSent: false })
  const screen = await render(
    <CustomerAccountsPanel customerId="c1" accounts={[]} onChanged={() => {}} />
  )

  await screen.getByLabelText(/Nama/).fill('Staf Baru')
  await screen.getByLabelText(/Email/).fill('staf@test.local')
  await screen.getByRole('button', { name: /Kirim undangan/ }).click()

  expect(mocks.toastWarning).toHaveBeenCalled()
})
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npm test -- src/features/master/customer-accounts`
Expected: FAIL karena berkas belum ada.

- [ ] **Step 3: Ekstrak panel**

Pindahkan dari `customer-section.tsx` ke `customer-accounts.tsx`: state `accountForm`, mutasi `addAccount`/`toggleAccount`, kolom tabel, form tambah, dan `EditCustomerAccountDialog`. Panel menerima `accounts` dari detail customer. `onChanged` memanggil invalidasi query di induk.

- [ ] **Step 4: Implementasikan form undangan**

Kolom: Nama, Email, No. HP; tombol **Kirim undangan** (`createCustomerAccount`). Pada sukses:

- bila `invitationSent` true → toast `master.customers.invitationSent`;
- bila false → toast peringatan `master.customers.invitationFailed`;
- kosongkan form, `onChanged()`.

Validasi: nama minimal 2, email valid; tidak ada kolom kata sandi.

- [ ] **Step 5: Implementasikan status dan aksi**

Kolom status memakai `Badge`:

- `hasPassword && isActive` → `master.customers.accountActive` (hijau),
- `hasPassword && !isActive` → `master.customers.accountInactive` (abu-abu),
- `!hasPassword` → `master.customers.accountPending` (kuning).

Aksi:

- `!hasPassword` → tombol **Kirim ulang undangan** memanggil `resendCustomerInvitation`;
- `hasPassword` → tombol **Kirim tautan reset** memanggil `sendCustomerPasswordReset`;
- **Jangan tampilkan tombol kirim untuk akun nonaktif** (`!isActive`); server menolaknya dengan `ACCOUNT_INACTIVE`, dan menampilkan tombol yang pasti gagal hanya membingungkan. Aktifkan dulu lewat dialog Ubah.
- tombol Kirim mati selama mutasi; galat `INVITE_COOLDOWN` memakai toast `master.customers.cooldown` (baca `apiErrorCode`).

- [ ] **Step 6: Ubah dialog Ubah**

Hapus kolom kata sandi. Sisakan Nama, Email, No. HP, Aktif. Bila email berubah dan `!account.hasPassword`, tampilkan `master.customers.emailChangedPending` setelah simpan. `onSaved()` memanggil `onChanged`.

- [ ] **Step 7: Rapatkan induk**

Di `customer-section.tsx`, ganti blok akun dengan:

```tsx
<CustomerAccountsPanel
  customerId={customer.id}
  accounts={detail.data?.users ?? []}
  onChanged={refresh}
/>
```

Hapus state/mutasi/kolom akun yang sudah pindah beserta impor yang tidak terpakai.

- [ ] **Step 8: Jalankan tes**

Run: `npm test -- src/features/master/customer-accounts`
Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add src/features/master
git commit -m "feat: manage customer invitations from master data"
```

---

### Task 13: Form kata sandi lain memakai daftar syarat

**Files:**
- Modify: `src/features/account/form.ts:10-53`
- Modify: `src/features/account/password-section.tsx`
- Modify: `src/features/users/create-user-dialog.tsx:77-80`, `144-155`
- Modify: `src/features/users/edit-user-dialog.tsx:114-118`, `204-220`
- Test: `src/features/account/form.test.ts`, `src/features/users/create-user-dialog.test.tsx`

**Interfaces:**
- `passwordProblem` mengganti `'short'` dengan `'weak'` dan memakai `isStrongPassword`.
- Semua form menampilkan `<PasswordRequirements value={next} />` dan memakai `PasswordInput`.

- [ ] **Step 1: Perbarui tes form akun**

Ganti kasus `'short'` menjadi:

```ts
expect(passwordProblem({ current: 'lama', next: 'Rahasia123', repeat: 'Rahasia123' })).toBe('weak')
expect(passwordProblem({ current: 'lama', next: 'Rahasia123!', repeat: 'Rahasia123!' })).toBeNull()
```

- [ ] **Step 2: Jalankan untuk memastikan gagal**

Run: `npm test -- src/features/account/form.test.ts`
Expected: FAIL karena tipe `'weak'` belum ada.

- [ ] **Step 3: Ubah form akun dan komponennya**

- impor `isStrongPassword`, `PASSWORD_MIN_LENGTH` dari `@/lib/password`;
- `PasswordProblem = 'currentMissing' | 'weak' | 'same' | 'mismatch'`;
- `passwordProblem` memakai `!isStrongPassword(next)` → `'weak'`;
- `password-section.tsx` memetakan `weak` ke `account.password.weak`, menampilkan `<PasswordRequirements value={next} />` di bawah kolom baru.
- Ganti label "Password" menjadi "Kata sandi" bila belum konsisten (kamus account sudah memakai "Kata sandi").

- [ ] **Step 4: Ubah dialog staf**

`create-user-dialog.tsx`:
- ganti `<Input type='password'>` dengan `<PasswordInput>` + `<PasswordRequirements value={form.password} />`;
- `valid` memakai `isStrongPassword(form.password)`;
- placeholder memakai `users.passwordPlaceholder` baru.

`edit-user-dialog.tsx`:
- validasi `form.password === '' || isStrongPassword(form.password)`;
- tampilkan syarat hanya saat `form.password !== ''`;
- gunakan `PasswordInput`.

- [ ] **Step 5: Tulis tes dialog staf**

```tsx
it('menonaktifkan simpan sampai kata sandi kuat', async () => {
  const screen = await render(<CreateUserDialog open onOpenChange={() => {}} />)
  await screen.getByLabelText(/Nama/).fill('Staf Baru')
  await screen.getByLabelText(/Email/).fill('staf@test.local')
  await screen.getByLabelText(/Kata sandi awal/).fill('rahasiaku')
  await expect.element(screen.getByRole('button', { name: /Simpan/ })).toBeDisabled()
  await screen.getByLabelText(/Kata sandi awal/).fill('Rahasia123!')
  await expect.element(screen.getByRole('button', { name: /Simpan/ })).toBeEnabled()
})
```

- [ ] **Step 6: Jalankan tes**

Run: `npm test -- src/features/account/form.test.ts`
Run: `npm test -- src/features/users/create-user-dialog`
Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/features/account src/features/users
git commit -m "feat: show password requirements in all password forms"
```

---

### Task 14: Dokumentasi, verifikasi penuh, dan pemeriksaan manual

**Files:**
- Modify: `README.md` (bagian deploy/konfigurasi)
- Modify: `docs/rencana-akun-customer-undangan.md` bila ada keputusan implementasi yang berubah
- No test file; memakai seluruh suite.

**Interfaces:**
- Tidak ada API baru.

- [ ] **Step 1: Dokumentasikan Resend**

Di `README.md`, tambahkan bagian **Email (Resend)** berisi:

1. buat akun Resend gratis;
2. verifikasi domain (SPF + DKIM);
3. isi `RESEND_API_KEY`, `MAIL_FROM`, opsional `MAIL_REPLY_TO`;
4. pastikan `PUBLIC_APP_URL` adalah URL publik;
5. tanpa kunci di dev, tautan tercetak di log API dengan awalan `[mail]`.

- [ ] **Step 2: Jalankan seluruh pemeriksaan statis**

Run: `npm run typecheck`
Run: `npm run lint`
Run: `npm run build`
Expected: tidak ada galat. `build` sekaligus memastikan `routeTree.gen.ts` sudah memuat dua rute baru.

- [ ] **Step 3: Jalankan seluruh tes**

Run: `npm run test:api`
Run: `npm test`
Expected: PASS.

Bila tes browser gagal dengan `EACCES: permission denied ::1:<port>`, ikuti Constraint #47: cek `netsh interface ipv4 show excludedportrange protocol=tcp`, lalu jalankan Vitest dengan konfigurasi sementara yang menetapkan `test.browser.api = { host: '127.0.0.1', port: <di atas rentang> }`.

- [ ] **Step 4: Pemeriksaan manual dengan mode log**

Jalankan `npm run dev`, lalu:

1. Admin membuat akun customer baru → status **Menunggu aktivasi**; log API memuat `[mail]` dengan tautan.
2. Buka tautan; kata sandi `lemah` ditolak dengan daftar syarat; `Rahasia123!` diterima dan diarahkan ke halaman masuk dengan email terisi.
3. Masuk berhasil; buka tautan yang sama lagi → ditolak karena sudah dipakai.
4. Lupa kata sandi akun itu → email reset di log; tautan berlaku 1 jam; kata sandi baru bisa dipakai masuk.
5. Lupa kata sandi untuk `gate@test.local` dan email acak → pesan generik, tidak ada `[mail]` baru.
6. Kirim ulang undangan dua kali cepat → yang kedua 429; setelah 60 detik tautan lama mati dan tautan baru berlaku.
7. Nonaktifkan akun → tautannya ditolak; aktifkan lagi dan kirim ulang → berhasil.
8. Ubah email akun pending → tautan lama ditolak; kirim ulang ke email baru → berhasil.

- [ ] **Step 5: Commit**

```bash
git add README.md docs/rencana-akun-customer-undangan.md
git commit -m "docs: explain email invitation setup"
```

---

## Catatan Eksekusi

- Jangan menjalankan tes API dengan database dev. `server/vitest.config.mts` sudah menunjuk `warehouse_tsb_test`; biarkan begitu.
- Jangan mengedit migrasi yang sudah diterapkan; perbaikan skema baru selalu lewat migrasi baru (Constraint #37).
- Bila `prisma migrate deploy` mengatakan "up to date", periksa `information_schema.columns` untuk `users.password_hash` dan tabel `password_tokens` sebelum menganggap migrasi berhasil.
- Kata sandi uji lama yang lemah akan gagal setelah Task 9; perbarui nilainya, jangan melemahkan kebijakan.
