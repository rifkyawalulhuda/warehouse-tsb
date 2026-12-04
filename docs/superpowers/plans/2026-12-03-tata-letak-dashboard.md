# Tata Letak Dashboard yang Bisa Diatur — Rencana Pelaksanaan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tiap akun bisa mengurutkan dan menyembunyikan kartu dashboard-nya sendiri, tersimpan di akun sehingga sama di semua perangkat.

**Architecture:** Satu tabel `user_dashboard_layouts` (satu baris per akun per dashboard) menyimpan `card_order` dan `hidden` sebagai `text[]`. Server hanya memvalidasi bentuk dan konsistensi, bukan daftar kunci kartu — daftar kunci milik klien. Klien menormalkan susunan tersimpan terhadap kartu yang benar-benar ada di kode, lalu merender lewat satu hook `useDashboardLayout` dan satu panel `LayoutSheet` yang dipakai kedua dashboard.

**Tech Stack:** Prisma + PostgreSQL, Express + Zod, React 19 + TanStack Query, shadcn Sheet/Switch, Vitest (server: supertest; klien: vitest-browser-react).

**Spec:** `docs/superpowers/specs/2026-12-03-tata-letak-dashboard-design.md`

## Global Constraints

- Berlaku untuk `CUSTOMER` di `/home` dan `ADMIN` di `/dashboard` saja. `GATE_OFFICER` dan `CHECKER` tidak punya dashboard berkartu.
- Identitas selalu dari sesi (`req.user.id`). Tidak ada parameter id pengguna di jalur mana pun.
- `cardOrder` menyimpan **semua** kartu, termasuk yang disembunyikan; `hidden ⊆ cardOrder`.
- Server **tidak** memegang daftar kunci kartu. Hanya pola `^[a-z][a-z0-9-]*$`, maksimum 40 entri, tanpa duplikat.
- `GET /api/account/layouts` membalas `{ data: DashboardLayout[] }` (array langsung di dalam envelope), mengikuti `fetchInfoItems` — bukan `{ data: { layouts } }` seperti di rancangan. Satu pembungkus lebih sedikit, informasi sama.
- Preferensi **tidak pernah** menggagalkan dashboard: gagal muat → susunan bawaan, tanpa blok galat.
- Semua teks antarmuka lewat `useT()`; kunci ditambahkan ke `id` **dan** `en`.
- Migrasi baru; jangan menyunting migrasi yang sudah diterapkan (batasan #37 di memori proyek).
- Hentikan dev server sebelum `prisma generate` (batasan #29).
- Tes server dijalankan dari akar repo: `npx vitest run --config server/vitest.config.mts server/test/<file>`.
- Tes klien butuh konfigurasi sementara (batasan #47): merge `vite.config.ts` dengan `test.browser.api = { host: '127.0.0.1', port: 50080 }`, jalankan `npx vitest run --config <file> --browser.headless`, lalu hapus.

## Review Focus

Hal-hal yang rancangan tidak sebut eksplisit tetapi akan menggigit pemakai:

1. **Susunan dari versi lain.** Baris tersimpan memuat kunci yang tidak dikenal kode sekarang → kunci itu dibuang, semua kartu yang dikenal tetap tampil. (Task 3)
2. **Baris rusak hasil sunting manual.** `cardOrder` kosong, atau `hidden` memuat kunci di luar `cardOrder` → jatuh ke susunan bawaan, tidak kosong, tidak galat. (Task 3)
3. **Dua tab menyimpan bersamaan.** Yang terakhir menang; tab lain menyusul saat jendela kembali fokus. (Task 4)
4. **Kartu yang disembunyikan tidak boleh tetap bekerja.** Kartu tersembunyi tidak dirender sama sekali, jadi query miliknya tidak berjalan. (Task 6)
5. **Gagal memuat preferensi.** Dashboard tetap berguna dengan susunan bawaan; panel tetap bisa dibuka dan menyimpan dicoba lagi. (Task 4)
6. **Semua kartu disembunyikan.** Muncul satu baris penjelasan dengan jalan kembali, bukan halaman kosong. (Task 4)

---

### Task 1: Skema + migrasi

**Files:**
- Modify: `server/prisma/schema.prisma` (model `User`; tambah model + enum di akhir berkas)
- Create: `server/prisma/migrations/20261203120000_add_user_dashboard_layouts/migration.sql`
- Modify: `server/test/helpers.ts:18-40` (daftar `TRUNCATE`)
- Test: `server/test/account-layouts.test.ts`

**Interfaces:**
- Produces: tabel `user_dashboard_layouts` dengan kolom `user_id uuid`, `surface "DashboardSurface"`, `card_order text[]`, `hidden text[]`, `created_at`, `updated_at`; primary key `(user_id, surface)`; FK ke `users(id)` `ON DELETE CASCADE`. Enum `DashboardSurface` bernilai `CUSTOMER_HOME`, `STAFF_DASHBOARD`. Prisma client mengekspos `prisma.userDashboardLayout`.

- [ ] **Step 1: Tulis tes skema yang gagal**

Di `server/test/account-layouts.test.ts`, tulis kerangka tes yang hanya memeriksa bentuk tabel — perilaku endpoint menyusul di Task 2:

```ts
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { resetDatabase, seedBase } from './helpers'

const prisma = new PrismaClient()

beforeEach(async () => {
  await resetDatabase(prisma)
  await seedBase(prisma)
})

afterAll(async () => {
  await prisma.$disconnect()
})

describe('skema tata letak dashboard', () => {
  it('menyimpan satu baris per akun per dashboard', async () => {
    const user = await prisma.user.findFirstOrThrow({ where: { role: 'CUSTOMER' } })

    await prisma.userDashboardLayout.create({
      data: {
        userId: user.id,
        surface: 'CUSTOMER_HOME',
        cardOrder: ['info', 'onsite'],
        hidden: ['onsite'],
      },
    })

    await expect(
      prisma.userDashboardLayout.create({
        data: { userId: user.id, surface: 'CUSTOMER_HOME', cardOrder: [], hidden: [] },
      })
    ).rejects.toThrow()

    const row = await prisma.userDashboardLayout.findUniqueOrThrow({
      where: { userId_surface: { userId: user.id, surface: 'CUSTOMER_HOME' } },
    })
    expect(row.cardOrder).toEqual(['info', 'onsite'])
    expect(row.hidden).toEqual(['onsite'])
  })
})
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `npx vitest run --config server/vitest.config.mts server/test/account-layouts.test.ts`
Expected: FAIL — `prisma.userDashboardLayout` tidak ada (TypeScript/`undefined`).

- [ ] **Step 3: Tambah model dan enum ke skema**

Di akhir `server/prisma/schema.prisma`:

```prisma
enum DashboardSurface {
  CUSTOMER_HOME
  STAFF_DASHBOARD
}

/// Susunan kartu dashboard milik satu akun. Tanpa baris = susunan bawaan.
/// `card_order` memuat SEMUA kartu (termasuk yang disembunyikan) supaya kartu
/// yang dimunculkan lagi kembali ke tempat semula; `hidden` adalah himpunan
/// bagian dari `card_order`.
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

Di model `User`, tambahkan relasi balik:

```prisma
  dashboardLayouts UserDashboardLayout[]
```

- [ ] **Step 4: Buat migrasi**

Run: `cd server; npx prisma migrate dev --name add_user_dashboard_layouts --create-only`
Lalu isi `migration.sql` yang dihasilkan dan periksa: `updated_at` harus `NOT NULL DEFAULT CURRENT_TIMESTAMP` (sepadan dengan `@default(now())` di model — jangan ulangi selisih yang ditemukan di fitur Papan Informasi).

Terapkan: `npx prisma migrate deploy` dari `server/`, lalu `npx prisma generate` (hentikan `npm run dev:api` dulu).

Verifikasi kolom benar-benar ada, jangan percaya exit code (batasan #37):
`psql ... -c "select column_name from information_schema.columns where table_name='user_dashboard_layouts'"`.

- [ ] **Step 5: Daftarkan tabel di pembersih tes**

Di `server/test/helpers.ts`, tambahkan `user_dashboard_layouts,` di baris **pertama** daftar `TRUNCATE` (sebelum `users`), karena ia mereferensikan `users`.

- [ ] **Step 6: Jalankan tes, pastikan lolos**

Run: `npx vitest run --config server/vitest.config.mts server/test/account-layouts.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add server/prisma server/test/helpers.ts server/test/account-layouts.test.ts
git commit -m "feat(layout): add user dashboard layout schema"
```

---

### Task 2: Endpoint `GET`/`PUT /api/account/layouts`

**Files:**
- Create: `server/src/modules/account/layouts.ts`
- Modify: `server/src/modules/account/routes.ts` (impor + `accountRouter.use(layoutsRouter)`)
- Test: `server/test/account-layouts.test.ts`

**Interfaces:**
- Consumes: `prisma.userDashboardLayout` (Task 1), `requireAuth` yang sudah dipasang di `accountRouter`.
- Produces: `layoutsRouter: Router` dengan `GET /layouts` dan `PUT /layouts/:surface`. Bentuk baris: `{ surface: 'CUSTOMER_HOME' | 'STAFF_DASHBOARD', cardOrder: string[], hidden: string[], updatedAt: string }`.

- [ ] **Step 1: Tulis tes yang gagal**

Tambahkan ke `server/test/account-layouts.test.ts` (impor `request`, `createApp`, `loginCookie` dari `./helpers`):

```ts
const app = createApp()

describe('tata letak dashboard', () => {
  it('mengembalikan daftar kosong sebelum akun pernah menyimpan', async () => {
    const cookie = await loginCookie(app, 'customer1@test.local')
    const response = await request(app).get('/api/account/layouts').set('Cookie', cookie)
    expect(response.status).toBe(200)
    expect(response.body.data).toEqual([])
  })

  it('menyimpan lalu mengembalikan nilai yang sama, dan menimpa bukan menambah', async () => {
    const cookie = await loginCookie(app, 'customer1@test.local')
    const body = { cardOrder: ['info', 'onsite', 'metrics'], hidden: ['metrics'] }

    const saved = await request(app)
      .put('/api/account/layouts/CUSTOMER_HOME')
      .set('Cookie', cookie)
      .send(body)
    expect(saved.status).toBe(200)
    expect(saved.body.data).toMatchObject(body)

    await request(app)
      .put('/api/account/layouts/CUSTOMER_HOME')
      .set('Cookie', cookie)
      .send({ cardOrder: ['trend', 'info'], hidden: [] })

    const list = await request(app).get('/api/account/layouts').set('Cookie', cookie)
    expect(list.body.data).toHaveLength(1)
    expect(list.body.data[0].cardOrder).toEqual(['trend', 'info'])
    expect(await prisma.userDashboardLayout.count()).toBe(1)
  })

  it('menolak hidden yang tidak ada di cardOrder, duplikat, dan kunci berkarakter aneh', async () => {
    const cookie = await loginCookie(app, 'customer1@test.local')
    const cases = [
      { cardOrder: ['info'], hidden: ['onsite'] },
      { cardOrder: ['info', 'info'], hidden: [] },
      { cardOrder: ['Info'], hidden: [] },
      { cardOrder: [], hidden: [] },
      { cardOrder: Array.from({ length: 41 }, (_, i) => `k${i}`), hidden: [] },
    ]
    for (const body of cases) {
      const response = await request(app)
        .put('/api/account/layouts/CUSTOMER_HOME')
        .set('Cookie', cookie)
        .send(body)
      expect(response.status, JSON.stringify(body)).toBe(400)
    }
    expect(await prisma.userDashboardLayout.count()).toBe(0)
  })

  it('menolak dashboard yang bukan milik peran pemanggil', async () => {
    const customer = await loginCookie(app, 'customer1@test.local')
    const admin = await loginCookie(app, 'admin@test.local')

    expect(
      (await request(app).put('/api/account/layouts/STAFF_DASHBOARD').set('Cookie', customer).send({ cardOrder: ['kpi'], hidden: [] })).status
    ).toBe(403)
    expect(
      (await request(app).put('/api/account/layouts/CUSTOMER_HOME').set('Cookie', admin).send({ cardOrder: ['info'], hidden: [] })).status
    ).toBe(403)
    expect(
      (await request(app).put('/api/account/layouts/UNKNOWN').set('Cookie', admin).send({ cardOrder: ['kpi'], hidden: [] })).status
    ).toBe(400)
  })

  it('peran tanpa dashboard mendapat daftar kosong dan tidak bisa menyimpan', async () => {
    const gate = await loginCookie(app, 'gate@test.local')
    const list = await request(app).get('/api/account/layouts').set('Cookie', gate)
    expect(list.status).toBe(200)
    expect(list.body.data).toEqual([])
    expect(
      (await request(app).put('/api/account/layouts/CUSTOMER_HOME').set('Cookie', gate).send({ cardOrder: ['info'], hidden: [] })).status
    ).toBe(403)
  })

  it('hanya membaca dan menulis milik akun sendiri', async () => {
    const one = await loginCookie(app, 'customer1@test.local')
    const two = await loginCookie(app, 'customer2@test.local')

    await request(app).put('/api/account/layouts/CUSTOMER_HOME').set('Cookie', one).send({ cardOrder: ['info', 'trend'], hidden: [] })

    const other = await request(app).get('/api/account/layouts').set('Cookie', two)
    expect(other.body.data).toEqual([])

    await request(app).put('/api/account/layouts/CUSTOMER_HOME').set('Cookie', two).send({ cardOrder: ['metrics'], hidden: [] })
    const mine = await request(app).get('/api/account/layouts').set('Cookie', one)
    expect(mine.body.data[0].cardOrder).toEqual(['info', 'trend'])
    expect(await prisma.userDashboardLayout.count()).toBe(2)
  })

  it('menolak permintaan tanpa sesi', async () => {
    expect((await request(app).get('/api/account/layouts')).status).toBe(401)
  })

  it('menghapus baris susunan saat akunnya dihapus', async () => {
    const cookie = await loginCookie(app, 'customer1@test.local')
    await request(app).put('/api/account/layouts/CUSTOMER_HOME').set('Cookie', cookie).send({ cardOrder: ['info'], hidden: [] })
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'customer1@test.local' } })

    await prisma.user.delete({ where: { id: user.id } })

    expect(await prisma.userDashboardLayout.count()).toBe(0)
  })
})
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `npx vitest run --config server/vitest.config.mts server/test/account-layouts.test.ts`
Expected: FAIL — 404 pada `/api/account/layouts`.

- [ ] **Step 3: Tulis `layouts.ts`**

`server/src/modules/account/layouts.ts` — pola validasi mengikuti `routes.ts` (`parse` + `badRequest`):

```ts
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { parse } from '../../lib/validate'
import { badRequest, forbidden } from '../../lib/http-error'
import type { DashboardSurface, Role } from '@prisma/client'

/**
 * Susunan kartu dashboard milik akun sendiri.
 *
 * Server sengaja TIDAK memegang daftar kunci kartu: daftar itu milik klien,
 * yang tahu kartu mana yang ada di versinya. Kalau server ikut memegangnya,
 * setiap kartu baru menuntut dua tempat diubah dan versi lama akan menolak
 * susunan versi baru. Yang dijaga di sini hanya bentuk dan konsistensi.
 */
export const layoutsRouter = Router()

const SURFACES = ['CUSTOMER_HOME', 'STAFF_DASHBOARD'] as const

/** Satu peran hanya boleh menyentuh dashboard-nya sendiri. */
const SURFACE_FOR_ROLE: Partial<Record<Role, DashboardSurface>> = {
  CUSTOMER: 'CUSTOMER_HOME',
  ADMIN: 'STAFF_DASHBOARD',
}

const keySchema = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z][a-z0-9-]*$/, 'Kunci kartu hanya huruf kecil, angka, dan tanda hubung')

const layoutSchema = z
  .object({
    cardOrder: z.array(keySchema).min(1, 'Susunan minimal satu kartu').max(40, 'Susunan maksimal 40 kartu'),
    hidden: z.array(keySchema).max(40, 'Maksimal 40 kartu disembunyikan').default([]),
  })
  .refine((body) => new Set(body.cardOrder).size === body.cardOrder.length, {
    message: 'Susunan tidak boleh memuat kartu yang sama dua kali',
  })
  .refine((body) => new Set(body.hidden).size === body.hidden.length, {
    message: 'Kartu yang disembunyikan tidak boleh sama dua kali',
  })
  .refine((body) => body.hidden.every((key) => body.cardOrder.includes(key)), {
    message: 'Kartu yang disembunyikan harus ada di susunan',
  })

function parseSurface(raw: string): DashboardSurface {
  if (!(SURFACES as readonly string[]).includes(raw)) {
    throw badRequest('LAYOUT_SURFACE_UNKNOWN', 'Dashboard tidak dikenal')
  }
  return raw as DashboardSurface
}

function rowPayload(row: {
  surface: DashboardSurface
  cardOrder: string[]
  hidden: string[]
  updatedAt: Date
}) {
  return {
    surface: row.surface,
    cardOrder: row.cardOrder,
    hidden: row.hidden,
    updatedAt: row.updatedAt.toISOString(),
  }
}

layoutsRouter.get('/layouts', async (req, res, next) => {
  try {
    const surface = SURFACE_FOR_ROLE[req.user!.role]
    if (!surface) {
      res.json({ data: [] })
      return
    }
    const rows = await prisma.userDashboardLayout.findMany({
      where: { userId: req.user!.id, surface },
      orderBy: { surface: 'asc' },
    })
    res.json({ data: rows.map(rowPayload) })
  } catch (error) {
    next(error)
  }
})

layoutsRouter.put('/layouts/:surface', async (req, res, next) => {
  try {
    const surface = parseSurface(req.params.surface)
    if (SURFACE_FOR_ROLE[req.user!.role] !== surface) {
      throw forbidden('Dashboard ini bukan milik peran Anda')
    }
    const body = parse(layoutSchema, req.body, 'Susunan dashboard')
    const userId = req.user!.id

    const row = await prisma.userDashboardLayout.upsert({
      where: { userId_surface: { userId, surface } },
      create: { userId, surface, cardOrder: body.cardOrder, hidden: body.hidden },
      update: { cardOrder: body.cardOrder, hidden: body.hidden },
    })

    res.json({ data: rowPayload(row) })
  } catch (error) {
    next(error)
  }
})
```

Catatan untuk pelaksana: `badRequest(code, message, details)` di `server/src/lib/http-error.ts` **tidak** menerima status — untuk 403 pakai `forbidden(message)` yang sudah diimpor di atas. Jangan mengubah tanda tangan helper bersama.

- [ ] **Step 4: Pasang router**

Di `server/src/modules/account/routes.ts`: `import { layoutsRouter } from './layouts'` dan `accountRouter.use(layoutsRouter)` tepat setelah `accountRouter.use(requireAuth)`.

- [ ] **Step 5: Jalankan tes, pastikan lolos**

Run: `npx vitest run --config server/vitest.config.mts server/test/account-layouts.test.ts`
Expected: PASS (7 tes).

Lalu `npx tsc -p server --noEmit` — bersih.

- [ ] **Step 6: Commit**

```bash
git add server/src/modules/account server/test/account-layouts.test.ts
git commit -m "feat(layout): add account layout endpoints"
```

---

### Task 3: Tipe klien, endpoint, dan fungsi susunan

**Files:**
- Modify: `src/lib/api/types.ts` (tambah tipe)
- Modify: `src/lib/api/endpoints.ts` (tambah dua fungsi di dekat `fetchAccount`)
- Create: `src/features/dashboard-layout/model.ts`
- Test: `src/features/dashboard-layout/model.test.ts`

**Interfaces:**
- Produces:
  - `type DashboardSurface = 'CUSTOMER_HOME' | 'STAFF_DASHBOARD'`
  - `type DashboardLayout = { surface: DashboardSurface; cardOrder: string[]; hidden: string[]; updatedAt: string }`
  - `fetchDashboardLayouts(): Promise<DashboardLayout[]>`
  - `saveDashboardLayout(surface: DashboardSurface, body: { cardOrder: string[]; hidden: string[] }): Promise<DashboardLayout>`
  - `type DashboardCardMeta = { key: string; labelKey: MessageKey }`
  - `type LayoutState = { order: string[]; hidden: string[] }`
  - `normalizeLayout(saved: Pick<DashboardLayout, 'cardOrder' | 'hidden'> | null | undefined, known: string[]): LayoutState`
  - `moveCard(order: string[], key: string, delta: -1 | 1): string[]`
  - `toggleHidden(hidden: string[], key: string): string[]`
  - `defaultLayout(known: string[]): LayoutState`

- [ ] **Step 1: Tulis tes model yang gagal**

`src/features/dashboard-layout/model.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { defaultLayout, moveCard, normalizeLayout, toggleHidden } from './model'

const KNOWN = ['info', 'onsite', 'metrics', 'trend']

describe('normalizeLayout', () => {
  it('memakai susunan bawaan saat belum ada simpanan', () => {
    expect(normalizeLayout(null, KNOWN)).toEqual({ order: KNOWN, hidden: [] })
    expect(normalizeLayout(undefined, KNOWN)).toEqual({ order: KNOWN, hidden: [] })
  })

  it('membuang kunci yang tidak dikenal kode sekarang', () => {
    const saved = { cardOrder: ['trend', 'kartu-lama', 'info'], hidden: ['kartu-lama'] }
    expect(normalizeLayout(saved, KNOWN)).toEqual({
      order: ['trend', 'info', 'onsite', 'metrics'],
      hidden: [],
    })
  })

  it('membuang duplikat, menyisakan kemunculan pertama', () => {
    const saved = { cardOrder: ['trend', 'trend', 'info'], hidden: [] }
    expect(normalizeLayout(saved, KNOWN).order).toEqual(['trend', 'info', 'onsite', 'metrics'])
  })

  it('menaruh kartu baru di akhir, menurut urutan bawaan', () => {
    const saved = { cardOrder: ['trend'], hidden: [] }
    expect(normalizeLayout(saved, KNOWN).order).toEqual(['trend', 'info', 'onsite', 'metrics'])
  })

  it('jatuh ke bawaan saat simpanan kosong atau rusak', () => {
    expect(normalizeLayout({ cardOrder: [], hidden: [] }, KNOWN)).toEqual({ order: KNOWN, hidden: [] })
    expect(
      normalizeLayout({ cardOrder: [], hidden: ['info'] } as never, KNOWN)
    ).toEqual({ order: KNOWN, hidden: [] })
  })

  it('menyaring hidden ke kunci yang tersisa', () => {
    const saved = { cardOrder: ['info', 'onsite'], hidden: ['onsite', 'hilang'] }
    expect(normalizeLayout(saved, KNOWN)).toEqual({
      order: ['info', 'onsite', 'metrics', 'trend'],
      hidden: ['onsite'],
    })
  })
})

describe('moveCard', () => {
  it('menukar dengan tetangga', () => {
    expect(moveCard(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(moveCard(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b'])
  })

  it('tidak melakukan apa-apa di batas', () => {
    expect(moveCard(['a', 'b'], 'a', -1)).toEqual(['a', 'b'])
    expect(moveCard(['a', 'b'], 'b', 1)).toEqual(['a', 'b'])
  })

  it('mengembalikan salinan baru, bukan array yang sama', () => {
    const order = ['a', 'b']
    expect(moveCard(order, 'a', -1)).not.toBe(order)
  })
})

describe('toggleHidden', () => {
  it('menambah dan membuang', () => {
    expect(toggleHidden([], 'info')).toEqual(['info'])
    expect(toggleHidden(['info', 'trend'], 'info')).toEqual(['trend'])
  })
})

describe('defaultLayout', () => {
  it('semua tampil dalam urutan yang diberikan', () => {
    expect(defaultLayout(KNOWN)).toEqual({ order: KNOWN, hidden: [] })
  })
})
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `npx vitest run --config <config-sementara> --browser.headless src/features/dashboard-layout/model.test.ts`
Expected: FAIL — `./model` tidak ada.

- [ ] **Step 3: Tulis tipe dan endpoint**

Di `src/lib/api/types.ts`:

```ts
export type DashboardSurface = 'CUSTOMER_HOME' | 'STAFF_DASHBOARD'

/** Susunan kartu dashboard milik akun sendiri. Tanpa baris = susunan bawaan. */
export type DashboardLayout = {
  surface: DashboardSurface
  cardOrder: string[]
  hidden: string[]
  updatedAt: string
}
```

Di `src/lib/api/endpoints.ts`, dekat `fetchAccount`:

```ts
/** Susunan kartu milik akun ini. Daftar kosong = belum pernah menyimpan. */
export function fetchDashboardLayouts() {
  return getData<DashboardLayout[]>('/account/layouts')
}

/** `cardOrder` harus lengkap, termasuk kartu yang disembunyikan. */
export function saveDashboardLayout(
  surface: DashboardSurface,
  body: { cardOrder: string[]; hidden: string[] }
) {
  return putData<DashboardLayout>(`/account/layouts/${surface}`, body)
}
```

Tambahkan `DashboardLayout`, `DashboardSurface` ke daftar impor tipe di berkas itu.

- [ ] **Step 4: Tulis `model.ts`**

`src/features/dashboard-layout/model.ts` — fungsi murni, tanpa React:

```ts
import type { MessageKey } from '@/lib/i18n'
import type { DashboardLayout } from '@/lib/api/types'

/** Kartu yang dikenal versi klien ini. `key` stabil; mengganti nama komponen tidak mengubahnya. */
export type DashboardCardMeta = { key: string; labelKey: MessageKey }

export type LayoutState = { order: string[]; hidden: string[] }

export function defaultLayout(known: string[]): LayoutState {
  return { order: [...known], hidden: [] }
}

/**
 * Menyesuaikan susunan tersimpan dengan kartu yang benar-benar ada.
 *
 * Tiga hal yang dijaga: kunci asing dibuang (kartu lama yang sudah dihapus),
 * duplikat dibuang, dan kartu yang belum ada di simpanan ditaruh di akhir —
 * supaya kartu baru dari versi berikutnya tidak pernah tak terlihat hanya
 * karena pemiliknya pernah menyimpan susunan.
 */
export function normalizeLayout(
  saved: Pick<DashboardLayout, 'cardOrder' | 'hidden'> | null | undefined,
  known: string[]
): LayoutState {
  if (!saved || saved.cardOrder.length === 0) return defaultLayout(known)

  const knownSet = new Set(known)
  const order: string[] = []
  for (const key of saved.cardOrder) {
    if (knownSet.has(key) && !order.includes(key)) order.push(key)
  }
  for (const key of known) {
    if (!order.includes(key)) order.push(key)
  }

  const hidden = (saved.hidden ?? []).filter(
    (key) => knownSet.has(key) && order.includes(key)
  )
  return { order, hidden: [...new Set(hidden)] }
}

export function moveCard(order: string[], key: string, delta: -1 | 1): string[] {
  const index = order.indexOf(key)
  const target = index + delta
  if (index < 0 || target < 0 || target >= order.length) return [...order]
  const next = [...order]
  next[index] = order[target]
  next[target] = order[index]
  return next
}

export function toggleHidden(hidden: string[], key: string): string[] {
  return hidden.includes(key)
    ? hidden.filter((item) => item !== key)
    : [...hidden, key]
}
```

- [ ] **Step 5: Jalankan tes, pastikan lolos**

Run: `npx vitest run --config <config-sementara> --browser.headless src/features/dashboard-layout/model.test.ts`
Expected: PASS (11 tes). `npx tsc -p tsconfig.app.json --noEmit` bersih.

- [ ] **Step 6: Commit**

```bash
git add src/lib/api/types.ts src/lib/api/endpoints.ts src/features/dashboard-layout
git commit -m "feat(layout): client layout model and endpoints"
```

---

### Task 4: Hook + panel "Atur tampilan"

**Files:**
- Create: `src/features/dashboard-layout/use-dashboard-layout.ts`
- Create: `src/features/dashboard-layout/components/layout-sheet.tsx`
- Create: `src/features/dashboard-layout/components/empty-layout-notice.tsx`
- Create: `src/features/dashboard-layout/index.ts`
- Create: `src/lib/i18n/messages/id/dashboard-layout.ts`
- Create: `src/lib/i18n/messages/en/dashboard-layout.ts`
- Modify: `src/lib/i18n/messages/id/index.ts`, `src/lib/i18n/messages/en/index.ts`
- Test: `src/features/dashboard-layout/layout-sheet.test.tsx`

**Interfaces:**
- Consumes: `normalizeLayout`, `moveCard`, `toggleHidden`, `defaultLayout`, `DashboardCardMeta` (Task 3); `fetchDashboardLayouts`, `saveDashboardLayout` (Task 3).
- Produces:
  - `useDashboardLayout(surface: DashboardSurface, cards: DashboardCardMeta[]): { cards: DashboardCardMeta[]; all: DashboardCardMeta[]; hidden: string[]; isSaving: boolean; move: (key: string, delta: -1 | 1) => void; toggle: (key: string) => void; reset: () => void }` — `cards` hanya yang tampil, `all` semuanya terurut.
  - `<LayoutSheet open onOpenChange cards hidden isSaving onMove onToggle onReset note? />`
  - `<EmptyLayoutNotice onOpen />` — baris "Semua kartu disembunyikan" + tombol membuka panel.
  - `<LayoutTrigger onClick />` — tombol ikon `LayoutGrid` untuk `PageHeader`.

- [ ] **Step 1: Tulis tes panel yang gagal**

`src/features/dashboard-layout/layout-sheet.test.tsx` — render `LayoutSheet` langsung dengan props, tanpa jaringan:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import type { DashboardCardMeta } from './model'
import { LayoutSheet } from './components/layout-sheet'

const CARDS: DashboardCardMeta[] = [
  { key: 'info', labelKey: 'dashboardLayout.card.info' },
  { key: 'onsite', labelKey: 'dashboardLayout.card.onsite' },
  { key: 'metrics', labelKey: 'dashboardLayout.card.metrics' },
]

function setup(overrides: Partial<React.ComponentProps<typeof LayoutSheet>> = {}) {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    cards: CARDS,
    hidden: [] as string[],
    isSaving: false,
    onMove: vi.fn(),
    onToggle: vi.fn(),
    onReset: vi.fn(),
    ...overrides,
  }
  return { props, screen: render(<LayoutSheet {...props} />) }
}

describe('panel atur tampilan', () => {
  it('menampilkan setiap kartu, termasuk yang disembunyikan', async () => {
    const { screen } = setup({ hidden: ['metrics'] })
    await expect.element(screen.getByText('Papan Informasi')).toBeVisible()
    await expect.element(screen.getByText('Truk Anda di gudang')).toBeVisible()
    await expect.element(screen.getByText('Ringkasan 30 hari')).toBeVisible()
    await expect.element(screen.getByText('Disembunyikan')).toBeVisible()
  })

  it('menonaktifkan naik di kartu teratas dan turun di kartu terbawah', async () => {
    const { screen } = setup()
    await expect
      .element(screen.getByRole('button', { name: 'Naikkan Papan Informasi' }))
      .toBeDisabled()
    await expect
      .element(screen.getByRole('button', { name: 'Turunkan Ringkasan 30 hari' }))
      .toBeDisabled()
  })

  it('meneruskan pergeseran dan sakelar ke pemanggil', async () => {
    const { props, screen } = setup()
    await screen.getByRole('button', { name: 'Turunkan Papan Informasi' }).click()
    expect(props.onMove).toHaveBeenCalledWith('info', 1)
    await screen.getByRole('switch', { name: 'Sembunyikan Papan Informasi' }).click()
    expect(props.onToggle).toHaveBeenCalledWith('info')
  })

  it('menyebutkan bahwa pita tindakan tidak ikut diatur bila diberi catatan', async () => {
    const { screen } = setup({ note: 'Pita tindakan dan jadwal berikutnya selalu di atas.' })
    await expect.element(screen.getByText('Pita tindakan dan jadwal berikutnya selalu di atas.')).toBeVisible()
  })

  it('mengembalikan susunan lewat tombol kaki', async () => {
    const { props, screen } = setup()
    await screen.getByRole('button', { name: 'Kembalikan ke susunan awal' }).click()
    expect(props.onReset).toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `npx vitest run --config <config-sementara> --browser.headless src/features/dashboard-layout/layout-sheet.test.tsx`
Expected: FAIL — modul `./components/layout-sheet` tidak ada.

- [ ] **Step 3: Tambah kamus**

`src/lib/i18n/messages/id/dashboard-layout.ts`:

```ts
/**
 * Panel "Atur tampilan" — dipakai Beranda Customer dan Dashboard staf.
 * Kalimatnya menyebut akibat, bukan istilah teknis: "kartu", bukan "widget".
 */
export const dashboardLayout = {
  'dashboardLayout.open': 'Atur tampilan',
  'dashboardLayout.title': 'Atur tampilan dashboard',
  'dashboardLayout.desc': 'Geser kartu dengan tombol panah. Kartu yang dimatikan tetap tersimpan di sini.',
  'dashboardLayout.note.customer': 'Pita tindakan dan jadwal berikutnya selalu di atas.',
  'dashboardLayout.moveUp': 'Naikkan {name}',
  'dashboardLayout.moveDown': 'Turunkan {name}',
  'dashboardLayout.show': 'Tampilkan {name}',
  'dashboardLayout.hide': 'Sembunyikan {name}',
  'dashboardLayout.hiddenBadge': 'Disembunyikan',
  'dashboardLayout.reset': 'Kembalikan ke susunan awal',
  'dashboardLayout.done': 'Selesai',
  'dashboardLayout.allHidden.title': 'Semua kartu disembunyikan',
  'dashboardLayout.allHidden.desc': 'Tampilkan kembali kartu yang Anda butuhkan lewat Atur tampilan.',
  'dashboardLayout.allHidden.action': 'Buka Atur tampilan',
  'dashboardLayout.saveFailed': 'Susunan tidak tersimpan. Coba lagi.',
  'dashboardLayout.card.info': 'Papan Informasi',
  'dashboardLayout.card.onsite': 'Truk Anda di gudang',
  'dashboardLayout.card.metrics': 'Ringkasan 30 hari',
  'dashboardLayout.card.trend': 'Tren 14 hari',
  'dashboardLayout.card.kpi': 'KPI hari ini',
  'dashboardLayout.card.docks': 'Denah dock',
  'dashboardLayout.card.late': 'Antrean terlambat',
  'dashboardLayout.card.schedule': 'Jadwal hari ini',
  'dashboardLayout.card.activity': 'Aktivitas terbaru',
  'dashboardLayout.card.charts': 'Grafik kedatangan & waktu proses',
}
```

`src/lib/i18n/messages/en/dashboard-layout.ts` — terjemahan setara (`Atur tampilan` → `Customize`, `Disembunyikan` → `Hidden`, dst.), jumlah kunci **identik**. Daftarkan keduanya di `index.ts` masing-masing bahasa dengan pola yang sama seperti `customerDashboard`.

- [ ] **Step 4: Tulis panel**

`src/features/dashboard-layout/components/layout-sheet.tsx`:

- Sheet dari kanan, `sm:max-w-md`; di ponsel otomatis penuh lebar.
- Kepala: judul + deskripsi dari kamus; `note` opsional dirender sebagai satu baris `text-muted-foreground`.
- Isi: satu baris per kartu, `key={card.key}`. Baris memuat nama, `Badge` "Disembunyikan" bila tersembunyi, tombol `ChevronUp`/`ChevronDown`, dan `Switch`.
  - `aria-label` tombol: `t('dashboardLayout.moveUp', { name })` / `moveDown`.
  - `aria-label` sakelar: `hidden ? show : hide` dengan `{ name }`.
  - Tombol naik nonaktif pada `index === 0`, turun nonaktif pada `index === cards.length - 1`.
  - Baris tersembunyi diredupkan (`opacity-60`) tetapi **tetap di tempat**.
  - Karena baris memakai `key={card.key}` dan React memindahkan node yang sama, fokus bertahan pada tombol yang barusan ditekan setelah kartu bergeser. Jangan tambahkan `requestAnimationFrame` atau ref fokus.
- Kaki: tombol outline `reset` + tombol `done` (`onOpenChange(false)`). `reset` bekerja tanpa konfirmasi.

`src/features/dashboard-layout/index.ts` mengekspor `LayoutSheet`, `LayoutTrigger`, `EmptyLayoutNotice`, `useDashboardLayout`, dan tipe dari `model.ts`.

`EmptyLayoutNotice` — judul `dashboardLayout.allHidden.title`, keterangan `allHidden.desc`, tombol `allHidden.action` yang memanggil `onOpen`.

`LayoutTrigger` — tombol `variant='outline' size='icon' className='size-9'`, ikon `LayoutGrid`, `aria-label` dan `title` dari `dashboardLayout.open`.

- [ ] **Step 5: Tulis hook**

`src/features/dashboard-layout/use-dashboard-layout.ts` — impor `useMemo`, `useState` dari React; `useMutation`, `useQuery`, `useQueryClient` dari `@tanstack/react-query`; `toast` dari `sonner`; `useT` dari `@/lib/i18n`; fungsi model dan endpoint dari Task 3:

```ts
const LAYOUTS_KEY = ['account', 'layouts'] as const

export function useDashboardLayout(surface: DashboardSurface, cards: DashboardCardMeta[]) {
  const query = useQuery({ queryKey: LAYOUTS_KEY, queryFn: fetchDashboardLayouts })
  const [draft, setDraft] = useState<LayoutState | null>(null)
  const queryClient = useQueryClient()

  const known = useMemo(() => cards.map((card) => card.key), [cards])
  const saved = query.data?.find((row) => row.surface === surface) ?? null
  const effective = draft ?? normalizeLayout(saved, known)

  const mutation = useMutation({
    mutationFn: (next: LayoutState) => saveDashboardLayout(surface, next),
    onSuccess: (row) => {
      queryClient.setQueryData<DashboardLayout[]>(LAYOUTS_KEY, (rows = []) => [
        ...rows.filter((item) => item.surface !== row.surface),
        row,
      ])
    },
    onError: () => {
      setDraft(null)
      toast.error(t('dashboardLayout.saveFailed'))
    },
  })

  const apply = (next: LayoutState) => {
    setDraft(next)
    mutation.mutate(next)
  }

  return {
    cards: effective.order.filter((key) => !effective.hidden.includes(key)).map(byKey),
    all: effective.order.map(byKey),
    hidden: effective.hidden,
    isSaving: mutation.isPending,
    move: (key: string, delta: -1 | 1) => apply({ ...effective, order: moveCard(effective.order, key, delta) }),
    toggle: (key: string) => apply({ ...effective, hidden: toggleHidden(effective.hidden, key) }),
    reset: () => apply(defaultLayout(known)),
  }
}
```

`byKey` adalah `(key) => cards.find((card) => card.key === key)!` — `effective.order` selalu berisi kunci yang dikenal karena `normalizeLayout` menjaminnya.

Catatan: `toast` dari `sonner`; `useT()` dari `@/lib/i18n` — panggil `const t = useT()` di dalam hook, karena pesan gagal simpan memakai kamus. Perbarui `staleTime` **tidak** diperlukan — refetch saat jendela kembali fokus adalah perilaku bawaan TanStack Query dan itulah cara tab lain menyusul (Review Focus 3).

- [ ] **Step 6: Jalankan tes, pastikan lolos**

Run: `npx vitest run --config <config-sementara> --browser.headless src/features/dashboard-layout`
Expected: PASS (model + panel). `npx tsc -p tsconfig.app.json --noEmit` bersih.

- [ ] **Step 7: Commit**

```bash
git add src/features/dashboard-layout src/lib/i18n/messages
git commit -m "feat(layout): layout hook and customize panel"
```

---

### Task 5: Sambungkan dashboard staf

**Files:**
- Create: `src/features/dashboard/cards.tsx`
- Modify: `src/features/dashboard/dashboard-page.tsx:154-282`
- Test: `src/features/dashboard/dashboard-page.test.tsx`

**Interfaces:**
- Consumes: `useDashboardLayout`, `LayoutSheet`, `LayoutTrigger` (Task 4); `DashboardCardMeta` (Task 3).
- Produces: `STAFF_CARDS: DashboardCardMeta[]` (6 kunci: `kpi`, `docks`, `late`, `schedule`, `activity`, `charts`) dan `renderStaffCard(key: string, props): ReactNode`.

- [ ] **Step 1: Tulis tes halaman yang gagal**

`src/features/dashboard/dashboard-page.test.tsx` — tiru pola `src/features/customer-dashboard/index.test.tsx` (mock `@/lib/api/endpoints`, `@/hooks/use-realtime`, `@tanstack/react-router`). Tambahkan `fetchDashboardLayouts: vi.fn()` ke mock dan **set nilai bawaannya `mockResolvedValue([])` di `beforeEach`**, supaya tes yang sudah ada tetap memakai susunan bawaan.

```tsx
it('merender kartu sesuai susunan tersimpan, dan menyembunyikan yang dimatikan', async () => {
  fetchDashboardLayouts.mockResolvedValue([
    { surface: 'STAFF_DASHBOARD', cardOrder: ['charts', 'kpi', 'docks', 'late', 'schedule', 'activity'], hidden: ['activity'], updatedAt: '2026-12-03T00:00:00.000Z' },
  ])
  const screen = render(<DashboardPage />, { wrapper: Providers })
  await expect.element(screen.getByText('Grafik kedatangan & waktu proses')).toBeVisible()
  await expect.element(screen.getByText('Aktivitas terbaru')).not.toBeInTheDocument()
})

it('memakai susunan bawaan saat preferensi gagal dimuat, tanpa blok galat', async () => {
  fetchDashboardLayouts.mockRejectedValue(new Error('jaringan'))
  const screen = render(<DashboardPage />, { wrapper: Providers })
  await expect.element(screen.getByText('KPI hari ini')).toBeVisible()
  await expect.element(screen.getByText('Denah dock')).toBeVisible()
  await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
})
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `npx vitest run --config <config-sementara> --browser.headless src/features/dashboard/dashboard-page.test.tsx`
Expected: FAIL — tidak ada tombol Atur tampilan dan urutan tidak mengikuti simpanan.

- [ ] **Step 3: Tulis `cards.tsx`**

`src/features/dashboard/cards.tsx`:

```tsx
import type { ReactNode } from 'react'
import type { DashboardCardMeta } from '@/features/dashboard-layout'

/** Kunci stabil; mengganti nama komponen tidak boleh mengubah susunan tersimpan. */
export const STAFF_CARDS: DashboardCardMeta[] = [
  { key: 'kpi', labelKey: 'dashboardLayout.card.kpi' },
  { key: 'docks', labelKey: 'dashboardLayout.card.docks' },
  { key: 'late', labelKey: 'dashboardLayout.card.late' },
  { key: 'schedule', labelKey: 'dashboardLayout.card.schedule' },
  { key: 'activity', labelKey: 'dashboardLayout.card.activity' },
  { key: 'charts', labelKey: 'dashboardLayout.card.charts' },
]

export type StaffCardProps = {
  kpiItems: KpiItem[]
  docks: Dock[]
  lateRows: QueueRow[]
  schedule: ScheduleRow[]
  activity: ActivityItem[]
  today: KpiResponse | undefined
  week: KpiResponse | undefined
  date: string
  onAssign: () => void
}

/** Satu kartu selebar penuh per baris — itu konsekuensi "per kartu" yang disetujui. */
export function renderStaffCard(key: string, props: StaffCardProps): ReactNode {
  switch (key) {
    case 'kpi':
      return <KpiCards items={props.kpiItems} />
    case 'docks':
      return <DockGrid docks={props.docks} />
    case 'late':
      return <LateQueue rows={props.lateRows} onAssign={props.onAssign} />
    case 'schedule':
      return <ScheduleTable date={props.date} rows={props.schedule} onAssign={props.onAssign} />
    case 'activity':
      return <ActivityFeed items={props.activity} />
    case 'charts':
      return props.today ? (
        <div className='grid gap-4 xl:grid-cols-2'>
          <ArrivalChart data={props.today.arrivalsByHour} />
          <TurnaroundChart data={props.week?.byDay ?? props.today.byDay} />
        </div>
      ) : null
    default:
      return null
  }
}
```

Tipe impor disesuaikan dengan yang sudah dipakai `dashboard-page.tsx` (lihat baris 1-26 berkas itu).

- [ ] **Step 4: Ganti isi tab Ringkasan**

Di `dashboard-page.tsx`:

- `const [sheetOpen, setSheetOpen] = useState(false)` di dalam `DashboardPage` (impor `useState`, `Fragment` dari React).
- `const layout = useDashboardLayout('STAFF_DASHBOARD', STAFF_CARDS)` di dalam `DashboardPage`.
- Susun `staffProps` dari data yang sudah ada di halaman (`kpiItems`, `docks.data ?? []`, `queue.data?.late ?? []`, `schedule`, `activity.data ?? []`, `today.data`, `week.data`, `date`, `goToQueue`).
- Tambah `<LayoutTrigger onClick={() => setSheetOpen(true)} />` ke `actions` `PageHeader`, di samping tombol refresh, dan render `<LayoutSheet ... />` sebelum `</Main>` (di luar `Tabs`, supaya tidak ikut hilang saat tab berganti).
- Ganti isi `<TabsContent value='ringkasan'>` (baris 216-240) dengan:

```tsx
<TabsContent value='ringkasan' className='space-y-4'>
  {layout.cards.length === 0 ? (
    <EmptyLayoutNotice onOpen={() => setSheetOpen(true)} />
  ) : (
    layout.cards.map((card) => (
      <Fragment key={card.key}>
        {renderStaffCard(card.key, staffProps)}
      </Fragment>
    ))
  )}
</TabsContent>
```

- Tab `dock` dan `laporan` **tidak disentuh**.

`EmptyLayoutNotice` diimpor dari `@/features/dashboard-layout` (dibuat di Task 4) — satu implementasi untuk kedua dashboard.

- [ ] **Step 5: Jalankan tes, pastikan lolos**

Run: `npx vitest run --config <config-sementara> --browser.headless src/features/dashboard`
Expected: PASS. `npx tsc -p tsconfig.app.json --noEmit` bersih.

- [ ] **Step 6: Commit**

```bash
git add src/features/dashboard
git commit -m "feat(layout): customizable staff dashboard"
```

---

### Task 6: Sambungkan Beranda Customer

**Files:**
- Create: `src/features/customer-dashboard/cards.tsx`
- Modify: `src/features/customer-dashboard/index.tsx:120-144`
- Test: `src/features/customer-dashboard/index.test.tsx`

**Interfaces:**
- Consumes: `useDashboardLayout`, `LayoutSheet`, `LayoutTrigger` (Task 4).
- Produces: `CUSTOMER_CARDS: DashboardCardMeta[]` (4 kunci: `info`, `onsite`, `metrics`, `trend`) dan `renderCustomerCard(key, props)`.

- [ ] **Step 1: Tulis tes yang gagal**

Tambahkan ke `src/features/customer-dashboard/index.test.tsx`:

```tsx
it('pita tindakan dan booking berikutnya tetap di atas apa pun susunannya', async () => {
  fetchDashboardLayouts.mockResolvedValue([
    { surface: 'CUSTOMER_HOME', cardOrder: ['trend', 'metrics', 'onsite', 'info'], hidden: [], updatedAt: '2026-12-03T00:00:00.000Z' },
  ])
  const screen = render(<CustomerDashboardPage />, { wrapper: Providers })
  await expect.element(screen.getByText('Perlu tindakan Anda')).toBeVisible()
  // Urutan DOM mengikuti susunan: kartu pertama adalah yang tersimpan di depan.
  const headings = screen.getByText(/Papan Informasi|Truk Anda di gudang|Ringkasan 30 hari|Tren 14 hari/).elements()
  expect(headings.map((node) => node.getAttribute('data-card'))).toEqual(['trend', 'metrics', 'onsite', 'info'])
})

it('kartu tersembunyi tidak dirender, jadi query miliknya tidak berjalan', async () => {
  fetchDashboardLayouts.mockResolvedValue([
    { surface: 'CUSTOMER_HOME', cardOrder: ['info', 'onsite', 'metrics', 'trend'], hidden: ['info'], updatedAt: '2026-12-03T00:00:00.000Z' },
  ])
  const screen = render(<CustomerDashboardPage />, { wrapper: Providers })
  await expect.element(screen.getByText('Truk Anda di gudang')).toBeVisible()
  expect(fetchInfoBoard).not.toHaveBeenCalled()
})

it('menampilkan jalan kembali saat semua kartu disembunyikan', async () => {
  fetchDashboardLayouts.mockResolvedValue([
    { surface: 'CUSTOMER_HOME', cardOrder: ['info', 'onsite', 'metrics', 'trend'], hidden: ['info', 'onsite', 'metrics', 'trend'], updatedAt: '2026-12-03T00:00:00.000Z' },
  ])
  const screen = render(<CustomerDashboardPage />, { wrapper: Providers })
  await expect.element(screen.getByText('Semua kartu disembunyikan')).toBeVisible()
  await expect.element(screen.getByRole('button', { name: 'Buka Atur tampilan' })).toBeVisible()
})
```

Tambahkan `data-testid='customer-card'` dan `data-card={key}` pada pembungkus tiap kartu di `cards.tsx` agar asersi urutan punya pegangan. Tambahkan juga `fetchDashboardLayouts: vi.fn()` ke mock `@/lib/api/endpoints` yang sudah ada dan set `mockResolvedValue([])` di `beforeEach` — tanpa itu tes Beranda yang lama gagal karena fungsi barunya `undefined`.

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `npx vitest run --config <config-sementara> --browser.headless src/features/customer-dashboard/index.test.tsx`
Expected: FAIL — urutan masih tetap, tidak ada `data-card`.

- [ ] **Step 3: Tulis `cards.tsx`**

`src/features/customer-dashboard/cards.tsx`:

```tsx
export const CUSTOMER_CARDS: DashboardCardMeta[] = [
  { key: 'info', labelKey: 'dashboardLayout.card.info' },
  { key: 'onsite', labelKey: 'dashboardLayout.card.onsite' },
  { key: 'metrics', labelKey: 'dashboardLayout.card.metrics' },
  { key: 'trend', labelKey: 'dashboardLayout.card.trend' },
]

export type CustomerCardProps = {
  onSite: OnSiteItem[]
  summary: CustomerSummaryResponse | undefined
}

export function renderCustomerCard(key: string, props: CustomerCardProps): ReactNode {
  switch (key) {
    case 'info':
      return <InfoCard />
    case 'onsite':
      return <OnSiteCard items={props.onSite} />
    case 'metrics':
      return props.summary ? <Metrics kpi={props.summary.kpi} range={props.summary.range} /> : null
    case 'trend':
      return <TrendChart series={props.summary?.trend.series ?? []} />
    default:
      return null
  }
}
```

- [ ] **Step 4: Ganti blok render**

Di `index.tsx`, ganti baris 130-143 (`<InfoCard />` … `<TrendChart … />`) dengan:

```tsx
{layout.cards.length === 0 ? (
  <EmptyLayoutNotice onOpen={() => setSheetOpen(true)} />
) : (
  layout.cards.map((card) => (
    <div key={card.key} data-testid='customer-card' data-card={card.key}>
      {renderCustomerCard(card.key, { onSite, summary: summary.data })}
    </div>
  ))
)}
```

`AttentionBand` dan `NextBookingCard`/`NextBookingEmpty` **tetap di atas** blok itu, tidak berubah. Tambahkan `const [sheetOpen, setSheetOpen] = useState(false)`, `LayoutTrigger` ke `actions` `PageHeader`, dan render `<LayoutSheet note={t('dashboardLayout.note.customer')} ... />` sebelum `</Main>`.

`EmptyLayoutNotice` diimpor dari `@/features/dashboard-layout` — satu implementasi untuk kedua dashboard.

- [ ] **Step 5: Jalankan tes, pastikan lolos**

Run: `npx vitest run --config <config-sementara> --browser.headless src/features/customer-dashboard`
Expected: PASS (semua tes Beranda, termasuk yang lama).

- [ ] **Step 6: Commit**

```bash
git add src/features/customer-dashboard
git commit -m "feat(layout): customizable customer home"
```

---

### Task 7: Pemeriksaan menyeluruh

**Files:**
- Modify: hanya bila ada temuan.

- [ ] **Step 1: Jalankan seluruh tes server**

Run: `npx vitest run --config server/vitest.config.mts`
Expected: semua berkas lolos, termasuk `account-layouts.test.ts`.

- [ ] **Step 2: Jalankan seluruh tes klien**

Run: `npx vitest run --config <config-sementara> --browser.headless`
Expected: semua berkas lolos.

- [ ] **Step 3: Periksa tipe dan lint**

Run: `npx tsc -p tsconfig.app.json --noEmit; npx tsc -p server --noEmit; npm run lint`
Expected: bersih.

- [ ] **Step 4: Hapus konfigurasi tes sementara**

Run: `Remove-Item vitest.local.config.ts` (dan berkas keluaran `.txt` bila ada).

- [ ] **Step 5: Periksa manual di peramban**

API (`:4000`) dan Vite (`:5173`) menyala. Dengan akun customer: buka `/home`, tekan Atur tampilan, turunkan Papan Informasi, matikan Tren 14 hari, tutup panel — susunan berubah seketika. Muat ulang halaman — susunan bertahan. Buka di jendela lain akun yang sama — susunan sama. Tekan Kembalikan ke susunan awal — kembali seperti semula.

- [ ] **Step 6: Commit sisa perubahan (bila ada)**

```bash
git add -A
git commit -m "chore(layout): final verification fixes"
```
