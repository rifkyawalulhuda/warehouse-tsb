# Warehouse Dock Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an Admin upload a floor-plan image per warehouse, place each dock on it as a normalized point, and show that map — with the assigned dock highlighted — to the driver's ticket page and the customer's booking detail.

**Architecture:** One uploaded image per warehouse, stored as a URL on `warehouses.map_image_url`. Each dock carries `map_x`/`map_y` as floats normalized to `0..1`, so the points survive an image swap at a different resolution. A durable `map_points_stale` flag is raised whenever the image is replaced and cleared only by an explicit Admin confirmation, because normalized points are only guaranteed correct for the image they were placed on. A single read-only React component renders the map for both the driver and the customer; the Admin editor is a separate component that writes points.

**Tech Stack:** Express + Prisma (PostgreSQL) + Zod on the server, React 19 + TanStack Query + Tailwind on the client, Vitest for both suites.

**Spec:** `docs/superpowers/specs/2026-11-29-warehouse-map-design.md` (decisions recorded below are the spec; it was produced by a grilling session, not a document)

## Resolved Contradictions

The grilling produced two answers that cannot both be true. This plan resolves them as follows; do not "fix" these decisions without asking.

1. **"Three moments" vs "minimum".** The user picked three display moments (at booking, before the gate, after gate-in) and then picked "ticket only". **Ticket only wins.** Dock assignment happens strictly after gate-in — `POST /ops/assign-dock` only accepts `CHECKED_IN_ON_TIME` and `LATE_WAITING_LIST` — so there is no dock to highlight before the gate. Showing a map before gate-in would require a *gate-access map*, a different feature.

2. **"All warehouses, forbidden ones dimmed" vs "ticket only".** The user picked a customer-facing map browser with a warehouse selector. Ticket-only means no such surface exists. **The map is therefore shown per-booking** (driver ticket + customer booking detail), always for exactly one warehouse. The dimmed-selector answer is preserved as a deferred decision; implementing it needs a new customer page, which is out of scope here.

3. **Customer visibility.** The original request says the layout must be visible to Customer *and* driver, so the customer gets the map on `/bookings/$bookingId`. Same gating as the ticket: only once a dock is assigned.

## Global Constraints

- Upload limit stays **2 MB** for login cover and logo. The warehouse map gets its own **8 MB** limit; both live in `server/src/modules/settings/uploads.ts`.
- Accepted image types remain **PNG and JPEG only**, sniffed from magic bytes, never from `Content-Type`.
- Every point is stored **normalized to `0..1`**, never in pixels. A point outside that range is a bug, not a clamp.
- A dock with only one of `map_x`/`map_y` set is **unplaced**, not a point at the origin.
- Admin-only writes. Reading the map is public through the ticket, so the image URL must stay under `/api/uploads/`.
- All user-facing text goes through `useT()` with keys added to **both** `id` and `en` dictionaries.
- Server errors use existing helpers from `server/src/lib/http-error.ts` and a new code in the same style: `MAP_IMAGE_INVALID`, `MAP_POINT_INVALID`.

## Review Focus

Five failure modes no task's happy-path test would catch, each pinned to a test in the task that owns the code:

1. **Replacing the image silently invalidates every point.** Expected: points drift by tens of meters while the UI looks correct. Owned by Task 3 (`mapPointsStale` is raised on URL change) and Task 6 (the banner is visible and dismissible only by explicit confirmation).
2. **A 7 MB phone photo is accepted, a 9 MB one is rejected with a clear message.** Expected: a real photo uploads; an oversized one gets `UPLOAD_TOO_LARGE` and not a parser crash. Owned by Task 2.
3. **A click on the exact edge of the image (x = 0 or 1) is kept, not clipped to nothing.** Expected: the point renders half-visible at the border, still selectable. Owned by Task 4.
4. **A dock whose coordinates were half-written renders nowhere.** Expected: treated as unplaced; the Admin sees it in the "not yet placed" list rather than a stray dot at the top-left. Owned by Task 4 and Task 6.
5. **A booking whose dock was unassigned after assignment shows no map and does not crash.** Expected: the map block disappears entirely. Owned by Task 8.

---

### Task 1: Schema and migration

**Files:**
- Modify: `server/prisma/schema.prisma:269-314`
- Create: `server/prisma/migrations/20261129100000_add_warehouse_map/migration.sql`
- Test: `server/test/warehouse-map.test.ts`

**Interfaces:**
- Produces: `Warehouse.mapImageUrl: String | null`, `Warehouse.mapPointsStale: Boolean`, `Dock.mapX: Float | null`, `Dock.mapY: Float | null`.

- [ ] **Step 1: Add the columns to the schema**

In `model Warehouse` after `isActive`:

```prisma
  /// Gambar denah gudang (URL unggahan kita). null = gudang belum punya denah.
  mapImageUrl String? @map("map_image_url") @db.VarChar(255)
  /// true bila gambar denah diganti setelah titik dock ditaruh. Titik hanya
  /// dijamin benar untuk gambar tempat ia ditaruh, jadi penggantian gambar
  /// menaikkan bendera ini sampai Admin menyatakan titiknya sudah diperiksa.
  mapPointsStale Boolean @default(false) @map("map_points_stale")
```

In `model Dock` after `areaName`:

```prisma
  /// Posisi titik dock pada denah gudang, ternormalisasi 0..1 terhadap lebar
  /// dan tinggi gambar. Disimpan ternormalisasi supaya mengganti gambar dengan
  /// resolusi lain tidak menggeser titik. null = dock belum ditempatkan.
  mapX Float? @map("map_x")
  mapY Float? @map("map_y")
```

- [ ] **Step 2: Generate the migration**

Run: `npx prisma migrate dev --name add_warehouse_map --create-only`
Expected: `server/prisma/migrations/<timestamp>_add_warehouse_map/migration.sql` created. Stop the dev server first — `prisma generate` fails with `EPERM` while `tsx watch` holds the engine DLL.

- [ ] **Step 3: Verify the generated SQL**

The file must contain exactly these four statements (order may differ):

```sql
ALTER TABLE "warehouses" ADD COLUMN "map_image_url" VARCHAR(255),
ADD COLUMN "map_points_stale" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "docks" ADD COLUMN "map_x" DOUBLE PRECISION,
ADD COLUMN "map_y" DOUBLE PRECISION;
```

- [ ] **Step 4: Apply and regenerate**

Run: `npx prisma migrate deploy && npx prisma generate`
Expected: both succeed; `migrate status` reports "Database schema is up to date!".

- [ ] **Step 5: Write the failing test**

Create `server/test/warehouse-map.test.ts`. Follow the setup of `server/test/dock-rules.test.ts` (same `resetDatabase`/`seed` helpers, same `loginCookie` shape).

```ts
import { describe, expect, it } from 'vitest'
// ... same imports as dock-rules.test.ts

describe('warehouse map schema', () => {
  it('defaults a new warehouse to no map and no stale flag', async () => {
    const warehouse = await prisma.warehouse.create({ data: { name: 'Gudang Peta' } })
    expect(warehouse.mapImageUrl).toBeNull()
    expect(warehouse.mapPointsStale).toBe(false)
  })

  it('defaults a new dock to unplaced', async () => {
    const dock = await prisma.dock.create({
      data: { dockCode: 'PETA1', allowedActivity: 'BOTH', warehouseId: warehouseId },
    })
    expect(dock.mapX).toBeNull()
    expect(dock.mapY).toBeNull()
  })
})
```

- [ ] **Step 6: Run the test**

Run: `npx vitest run --config server/vitest.config.mts server/test/warehouse-map.test.ts`
Expected: PASS (the schema already exists by now).

- [ ] **Step 7: Commit**

```bash
git add server/prisma/schema.prisma server/prisma/migrations/20261129100000_add_warehouse_map server/test/warehouse-map.test.ts
git commit -m "feat(db): add warehouse map image and dock map points"
```

---

### Task 2: 8 MB upload endpoint for map images

**Files:**
- Modify: `server/src/modules/settings/uploads.ts:19-176`
- Test: `server/test/warehouse-map.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces: `PUT /api/uploads/warehouse-map` → `{ data: { url: string } }`. Rejects > 8 MB with `UPLOAD_TOO_LARGE`, non-PNG/JPEG with `UPLOAD_TYPE`.

- [ ] **Step 1: Write the failing tests**

Append to `server/test/warehouse-map.test.ts`:

```ts
describe('PUT /uploads/warehouse-map', () => {
  it('accepts an 8 MB PNG', async () => {
    const png = Buffer.concat([PNG_HEADER, Buffer.alloc(8 * 1024 * 1024 - PNG_HEADER.length)])
    const res = await request(app).put('/api/uploads/warehouse-map')
      .set('Cookie', adminCookie).set('Content-Type', 'image/png').send(png)
    expect(res.status).toBe(200)
    expect(res.body.data.url).toMatch(/^\/api\/uploads\/warehouse-map-\d+-[0-9a-f]{8}\.png$/)
  })

  it('rejects anything over 8 MB with UPLOAD_TOO_LARGE', async () => {
    const png = Buffer.concat([PNG_HEADER, Buffer.alloc(9 * 1024 * 1024)])
    const res = await request(app).put('/api/uploads/warehouse-map')
      .set('Cookie', adminCookie).set('Content-Type', 'image/png').send(png)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('UPLOAD_TOO_LARGE')
    expect(res.body.error.message).toBe('Gambar denah maksimal 8 MB.')
  })

  it('rejects a non-image body', async () => {
    const res = await request(app).put('/api/uploads/warehouse-map')
      .set('Cookie', adminCookie).set('Content-Type', 'image/png').send(Buffer.from('not an image'))
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('UPLOAD_TYPE')
  })

  it('rejects a non-admin', async () => {
    const res = await request(app).put('/api/uploads/warehouse-map')
      .set('Cookie', customerCookie).set('Content-Type', 'image/png').send(PNG_HEADER)
    expect(res.status).toBe(403)
  })
})
```

Where `PNG_HEADER` is the existing 8-byte PNG signature from `SIGNATURES`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run --config server/vitest.config.mts server/test/warehouse-map.test.ts`
Expected: FAIL — 404 on the route.

- [ ] **Step 3: Parameterize the upload handler**

Replace the module-level `MAX_BYTES` and the single `handleUpload(prefix)` with a limit-aware version. Keep the 2 MB default so the two existing routes are unchanged:

```ts
const MAX_BYTES = 2 * 1024 * 1024
const MAX_MAP_BYTES = 8 * 1024 * 1024

function handleUpload(prefix: string, maxBytes = MAX_BYTES, tooLargeMessage = 'Gambar maksimal 2 MB.') {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body
      if (!Buffer.isBuffer(body) || body.length === 0) {
        throw badRequest('UPLOAD_EMPTY', 'Berkas gambar kosong.')
      }
      if (body.length > maxBytes) {
        throw badRequest('UPLOAD_TOO_LARGE', tooLargeMessage)
      }
      // ... unchanged from here
```

Add a parser sized above the new limit, and the route:

```ts
/** Parser denah: batasnya 9 MB supaya berkas 8 MB+1 tetap dijawab
 *  UPLOAD_TOO_LARGE, bukan galat parser. */
const rawMapImage = express.raw({ type: () => true, limit: '9mb' })

/**
 * `PUT /api/uploads/warehouse-map` — gambar denah gudang.
 *
 * Batas 8 MB, bukan 2 MB seperti gambar lain: denah difoto dari kertas ukuran
 * A3 dan detail pintunya justru bagian yang dipakai supir. Peramban sudah
 * memperkecil sebelum mengirim (lihat `src/lib/image-downscale.ts`); batas ini
 * hanya jaring pengaman untuk klien lama.
 */
uploadsRouter.put(
  '/warehouse-map',
  requireAuth,
  requireExactRole('ADMIN'),
  rawMapImage,
  handleUpload('warehouse-map', MAX_MAP_BYTES, 'Gambar denah maksimal 8 MB.')
)
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run --config server/vitest.config.mts server/test/warehouse-map.test.ts`
Expected: PASS, 4 new tests.

- [ ] **Step 5: Confirm the old routes still enforce 2 MB**

Run: `npx vitest run --config server/vitest.config.mts server/test/settings.test.ts`
Expected: PASS — the existing `UPLOAD_TOO_LARGE` test still reports `'Gambar maksimal 2 MB.'`.

- [ ] **Step 6: Commit**

```bash
git add server/src/modules/settings/uploads.ts server/test/warehouse-map.test.ts
git commit -m "feat(uploads): accept 8 MB warehouse map images"
```

---

### Task 3: Map write endpoints

**Files:**
- Create: `server/src/modules/master/map.ts`
- Modify: `server/src/modules/master/routes.ts` (after the warehouses block, ~line 189)
- Test: `server/test/warehouse-map.test.ts`

**Interfaces:**
- Consumes: `Warehouse.mapImageUrl`, `Warehouse.mapPointsStale`, `Dock.mapX/mapY` (Task 1); `uploadedFileName`, `removeUploadedFile` from `uploads.ts`.
- Produces:
  - `PATCH /api/master/warehouses/:id/map` body `{ mapImageUrl: string | null }` → `{ data: { mapImageUrl, mapPointsStale } }`
  - `PATCH /api/master/warehouses/:id/map-verified` body `{}` → `{ data: { mapPointsStale: false } }`
  - `PATCH /api/master/docks/:id/map-point` body `{ x: number | null, y: number | null }` → `{ data: { id, mapX, mapY } }`

- [ ] **Step 1: Write the failing tests**

Append to `server/test/warehouse-map.test.ts`:

```ts
describe('PATCH /master/warehouses/:id/map', () => {
  it('stores the image and leaves the stale flag down when no point exists', async () => {
    const res = await request(app).patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie).send({ mapImageUrl: '/api/uploads/warehouse-map-1-aaaa.png' })
    expect(res.status).toBe(200)
    expect(res.body.data.mapImageUrl).toBe('/api/uploads/warehouse-map-1-aaaa.png')
    expect(res.body.data.mapPointsStale).toBe(false)
  })

  it('raises the stale flag when replacing an image that already has points', async () => {
    await request(app).patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie).send({ mapImageUrl: '/api/uploads/warehouse-map-1-aaaa.png' })
    await placePoint(dockId, 0.5, 0.5)

    const res = await request(app).patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie).send({ mapImageUrl: '/api/uploads/warehouse-map-2-bbbb.png' })
    expect(res.body.data.mapPointsStale).toBe(true)
  })

  it('does not raise the flag when the same URL is sent again', async () => {
    await request(app).patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie).send({ mapImageUrl: '/api/uploads/warehouse-map-1-aaaa.png' })
    await placePoint(dockId, 0.5, 0.5)

    const res = await request(app).patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie).send({ mapImageUrl: '/api/uploads/warehouse-map-1-aaaa.png' })
    expect(res.body.data.mapPointsStale).toBe(false)
  })

  it('rejects a URL that is not one of our uploads', async () => {
    const res = await request(app).patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie).send({ mapImageUrl: 'https://evil.example/x.png' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_IMAGE_INVALID')
  })

  it('clears the image and the stale flag when set to null', async () => {
    const res = await request(app).patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie).send({ mapImageUrl: null })
    expect(res.status).toBe(200)
    expect(res.body.data.mapImageUrl).toBeNull()
    expect(res.body.data.mapPointsStale).toBe(false)
  })
})

describe('PATCH /master/warehouses/:id/map-verified', () => {
  it('clears the stale flag', async () => {
    await prisma.warehouse.update({ where: { id: warehouseId }, data: { mapPointsStale: true } })
    const res = await request(app).patch(`/api/master/warehouses/${warehouseId}/map-verified`)
      .set('Cookie', adminCookie).send({})
    expect(res.status).toBe(200)
    expect(res.body.data.mapPointsStale).toBe(false)
  })
})

describe('PATCH /master/docks/:id/map-point', () => {
  it('stores a normalized point', async () => {
    const res = await request(app).patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie).send({ x: 0.25, y: 0.75 })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ mapX: 0.25, mapY: 0.75 })
  })

  it('keeps a point exactly on the edge', async () => {
    const res = await request(app).patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie).send({ x: 0, y: 1 })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ mapX: 0, mapY: 1 })
  })

  it('clears the point with null', async () => {
    await placePoint(dockId, 0.5, 0.5)
    const res = await request(app).patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie).send({ x: null, y: null })
    expect(res.body.data).toMatchObject({ mapX: null, mapY: null })
  })

  it('rejects a coordinate outside 0..1', async () => {
    const res = await request(app).patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie).send({ x: 1.5, y: 0.5 })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_POINT_INVALID')
  })

  it('rejects a half-specified point', async () => {
    const res = await request(app).patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie).send({ x: 0.5, y: null })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_POINT_INVALID')
  })
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run --config server/vitest.config.mts server/test/warehouse-map.test.ts`
Expected: FAIL — 404 on all three routes.

- [ ] **Step 3: Write the shared validators in `server/src/modules/master/map.ts`**

```ts
import { z } from 'zod'
import { badRequest } from '../../lib/http-error'
import { uploadedFileName } from '../settings/uploads'

/**
 * URL denah harus milik folder unggahan kita. Tanpa ini Admin bisa menaruh
 * URL domain lain, dan halaman tiket publik akan memuat gambar pihak ketiga
 * ke setiap supir yang memindai.
 */
export const mapImageUrlSchema = z
  .string()
  .trim()
  .nullable()
  .refine(
    (value) => value === null || uploadedFileName(value) !== null,
    'URL gambar denah tidak dikenal'
  )

/** Titik ternormalisasi 0..1. Keduanya harus diisi atau keduanya kosong. */
export const mapPointSchema = z
  .object({
    x: z.number().finite().min(0).max(1).nullable(),
    y: z.number().finite().min(0).max(1).nullable(),
  })
  .refine(
    (value) => (value.x === null) === (value.y === null),
    'Titik harus berisi x dan y sekaligus, atau dikosongkan keduanya'
  )

/** Ubah galat zod jadi kode yang dikenali klien. */
export function assertMapPoint(input: unknown): { x: number | null; y: number | null } {
  const parsed = mapPointSchema.safeParse(input)
  if (!parsed.success) {
    throw badRequest('MAP_POINT_INVALID', 'Titik denah harus bernilai 0 sampai 1 untuk x dan y.')
  }
  return parsed.data
}
```

- [ ] **Step 4: Add the three routes**

In `server/src/modules/master/routes.ts`, after the warehouses block:

```ts
const mapUpdateSchema = z.object({ mapImageUrl: mapImageUrlSchema })

masterRouter.patch('/warehouses/:id/map', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const body = parse(mapUpdateSchema, req.body, 'Denah gudang')
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw notFound('Gudang tidak ditemukan')

    const existing = await prisma.warehouse.findUnique({ where: { id } })
    if (!existing) throw notFound('Gudang tidak ditemukan')

    const replacing = body.mapImageUrl !== existing.mapImageUrl
    // Titik hanya dijamin benar untuk gambar tempat ia ditaruh. Bendera ini
    // bertahan sampai Admin menyatakan titiknya sudah diperiksa — toast yang
    // hilang sendiri akan terlupakan, dan peta yang meleset lebih buruk
    // daripada tidak ada peta.
    const placedCount = await prisma.dock.count({
      where: { warehouseId: id, mapX: { not: null }, mapY: { not: null } },
    })
    const mapPointsStale = body.mapImageUrl === null
      ? false
      : existing.mapPointsStale || (replacing && placedCount > 0)

    const updated = await prisma.warehouse.update({
      where: { id },
      data: { mapImageUrl: body.mapImageUrl, mapPointsStale },
    })

    // Berkas lama dihapus SETELAH pembaruan berhasil: kalau penghapusan
    // didahulukan lalu update gagal, denah yang masih dipakai hilang.
    if (replacing && existing.mapImageUrl) {
      await removeUploadedFile(existing.mapImageUrl)
    }

    res.json({ data: { mapImageUrl: updated.mapImageUrl, mapPointsStale: updated.mapPointsStale } })
  } catch (error) {
    next(error)
  }
})

masterRouter.patch('/warehouses/:id/map-verified', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw notFound('Gudang tidak ditemukan')
    const updated = await prisma.warehouse.update({
      where: { id },
      data: { mapPointsStale: false },
    })
    res.json({ data: { mapPointsStale: updated.mapPointsStale } })
  } catch (error) {
    next(error)
  }
})

masterRouter.patch('/docks/:id/map-point', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const point = assertMapPoint(req.body)
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw notFound('Dock tidak ditemukan')

    const updated = await prisma.dock.update({
      where: { id },
      data: { mapX: point.x, mapY: point.y },
      select: { id: true, mapX: true, mapY: true },
    })
    res.json({ data: updated })
  } catch (error) {
    next(error)
  }
})
```

Add `mapImageUrlSchema`/`assertMapPoint` to the existing import block at the top of the file, and `removeUploadedFile` from `../settings/uploads`.

`map-verified` on a missing warehouse must 404, not 500: `prisma.warehouse.update` throws `P2025`. Wrap it the way the existing `PATCH /warehouses/:id` does — check `findUnique` first.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run --config server/vitest.config.mts server/test/warehouse-map.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add server/src/modules/master/map.ts server/src/modules/master/routes.ts server/test/warehouse-map.test.ts
git commit -m "feat(master): warehouse map and dock point endpoints"
```

---

### Task 4: Read endpoints for the editor and for tickets

**Files:**
- Modify: `server/src/modules/master/map.ts`
- Modify: `server/src/modules/master/routes.ts`
- Modify: `server/src/modules/public-ticket/routes.ts:37-74`
- Modify: `server/src/modules/bookings/routes.ts` (new route near `/:id`)
- Test: `server/test/warehouse-map.test.ts`

**Interfaces:**
- Consumes: Task 1 columns.
- Produces:
  - `GET /api/master/warehouses/:id/map` → `{ data: { mapImageUrl, mapPointsStale, docks: { id, dockCode, areaName, mapX, mapY }[] } }`
  - `warehouseMapPayload(warehouseId, dockId)` in `map.ts` → `{ mapImageUrl, dockMapPoint, docks } | null`
  - `PublicTicket.warehouseMap` and `GET /api/bookings/:id/map`

- [ ] **Step 1: Write the failing tests**

```ts
describe('GET /master/warehouses/:id/map', () => {
  it('lists every dock of the warehouse with its point', async () => {
    await request(app).patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie).send({ mapImageUrl: '/api/uploads/warehouse-map-1-aaaa.png' })
    await placePoint(dockId, 0.5, 0.5)

    const res = await request(app).get(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
    expect(res.status).toBe(200)
    expect(res.body.data.mapImageUrl).toBe('/api/uploads/warehouse-map-1-aaaa.png')
    const placed = res.body.data.docks.find((d: { id: number }) => d.id === dockId)
    expect(placed).toMatchObject({ mapX: 0.5, mapY: 0.5 })
  })
})

describe('ticket map payload', () => {
  it('includes the map and the assigned dock point once a dock is assigned', async () => {
    // ... assign the dock through /ops/assign-dock as in flow-e2e.test.ts
    const res = await request(app).get(`/api/tickets/${qrToken}`)
    expect(res.body.data.warehouseMap).toMatchObject({
      mapImageUrl: '/api/uploads/warehouse-map-1-aaaa.png',
      dockMapPoint: { x: 0.5, y: 0.5 },
    })
    expect(res.body.data.warehouseMap.docks).toContainEqual({ dockCode: 'PETA1', x: 0.5, y: 0.5 })
  })

  it('sends null when the warehouse has no map', async () => {
    const res = await request(app).get(`/api/tickets/${otherQrToken}`)
    expect(res.body.data.warehouseMap).toBeNull()
  })

  it('sends null when the dock has no point', async () => {
    const res = await request(app).get(`/api/tickets/${unplacedQrToken}`)
    expect(res.body.data.warehouseMap).toBeNull()
  })
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run --config server/vitest.config.mts server/test/warehouse-map.test.ts`
Expected: FAIL — `warehouseMap` undefined, `/map` 404.

- [ ] **Step 3: Add the shared read helper to `map.ts`**

```ts
/**
 * Bentuk denah untuk halaman baca (tiket supir, detail booking customer).
 *
 * Mengembalikan null bila salah satu syarat tidak terpenuhi, dan itu memang
 * jawaban yang benar: denah tanpa dock yang disorot tidak menjawab pertanyaan
 * "saya harus ke mana", dan dock tanpa titik tidak punya tempat di gambar.
 */
export async function warehouseMapPayload(warehouseId: number, dockId: number | null) {
  if (dockId === null) return null

  const [warehouse, docks] = await Promise.all([
    prisma.warehouse.findUnique({
      where: { id: warehouseId },
      select: { mapImageUrl: true },
    }),
    prisma.dock.findMany({
      where: { warehouseId, mapX: { not: null }, mapY: { not: null } },
      select: { id: true, dockCode: true, mapX: true, mapY: true },
      orderBy: { id: 'asc' },
    }),
  ])

  if (!warehouse?.mapImageUrl) return null
  const assigned = docks.find((dock) => dock.id === dockId)
  if (!assigned) return null

  return {
    mapImageUrl: warehouse.mapImageUrl,
    dockMapPoint: { x: assigned.mapX!, y: assigned.mapY! },
    docks: docks.map((dock) => ({ dockCode: dock.dockCode, x: dock.mapX!, y: dock.mapY! })),
  }
}
```

- [ ] **Step 4: Add the editor read route and the two consumers**

Editor route in `master/routes.ts`:

```ts
masterRouter.get('/warehouses/:id/map', async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw notFound('Gudang tidak ditemukan')
    const warehouse = await prisma.warehouse.findUnique({
      where: { id },
      select: {
        mapImageUrl: true,
        mapPointsStale: true,
        docks: {
          orderBy: { id: 'asc' },
          select: { id: true, dockCode: true, areaName: true, mapX: true, mapY: true },
        },
      },
    })
    if (!warehouse) throw notFound('Gudang tidak ditemukan')
    res.json({ data: warehouse })
  } catch (error) {
    next(error)
  }
})
```

Public ticket: after `const settings = await getSettings()` add

```ts
const warehouseMap = await warehouseMapPayload(
  booking.assignedDock?.warehouseId ?? DEFAULT_WAREHOUSE_ID,
  booking.assignedDock?.id ?? null
)
```

and `warehouseMap,` in the response object. `bookingSelect` must expose `assignedDock.warehouseId` — check the include and add `warehouseId: true` to the `assignedDock` select if absent.

Customer route in `bookings/routes.ts`, next to `/:id`:

```ts
/** Denah gudang untuk booking milik customer sendiri. Aturan visibilitasnya
 *  sama dengan tiket: hanya setelah dock ditugaskan. */
bookingsRouter.get('/:id/map', async (req, res, next) => {
  try {
    const user = req.user!
    const booking = await prisma.booking.findUnique({
      where: { id: pathParam(req, 'id') },
      select: {
        customerId: true,
        assignedDockId: true,
        assignedDock: { select: { warehouseId: true } },
      },
    })
    if (!booking) throw notFound('Booking tidak ditemukan')
    if (user.role === 'CUSTOMER' && booking.customerId !== user.customerId) {
      throw notFound('Booking tidak ditemukan')
    }

    const map = await warehouseMapPayload(
      booking.assignedDock?.warehouseId ?? DEFAULT_WAREHOUSE_ID,
      booking.assignedDockId
    )
    res.json({ data: map })
  } catch (error) {
    next(error)
  }
})
```

Register it **before** `/:id` so Express does not match `map` as an id.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run --config server/vitest.config.mts server/test/warehouse-map.test.ts`
Expected: PASS.

- [ ] **Step 6: Run the whole API suite**

Run: `npx vitest run --config server/vitest.config.mts`
Expected: PASS. `flow-e2e.test.ts` asserts the exact ticket payload shape in places; fix any strict-equality assertion that now sees `warehouseMap: null`.

- [ ] **Step 7: Commit**

```bash
git add server/src/modules/master server/src/modules/public-ticket/routes.ts server/src/modules/bookings/routes.ts server/test/warehouse-map.test.ts
git commit -m "feat(server): expose warehouse map on editor, ticket, and booking"
```

---

### Task 5: Client types, API functions, and pure point math

**Files:**
- Modify: `src/lib/api/types.ts`
- Modify: `src/lib/api/endpoints.ts`
- Create: `src/lib/map-points.ts`
- Create: `src/lib/map-points.test.ts`
- Create: `src/lib/image-downscale.ts`
- Create: `src/lib/image-downscale.test.ts`

**Interfaces:**
- Produces:
  - `type WarehouseMap = { mapImageUrl: string; dockMapPoint: { x: number; y: number }; docks: { dockCode: string; x: number; y: number }[] }`
  - `type WarehouseMapEditor = { mapImageUrl: string | null; mapPointsStale: boolean; docks: { id: number; dockCode: string; areaName: string | null; mapX: number | null; mapY: number | null }[] }`
  - `fetchWarehouseMapEditor(warehouseId)`, `fetchBookingMap(bookingId)`, `saveWarehouseMapImage(warehouseId, url)`, `confirmMapPoints(warehouseId)`, `saveDockMapPoint(dockId, point)`, `uploadWarehouseMap(file)`
  - `placePoint(nx: number, ny: number): { x: number; y: number }` — clamps to `0..1`
  - `isPlaced(dock): boolean` — true only when both coordinates are numbers in range
  - `fitWithin(width, height, maxEdge): { width: number; height: number }`

- [ ] **Step 1: Write the failing tests for `map-points.ts`**

```ts
import { describe, expect, it } from 'vitest'
import { isPlaced, placePoint } from './map-points'

describe('placePoint', () => {
  it('keeps a point in the middle', () => {
    expect(placePoint(0.5, 0.5)).toEqual({ x: 0.5, y: 0.5 })
  })

  it('keeps a point exactly on the edge', () => {
    expect(placePoint(0, 1)).toEqual({ x: 0, y: 1 })
  })

  it('clamps a point dragged past the edge', () => {
    expect(placePoint(-0.2, 1.4)).toEqual({ x: 0, y: 1 })
  })

  it('clamps a non-finite value to zero', () => {
    expect(placePoint(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({ x: 0, y: 1 })
  })
})

describe('isPlaced', () => {
  it('is false when both coordinates are null', () => {
    expect(isPlaced({ mapX: null, mapY: null })).toBe(false)
  })

  it('is false when only one coordinate is set', () => {
    expect(isPlaced({ mapX: 0.5, mapY: null })).toBe(false)
  })

  it('is false when a coordinate is out of range', () => {
    expect(isPlaced({ mapX: 1.5, mapY: 0.5 })).toBe(false)
  })

  it('is true for a point on the edge', () => {
    expect(isPlaced({ mapX: 0, mapY: 1 })).toBe(true)
  })
})
```

- [ ] **Step 2: Write the failing test for `fitWithin`**

```ts
describe('fitWithin', () => {
  it('leaves a small image alone', () => {
    expect(fitWithin(1200, 800, 2400)).toEqual({ width: 1200, height: 800 })
  })

  it('scales the longest edge down to the cap and keeps the ratio', () => {
    expect(fitWithin(6000, 4000, 2400)).toEqual({ width: 2400, height: 1600 })
  })

  it('scales a portrait image by its height', () => {
    expect(fitWithin(3000, 6000, 2400)).toEqual({ width: 1200, height: 2400 })
  })
})
```

- [ ] **Step 3: Run to verify they fail**

Run: `npx vitest run src/lib/map-points.test.ts src/lib/image-downscale.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 4: Implement `map-points.ts`**

```ts
export type MapPoint = { x: number; y: number }

/** Jaga nilai di 0..1. NaN dan Infinity jatuh ke 0, bukan merusak seluruh render. */
function clamp01(value: number): number {
  if (!Number.isFinite(value)) return value > 0 ? 1 : 0
  return Math.min(1, Math.max(0, value))
}

/**
 * Titik dari posisi kursor, ternormalisasi terhadap kotak gambar.
 *
 * Tepi tetap sah: x = 0 berarti dock menempel di dinding kiri, dan memotongnya
 * ke 0.01 akan menggeser tanda itu beberapa sentimeter di lapangan.
 */
export function placePoint(nx: number, ny: number): MapPoint {
  return { x: clamp01(nx), y: clamp01(ny) }
}

/**
 * Dock dianggap sudah ditempatkan hanya bila KEDUA koordinat ada dan masuk
 * akal. Satu koordinat saja berarti penulisan yang terputus — menampilkannya
 * sebagai (x, 0) akan menaruh titik palsu di tepi atas denah.
 */
export function isPlaced(dock: { mapX: number | null; mapY: number | null }): boolean {
  const { mapX, mapY } = dock
  if (typeof mapX !== 'number' || typeof mapY !== 'number') return false
  return mapX >= 0 && mapX <= 1 && mapY >= 0 && mapY <= 1
}
```

- [ ] **Step 5: Implement `image-downscale.ts`**

```ts
/** Ukuran setelah diperkecil agar sisi terpanjang tidak melebihi `maxEdge`. */
export function fitWithin(width: number, height: number, maxEdge: number) {
  const longest = Math.max(width, height)
  if (longest <= maxEdge) return { width, height }
  const scale = maxEdge / longest
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/**
 * Perkecil gambar di peramban sebelum diunggah.
 *
 * Denah difoto dari kertas A3 dan bisa 6 MB; memperkecilnya di sini membuat
 * unggahan berhasil di jaringan gudang tanpa menurunkan ketajaman yang
 * terlihat di layar ponsel. PNG tetap PNG (garis denah tajam), JPEG tetap
 * JPEG (foto), supaya jenis gambar aslinya tidak berubah.
 */
export async function downscaleImage(file: Blob, maxEdge = 2400): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const { width, height } = fitWithin(bitmap.width, bitmap.height, maxEdge)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Kanvas tidak tersedia')
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Gagal memperkecil gambar'))),
      type,
      0.92
    )
  })
}
```

- [ ] **Step 6: Add types and API functions**

In `types.ts`, add the two map types and add `warehouseMap: WarehouseMap | null` to `PublicTicket`.

In `endpoints.ts`, follow the file's existing style:

```ts
export async function fetchWarehouseMapEditor(warehouseId: number) {
  const response = await api.get<{ data: WarehouseMapEditor }>(`/master/warehouses/${warehouseId}/map`)
  return response.data.data
}

export async function saveWarehouseMapImage(warehouseId: number, mapImageUrl: string | null) {
  const response = await api.patch<{ data: { mapImageUrl: string | null; mapPointsStale: boolean } }>(
    `/master/warehouses/${warehouseId}/map`,
    { mapImageUrl }
  )
  return response.data.data
}

export async function confirmMapPoints(warehouseId: number) {
  const response = await api.patch<{ data: { mapPointsStale: boolean } }>(
    `/master/warehouses/${warehouseId}/map-verified`,
    {}
  )
  return response.data.data
}

export async function saveDockMapPoint(dockId: number, point: MapPoint | null) {
  const response = await api.patch<{ data: { id: number; mapX: number | null; mapY: number | null } }>(
    `/master/docks/${dockId}/map-point`,
    point ?? { x: null, y: null }
  )
  return response.data.data
}

export async function uploadWarehouseMap(file: Blob) {
  return uploadImage('/uploads/warehouse-map', file)
}

export async function fetchBookingMap(bookingId: string) {
  const response = await api.get<{ data: WarehouseMap | null }>(`/bookings/${bookingId}/map`)
  return response.data.data
}
```

- [ ] **Step 7: Run the tests**

Run: `npx vitest run src/lib/map-points.test.ts src/lib/image-downscale.test.ts`
Expected: PASS, 10 tests.

- [ ] **Step 8: Commit**

```bash
git add src/lib/map-points.ts src/lib/map-points.test.ts src/lib/image-downscale.ts src/lib/image-downscale.test.ts src/lib/api/types.ts src/lib/api/endpoints.ts
git commit -m "feat(client): map point math, image downscale, and map API"
```

---

### Task 6: Admin map editor

**Files:**
- Create: `src/features/master/warehouse-map-section.tsx`
- Modify: `src/features/master/tabs.ts`
- Modify: `src/features/master/index.tsx`
- Modify: `src/lib/i18n/messages/id/master.ts`
- Modify: `src/lib/i18n/messages/en/master.ts`
- Test: `src/features/master/warehouse-map-section.test.tsx`

**Interfaces:**
- Consumes: everything Task 5 produces.
- Produces: `<WarehouseMapSection warehouses={Warehouse[]} map={WarehouseMapEditor | undefined} onConfirm={() => void} />` — presentational; the tab container owns the queries and mutations.

- [ ] **Step 1: Write the failing test**

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WarehouseMapSection } from './warehouse-map-section'

const docks = [
  { id: 1, dockCode: 'A1', areaName: 'Area A', mapX: 0.5, mapY: 0.5 },
  { id: 2, dockCode: 'A2', areaName: null, mapX: null, mapY: null },
]

describe('WarehouseMapSection', () => {
  it('lists docks that have no point yet', async () => {
    render(<WarehouseMapSection warehouses={[{ id: 1, name: 'Gudang A' }]} map={{ mapImageUrl: '/api/uploads/x.png', mapPointsStale: false, docks }} />)
    expect(await screen.findByText('1 dock belum ditempatkan')).toBeInTheDocument()
    expect(screen.getByText('A2')).toBeInTheDocument()
  })

  it('shows the stale banner after the image was replaced', async () => {
    render(<WarehouseMapSection warehouses={[{ id: 1, name: 'Gudang A' }]} map={{ mapImageUrl: '/api/uploads/x.png', mapPointsStale: true, docks }} />)
    expect(await screen.findByText(/Gambar denah sudah diganti/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Titik sudah benar' })).toBeInTheDocument()
  })

  it('hides the banner once the points are confirmed', async () => {
    const onConfirm = vi.fn()
    render(<WarehouseMapSection warehouses={[{ id: 1, name: 'Gudang A' }]} map={{ mapImageUrl: '/api/uploads/x.png', mapPointsStale: true, docks }} onConfirm={onConfirm} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Titik sudah benar' }))
    expect(onConfirm).toHaveBeenCalled()
  })

  it('asks for an image when the warehouse has none', async () => {
    render(<WarehouseMapSection warehouses={[{ id: 1, name: 'Gudang A' }]} map={{ mapImageUrl: null, mapPointsStale: false, docks }} />)
    expect(await screen.findByText('Belum ada denah')).toBeInTheDocument()
  })
})
```

The component takes `map` as a prop rather than fetching it, so it is testable without a query client. The tab container in `index.tsx` owns the query.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/features/master/warehouse-map-section.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Build the component**

Responsibilities, in this order down the page:

1. Warehouse picker (`Select`) — one entry per warehouse.
2. Upload zone. `input[type=file]` accepting `image/png,image/jpeg`. On change: `downscaleImage` → `uploadWarehouseMap` → `saveWarehouseMapImage`. Show a spinner while uploading and surface `apiErrorMessage(error)` in a `toast.error`.
3. Stale banner (`Callout` tone `warning`) with the "Titik sudah benar" button when `mapPointsStale`.
4. Unplaced list: a `Badge` reading `{n} dock belum ditempatkan` plus the dock codes. Hidden when `n === 0`.
5. Canvas: a `div` with `position: relative`, the image at `w-full`, and one absolutely-positioned button per placed dock at `left: ${x*100}%`, `top: ${y*100}%`, `translate(-50%, -50%)`. Clicking empty space on the canvas places the **selected** dock; clicking a dock selects it. Selected dock is ring-highlighted.
6. "Hapus titik" for the selected dock → `saveDockMapPoint(dockId, null)`.

Placement uses the pointer position relative to the image box:

```tsx
function onCanvasClick(event: React.MouseEvent<HTMLDivElement>) {
  if (!selectedDock) return
  const rect = event.currentTarget.getBoundingClientRect()
  const point = placePoint((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
  onPlace(selectedDock.id, point)
}
```

- [ ] **Step 4: Wire the tab**

Add `'map'` to `MASTER_TABS` in `tabs.ts` (after `'warehouses'`). In `index.tsx`, add a `TabsTrigger value='map'` with the `MapIcon` and a `TabsContent` that owns:

```tsx
const [mapWarehouseId, setMapWarehouseId] = useState<number | null>(null)
const mapQuery = useQuery({
  queryKey: ['master', 'warehouse-map', mapWarehouseId],
  queryFn: () => fetchWarehouseMapEditor(mapWarehouseId!),
  enabled: mapWarehouseId !== null,
})
```

Mutations call the endpoint then `invalidateQueries({ queryKey: ['master', 'warehouse-map', mapWarehouseId] })` and `invalidateQueries({ queryKey: ['master', 'docks'] })`.

- [ ] **Step 5: Add the i18n keys to both dictionaries**

`master.tabMap`, `master.mapPickWarehouse`, `master.mapNoImage`, `master.mapUpload`, `master.mapReplacing`, `master.mapStaleTitle`, `master.mapStaleBody`, `master.mapStaleConfirm`, `master.mapUnplaced`, `master.mapPlaceHint`, `master.mapRemovePoint`, `master.mapUploaded`.

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/features/master/warehouse-map-section.test.tsx`
Expected: PASS, 4 tests.

- [ ] **Step 7: Commit**

```bash
git add src/features/master src/lib/i18n/messages
git commit -m "feat(master): warehouse map editor tab"
```

---

### Task 7: Read-only map for the ticket page

**Files:**
- Create: `src/features/ticket/warehouse-map.tsx`
- Create: `src/features/ticket/warehouse-map.test.tsx`
- Modify: `src/features/ticket/index.tsx`
- Modify: `src/lib/i18n/messages/id/ticket.ts`
- Modify: `src/lib/i18n/messages/en/ticket.ts`

**Interfaces:**
- Consumes: `WarehouseMap` type (Task 5), `ticket.warehouseMap` (Task 4).
- Produces: `<WarehouseMapView map={WarehouseMap} />`.

- [ ] **Step 1: Write the failing test**

```tsx
describe('WarehouseMapView', () => {
  it('renders one marker per dock and highlights the assigned one', () => {
    render(<WarehouseMapView map={{ mapImageUrl: '/api/uploads/x.png', dockMapPoint: { x: 0.5, y: 0.5 }, docks: [{ dockCode: 'A1', x: 0.5, y: 0.5 }, { dockCode: 'A2', x: 0.2, y: 0.8 }] }} />)
    expect(screen.getByAltText('Denah gudang')).toHaveAttribute('src', '/api/uploads/x.png')
    // Satu penanda untuk A2; A1 memakai testid khusus agar bisa dibedakan.
    expect(screen.getAllByTestId('map-dock')).toHaveLength(1)
    expect(screen.getByTestId('map-dock-assigned')).toHaveAccessibleName('Dock A1')
  })

  it('keeps a marker on the edge visible', () => {
    render(<WarehouseMapView map={{ mapImageUrl: '/x.png', dockMapPoint: { x: 0, y: 1 }, docks: [{ dockCode: 'A1', x: 0, y: 1 }] }} />)
    const marker = screen.getByTestId('map-dock-assigned')
    expect(marker).toHaveStyle({ left: '0%', top: '100%' })
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/features/ticket/warehouse-map.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Build the component**

A `Card` with `CardTitle` = `t('ticket.warehouseMap')` and `CardDescription` = `t('ticket.warehouseMapDesc')`, then a `relative` box containing the image (`alt={t('ticket.warehouseMapAlt')}`, `className='w-full rounded-md'`) and one marker per dock:

```tsx
{docks.map((dock) => {
  const assigned = dock.x === map.dockMapPoint.x && dock.y === map.dockMapPoint.y
  return (
    <span
      key={`${dock.dockCode}-${dock.x}-${dock.y}`}
      data-testid={assigned ? 'map-dock-assigned' : 'map-dock'}
      aria-label={`Dock ${dock.dockCode}`}
      className={cn('absolute -translate-x-1/2 -translate-y-1/2 rounded-full px-1.5 py-0.5 text-[10px] font-semibold', assigned ? 'bg-blue-600 text-white ring-2 ring-white' : 'bg-slate-700/70 text-white/80')}
      style={{ left: `${dock.x * 100}%`, top: `${dock.y * 100}%` }}
    >
      {dock.dockCode}
    </span>
  )
})}
```

- [ ] **Step 4: Render it on the ticket page**

In `src/features/ticket/index.tsx`, after the dock row and before the timeline card:

```tsx
{ticket.warehouseMap && <WarehouseMapView map={ticket.warehouseMap} />}
```

No extra gating needed — the server already returns `null` until a dock with a point is assigned.

- [ ] **Step 5: Add the i18n keys**

`ticket.warehouseMap`, `ticket.warehouseMapDesc`, `ticket.warehouseMapAlt`.

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/features/ticket`
Expected: PASS, including the existing ticket tests.

- [ ] **Step 7: Commit**

```bash
git add src/features/ticket src/lib/i18n/messages
git commit -m "feat(ticket): show warehouse map with assigned dock highlighted"
```

---

### Task 8: Read-only map on the customer's booking detail

**Files:**
- Modify: `src/features/bookings/detail.tsx`
- Modify: `src/lib/i18n/messages/id/bookings.ts`
- Modify: `src/lib/i18n/messages/en/bookings.ts`
- Test: `src/features/bookings/detail-map.test.tsx`

**Interfaces:**
- Consumes: `<WarehouseMapView>` (Task 7), `fetchBookingMap` (Task 5), `GET /bookings/:id/map` (Task 4).

- [ ] **Step 1: Write the failing test**

```tsx
it('shows the map only when the booking has one', async () => {
  server.use(http.get('/api/bookings/b1/map', () => HttpResponse.json({ data: null })))
  renderDetail()
  expect(await screen.findByText('Jadwal')).toBeInTheDocument()
  expect(screen.queryByAltText('Denah gudang')).not.toBeInTheDocument()
})

it('shows the map when the dock has a point', async () => {
  server.use(http.get('/api/bookings/b1/map', () => HttpResponse.json({ data: { mapImageUrl: '/api/uploads/x.png', dockMapPoint: { x: 0.5, y: 0.5 }, docks: [{ dockCode: 'A1', x: 0.5, y: 0.5 }] } })))
  renderDetail()
  expect(await screen.findByAltText('Denah gudang')).toBeInTheDocument()
})
```

Follow the MSW setup already used in `src/features/bookings/booking-view.test.ts`.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/features/bookings/detail-map.test.tsx`
Expected: FAIL — no map rendered.

- [ ] **Step 3: Add the query and the block**

```tsx
const mapQuery = useQuery({
  queryKey: ['bookings', bookingId, 'map'],
  queryFn: () => fetchBookingMap(bookingId),
  enabled: Boolean(booking?.assignedDockId ?? booking?.dockCode),
})
```

Render `<WarehouseMapView map={mapQuery.data} />` only when `mapQuery.data` is non-null, placed after the details card.

Gate on the booking already having a dock so an unassigned booking does not fire a request that can only return `null`.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/features/bookings`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/bookings src/lib/i18n/messages
git commit -m "feat(bookings): show warehouse map on customer booking detail"
```

---

### Task 9: Full verification

**Files:** none.

- [ ] **Step 1: Typecheck all three projects**

Run: `npx tsc -p tsconfig.app.json --noEmit && npx tsc -p server/tsconfig.json --noEmit && npx tsc -p server/tsconfig.test.json --noEmit`
Expected: no output.

- [ ] **Step 2: Lint the changed files**

Run: `npx eslint server/src/modules/master server/src/modules/settings/uploads.ts server/src/modules/public-ticket server/src/modules/bookings/routes.ts server/test/warehouse-map.test.ts src/lib/map-points.ts src/lib/image-downscale.ts src/features/master/warehouse-map-section.tsx src/features/ticket/warehouse-map.tsx src/features/bookings/detail.tsx`
Expected: 0 errors.

- [ ] **Step 3: Format**

Run: `npx prettier --check <the same file list>`
Expected: "All matched files use Prettier code style!"

- [ ] **Step 4: Run both suites**

Run: `npx vitest run && npx vitest run --config server/vitest.config.mts`
Expected: frontend 386+ passing, API 385+ passing, 0 failures.

- [ ] **Step 5: Commit any formatting fixes**

```bash
git add -A
git commit -m "chore: format warehouse map feature"
```

---

## Deferred (do not build in this plan)

- **Customer map browser with a warehouse selector** ("all warehouses, forbidden ones dimmed"). Needs a customer page that does not exist; the map component from Task 7 is already reusable with a `readOnly` prop when that page is built.
- **Gate-access map** for the "before the gate" moment. Different content (gate, truck lane, queue area), different data.
- **Dock status on the map** (occupied/free). That is the Dock Board's job; duplicating it creates two operational views that can disagree.
- **Map image versioning.** The stale flag plus an explicit confirmation is the chosen trade-off; per-image point sets were rejected as more machinery than the "warehouse rarely changes" answer justifies.
