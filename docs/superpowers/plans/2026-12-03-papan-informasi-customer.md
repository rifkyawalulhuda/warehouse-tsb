# Papan Informasi Customer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Admin-managed information board (announcements, office hours, step-by-step guides with images and video links) that the Customer reads as a card on `/home`.

**Architecture:** Three tables (`info_items`, `info_steps`, `info_reads`) behind one `infoRouter` at `/api/info` with per-route guards (the pattern `reports/routes.ts` uses). The customer payload is filtered and ordered on the server against the customer's warehouse rule from `customerWarehouses`; the client renders it as-is. The dock operating hours are read from `warehouse_settings` and never copied into an item.

**Tech Stack:** Express + Prisma (PostgreSQL) + Zod on the server, React 19 + TanStack Query + TanStack Router + Tailwind on the client, Vitest for both suites.

**Spec:** `docs/superpowers/specs/2026-12-03-papan-informasi-customer-design.md`

## Global Constraints

- Writes are `ADMIN` only. Reads for customers use `requireExactRole('CUSTOMER')`; identity comes from the session.
- Image upload: PNG/JPEG, 2 MB, server-named `info-<timestamp>-<hex>.<ext>`, URL under `/api/uploads/`.
- Video is a link (`https://`, ≤ 500 chars), never an upload.
- Item body is plain text; newlines preserved; no HTML rendering.
- Body is required for `ANNOUNCEMENT` and `HOURS`; `GUIDE` may have an empty body only if it has at least one step.
- Steps: max 30. `HOURS` and `ANNOUNCEMENT` may have zero steps.
- Every user-facing string goes through `useT()` with keys added to **both** `id` and `en` dictionaries.
- Never edit an applied migration; add a new one. Verify with `information_schema.columns`, not with `migrate deploy`'s exit code.
- Stop `npm run dev` before `npx prisma generate` (`EPERM` on the engine DLL).
- Server errors use the helpers in `server/src/lib/http-error.ts`; new code style: `INFO_ITEM_NOT_FOUND`, `INFO_VIDEO_INVALID`, `INFO_IMAGE_INVALID`.
- All times are UTC in the database and rendered with the project's `formatDateShort` / `formatDateTime` helpers.

## Review Focus

1. **A guide image disappears after 24 hours.** Expected: the image stays as long as its step exists. Owned by Task 3 (`pruneOrphanUploads` lists `info_steps.image_url`) and pinned by a test there.
2. **A customer restricted to warehouse A sees warehouse B's announcement.** Expected: only global items and warehouse A's. Owned by Task 2.
3. **An item published for next Monday shows today.** Expected: hidden until `published_at`. An item whose `expires_at` just passed disappears. Owned by Task 2.
4. **Opening one announcement removes every customer's "BARU" dot.** Expected: only the reader's. Owned by Task 2 (`info_reads` is per user) and Task 2's read test with two customers.
5. **An info-board failure leaves `/home` blank.** Expected: the rest of the dashboard renders; the card shows its own retry. Owned by Task 6.

---

### Task 1: Schema, enum, migration

**Files:**
- Modify: `server/prisma/schema.prisma` (append models; add back-relations on `User`, `Warehouse`)
- Create: `server/prisma/migrations/20261203100000_add_info_board/migration.sql`
- Test: `server/test/info.test.ts` (new file, the `describe` in Step 5)

**Interfaces:**
- Produces: `prisma.infoItem`, `prisma.infoStep`, `prisma.infoRead`; enum `InfoKind { ANNOUNCEMENT, HOURS, GUIDE }`; `Customer.warehouseIds` is **not** added here (read it via `customerWarehouseRule`).

- [ ] **Step 1: Add the enum and models**

Append to `schema.prisma`:

```prisma
enum InfoKind {
  ANNOUNCEMENT
  HOURS
  GUIDE
}

/// Satu baris = satu informasi yang dibaca customer di Beranda.
/// `warehouse_id` null berarti berlaku untuk semua gudang.
model InfoItem {
  id            String   @id @default(uuid()) @db.Uuid
  kind          InfoKind
  title         String   @db.VarChar(120)
  body          String   @default("") @db.VarChar(4000)
  warehouseId   Int?     @map("warehouse_id")
  sortOrder     Int      @default(0) @map("sort_order")
  isPinned      Boolean  @default(false) @map("is_pinned")
  isActive      Boolean  @default(true) @map("is_active")
  publishedAt   DateTime @default(now()) @map("published_at") @db.Timestamptz(3)
  expiresAt     DateTime? @map("expires_at") @db.Timestamptz(3)
  createdById   String?  @map("created_by_id") @db.Uuid
  createdAt     DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt     DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  warehouse Warehouse?   @relation(fields: [warehouseId], references: [id], onDelete: Cascade)
  createdBy User?        @relation("InfoItemAuthor", fields: [createdById], references: [id], onDelete: SetNull)
  steps     InfoStep[]
  reads     InfoRead[]

  @@index([kind, isActive, publishedAt])
  @@map("info_items")
}

/// Satu langkah panduan. Gambar/video opsional per langkah.
model InfoStep {
  id        String   @id @default(uuid()) @db.Uuid
  itemId    String   @map("item_id") @db.Uuid
  sortOrder Int      @map("sort_order")
  title     String?  @db.VarChar(120)
  body      String?  @db.VarChar(2000)
  imageUrl  String?  @map("image_url") @db.VarChar(255)
  videoUrl  String?  @map("video_url") @db.VarChar(500)

  item InfoItem @relation(fields: [itemId], references: [id], onDelete: Cascade)

  @@index([itemId, sortOrder])
  @@map("info_steps")
}

/// "Sudah dibaca" milik satu akun; menghapus item menghapus catatannya.
model InfoRead {
  itemId  String   @map("item_id") @db.Uuid
  userId  String   @map("user_id") @db.Uuid
  readAt  DateTime @default(now()) @map("read_at") @db.Timestamptz(3)

  item InfoItem @relation(fields: [itemId], references: [id], onDelete: Cascade)
  user User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([itemId, userId])
  @@index([userId])
  @@map("info_reads")
}
```

Add to `model User`:

```prisma
  infoItems      InfoItem[] @relation("InfoItemAuthor")
  infoReads      InfoRead[]
```

Add to `model Warehouse`:

```prisma
  infoItems      InfoItem[]
```

- [ ] **Step 2: Write the migration by hand**

Create `server/prisma/migrations/20261203100000_add_info_board/migration.sql` with the `CREATE TYPE "InfoKind"` and three `CREATE TABLE` statements plus indexes, matching the models exactly (column names snake_case per `@map`).

- [ ] **Step 3: Apply and regenerate**

Run (dev server stopped): `cd server; npx prisma migrate deploy; npx prisma generate`
Expected: both succeed. Then run:
```sql
SELECT column_name FROM information_schema.columns WHERE table_name = 'info_items';
```
Expected: 13 rows. Do not trust `migrate deploy`'s "up to date" alone.

- [ ] **Step 4: Add the new tables to the test reset**

In `server/test/helpers.ts`, add `info_reads, info_steps, info_items` to the `TRUNCATE` list (before `users` and `warehouses`).

- [ ] **Step 5: Write and run the schema test**

In `server/test/info.test.ts`, follow the preamble of `server/test/live-map.test.ts`:

```ts
it('creates an announcement with production defaults', async () => {
  const item = await prisma.infoItem.create({
    data: { kind: 'ANNOUNCEMENT', title: 'Dock 3 perbaikan', body: 'Gunakan dock 2.' },
  })
  expect(item.isActive).toBe(true)
  expect(item.isPinned).toBe(false)
  expect(item.warehouseId).toBeNull()
})
```

Run: `cd server; npx vitest run test/info.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add server/prisma server/test/helpers.ts server/test/info.test.ts
git commit -m "feat(info): add information board schema"
```

---

### Task 2: Server module — read, filter, mark read, admin CRUD

**Files:**
- Create: `server/src/modules/info/routes.ts`
- Create: `server/src/modules/info/payload.ts`
- Create: `server/src/modules/info/validate.ts`
- Modify: `server/src/app.ts:19` (import) and `:70` (mount)
- Test: `server/test/info.test.ts`

**Interfaces:**
- Consumes: `customerWarehouseRule(customerId)` and `warehouseAllowed(rule, warehouseId)` from `server/src/modules/customers/warehouses.ts`; `getSettings()` from `server/src/lib/settings.ts`; `minuteToLabel` from `server/src/lib/time.ts`.
- Produces: `GET /api/info`, `POST /api/info/:id/read`, `GET|POST /api/info/items`, `PATCH|DELETE /api/info/items/:id`.

- [ ] **Step 1: Write the failing visibility tests**

```ts
it('hides an item scheduled for the future and one already expired', async () => {
  // three items: past-published, future-published, expired yesterday
  const res = await request(app).get('/api/info').set('Cookie', customer.cookie)
  expect(res.body.items.map((i: any) => i.title)).toEqual(['Dock 3 perbaikan'])
})

it('shows only global items and items of the customer warehouses', async () => {
  // customer restricted to warehouse A; items global / A / B
  const res = await request(app).get('/api/info').set('Cookie', customerA.cookie)
  expect(res.body.items.map((i: any) => i.title).sort()).toEqual(['Global', 'Gudang A'])
})

it('marks read per customer', async () => {
  await request(app).post(`/api/info/${id}/read`).set('Cookie', a.cookie).expect(204)
  const a = await request(app).get('/api/info').set('Cookie', a.cookie)
  const b = await request(app).get('/api/info').set('Cookie', b.cookie)
  expect(a.body.items[0].read).toBe(true)
  expect(b.body.items[0].read).toBe(false)
  await request(app).post(`/api/info/${id}/read`).set('Cookie', a.cookie).expect(204)
})

it('returns 404 when marking an item the customer cannot see', async () => {
  // item scoped to warehouse B, customer restricted to A
  await request(app).post(`/api/info/${id}/read`).set('Cookie', customerA.cookie).expect(404)
})
```

- [ ] **Step 2: Run and verify they fail**

Run: `cd server; npx vitest run test/info.test.ts`
Expected: FAIL, 404 on `/api/info`.

- [ ] **Step 3: Implement the payload filter**

`server/src/modules/info/payload.ts`:

- `type InfoPayloadOptions = { userId: string; customerId: string | null }`
- `export async function customerInfoItems(options: InfoPayloadOptions)`: reads `customerWarehouseRule` when `customerId` is set (otherwise `[]` = unrestricted), builds the `where` clause from spec §9, selects `reads: { where: { userId }, select: { readAt: true }, take: 1 }` and `warehouse: { select: { name: true } }`, orders in SQL by `isPinned DESC`, a `CASE kind` ordering (ANNOUNCEMENT 0, HOURS 1, GUIDE 2), `sortOrder ASC`, `publishedAt DESC`, `createdAt DESC` (use `orderBy` array; if Prisma cannot express the enum rank, fetch and sort in JS — sort is at most a few dozen rows).
- `export async function visibleItemIds(...)` reused by the read route so the 404 check and the list use one rule.
- `export function customerInfoPayload(items, settings)` returns `{ operatingHours: { open: minuteToLabel(settings.operatingStartMinute), close: minuteToLabel(settings.operatingEndMinute) }, items }`.

- [ ] **Step 4: Implement the routes**

`server/src/modules/info/routes.ts`, mounted at `app.use('/api/info', infoRouter)` in `app.ts` before `notFoundHandler`:

- `const customerOnly = requireExactRole('CUSTOMER')`, `const adminOnly = requireExactRole('ADMIN')`, `infoRouter.use(requireAuth)`.
- Register `/items` routes before `/:id/read`.
- `GET /` → list + payload.
- `POST /:id/read` → look up the item through the visibility rule; missing → `notFound('INFO_ITEM_NOT_FOUND')`; then `prisma.infoRead.upsert({ where: { itemId_userId: { itemId, userId } }, create: {...}, update: {} })`; 204.
- `GET /items` (admin) → all items with steps ordered by `sortOrder`, warehouse name, read count omitted.
- `POST /items` / `PATCH /items/:id` (admin) → validate, then `$transaction` writing the item and replacing steps (`deleteMany` + `createMany`).
- `DELETE /items/:id` (admin) → 204; steps and reads cascade.

- [ ] **Step 5: Implement validation**

`server/src/modules/info/validate.ts` with a zod schema mirroring spec §10; `validateInfoItem(kind, data)` throws `badRequest('VALIDATION_ERROR', ...)` for:

- empty title on any kind; empty body on `ANNOUNCEMENT`/`HOURS`
- `GUIDE` with empty body **and** zero steps
- steps on `ANNOUNCEMENT`/`HOURS`
- `expiresAt <= publishedAt`
- step count > 30
- a step with no title, body, image and video
- `videoUrl` not starting with `https://` → `badRequest('INFO_VIDEO_INVALID', ...)`
- `imageUrl` not matching `/^\/api\/uploads\/info-[A-Za-z0-9-]+\.(png|jpe?g)$/i` → `badRequest('INFO_IMAGE_INVALID', ...)`

- [ ] **Step 6: Write and run the admin tests**

```ts
it('rejects a customer writing an item', async () => {
  await request(app).post('/api/info/items').set('Cookie', customer.cookie)
    .send({ kind: 'ANNOUNCEMENT', title: 'x', body: 'y' }).expect(403)
})

it('rejects an http video link', async () => {
  const res = await request(app).post('/api/info/items').set('Cookie', admin.cookie)
    .send({ kind: 'GUIDE', title: 'Cara pakai', body: '', steps: [{ body: 'Langkah', videoUrl: 'http://x' }] })
  expect(res.status).toBe(400)
  expect(res.body.code).toBe('INFO_VIDEO_INVALID')
})

it('replaces steps wholesale on update', async () => {
  // create with 2 steps, PATCH with 1 step, expect exactly that one remains
})
```

Run: `cd server; npx vitest run test/info.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add server/src/modules/info server/src/app.ts server/test/info.test.ts
git commit -m "feat(info): customer board and admin CRUD endpoints"
```

---

### Task 3: Info image upload and orphan-prune registration

**Files:**
- Modify: `server/src/modules/settings/uploads.ts` (after the avatar route)
- Modify: `server/src/jobs/uploads.ts:33-52`
- Test: `server/test/info.test.ts`

**Interfaces:**
- Consumes: `handleUpload(prefix)`, `rawImage` from `uploads.ts`.
- Produces: `PUT /api/uploads/info` → `{ url }`; `pruneOrphanUploads` treats `info_steps.image_url` as referenced.

- [ ] **Step 1: Write the failing prune test**

```ts
it('keeps an info step image and removes an unreferenced one', async () => {
  // write two files older than 24h into uploadsDir()
  // reference one from a step's imageUrl, then run pruneOrphanUploads()
  expect(await pruneOrphanUploads()).toEqual([orphanName])
})
```

Run: `cd server; npx vitest run test/info.test.ts -t "info step image"`
Expected: FAIL — the referenced file is deleted.

- [ ] **Step 2: Register the reference**

In `server/src/jobs/uploads.ts`, extend the `Promise.all` with `prisma.infoStep.findMany({ where: { imageUrl: { not: null } }, select: { imageUrl: true } })` and add `...steps.map((step) => uploadedFileName(step.imageUrl))` to `referenced`. Update the doc comment to name the fifth kind.

- [ ] **Step 3: Add the upload route**

```ts
uploadsRouter.put('/info', requireAuth, requireExactRole('ADMIN'), rawImage, handleUpload('info'))
```

- [ ] **Step 4: Run the tests**

Run: `cd server; npx vitest run test/info.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/modules/settings/uploads.ts server/src/jobs/uploads.ts server/test/info.test.ts
git commit -m "feat(info): guide image upload and prune registration"
```

---

### Task 4: Client API types and endpoints

**Files:**
- Modify: `src/lib/api/types.ts` (append)
- Modify: `src/lib/api/endpoints.ts` (append)
- Test: `src/lib/api/endpoints` has no test file today; behaviour is covered in Task 6.

**Interfaces:**
- Produces:

```ts
export type InfoKind = 'ANNOUNCEMENT' | 'HOURS' | 'GUIDE'
export type InfoStep = { id: string; sortOrder: number; title: string | null; body: string | null; imageUrl: string | null; videoUrl: string | null }
export type InfoItem = { id: string; kind: InfoKind; title: string; body: string; warehouseId: number | null; warehouseName: string | null; sortOrder: number; isPinned: boolean; isActive: boolean; publishedAt: string; expiresAt: string | null; createdAt: string; updatedAt: string; steps: InfoStep[]; read?: boolean }
export type InfoBoard = { operatingHours: { open: string; close: string }; items: InfoItem[] }
export type InfoItemInput = { kind: InfoKind; title: string; body: string; warehouseId?: number | null; sortOrder?: number; isPinned?: boolean; isActive?: boolean; publishedAt?: string; expiresAt?: string | null; steps: { title?: string | null; body?: string | null; imageUrl?: string | null; videoUrl?: string | null }[] }
```

- [ ] **Step 1: Append the types and endpoints**

Endpoints: `fetchInfoBoard()`, `markInfoRead(id)`, `fetchInfoItems()`, `createInfoItem(input)`, `updateInfoItem(id, input)`, `deleteInfoItem(id)`, `uploadInfoImage(file: Blob)` (same `putData` shape as `uploadAvatar`).

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/api
git commit -m "feat(info): client types and endpoints"
```

---

### Task 5: Admin page `/info-board`

**Files:**
- Create: `src/features/info-board/index.tsx`
- Create: `src/features/info-board/components/item-dialog.tsx`
- Create: `src/features/info-board/components/steps-editor.tsx`
- Create: `src/routes/_authenticated/info-board.tsx`
- Modify: `src/components/layout/data/sidebar-data.ts` (admin group "management", `Megaphone` icon, after `nav.settings`)
- Modify: `src/lib/i18n/messages/id/*.ts` and `en/*.ts`
- Test: `src/features/info-board/index.test.tsx`

**Interfaces:**
- Consumes: Task 4 endpoints; `useT()`; the dialog/field components used by `src/features/users/edit-user-dialog.tsx`.
- Produces: route `/info-board` (ADMIN only).

- [ ] **Step 1: Write the failing list test**

```tsx
it('shows a scheduled item as "terjadwal" and an expired one as "kedaluwarsa"', async () => {
  // render with two items whose publishedAt is tomorrow / expiresAt is yesterday
  expect(await screen.findByText('Terjadwal')).toBeInTheDocument()
  expect(await screen.findByText('Kedaluwarsa')).toBeInTheDocument()
})
```

Run: `npx vitest run src/features/info-board`
Expected: FAIL, module not found.

- [ ] **Step 2: Build the route**

```tsx
export const Route = createFileRoute('/_authenticated/info-board')({
  component: InfoBoardPage,
})
```

`InfoBoardPage` wraps with `RequireAuth roles={['ADMIN']}` and `Main` with `PageHeader` (title `infoBoard.title`, description `infoBoard.description`, primary button `infoBoard.create`). Re-run the dev server or `npm run build` once so `routeTree.gen.ts` picks up the file.

- [ ] **Step 3: Build the table and status helper**

`infoItemStatus(item, now): 'active' | 'scheduled' | 'expired' | 'inactive'` — check `isActive` first, then `publishedAt > now` → scheduled, then `expiresAt <= now` → expired. Columns: kind, title, warehouse (name or "Semua gudang"), status badge, `sortOrder`, actions (edit, delete). Empty state links to the create dialog.

- [ ] **Step 4: Build the dialog and step editor**

Dialog fields: kind (Select), title, body (Textarea), warehouse (Select of "Semua" + `useWarehouses()`), pinned switch, active switch, `publishedAt` date-time input, `expiresAt` date-time input. When kind is `GUIDE`, render `StepsEditor` (add / remove / move up / move down; each step: title, body, image picker with preview uploading via `uploadInfoImage`, video URL input). Confirm before saving when the kind changes away from `GUIDE` and steps exist. Show field errors returned by `VALIDATION_ERROR` next to the field named in `path`.

- [ ] **Step 5: Add the menu entry and dictionary keys**

Menu key `nav.infoBoard` ("Papan Informasi" / "Information Board"). Dictionary keys under `infoBoard.*` for every string in this task.

- [ ] **Step 6: Run the tests and type-check**

Run: `npx vitest run src/features/info-board; npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 7: Commit**

```bash
git add src/features/info-board src/routes/_authenticated/info-board.tsx src/components/layout/data/sidebar-data.ts src/lib/i18n src/routeTree.gen.ts
git commit -m "feat(info): admin information board page"
```

---

### Task 6: Customer card on `/home`

**Files:**
- Create: `src/features/info-board/components/info-card.tsx` (customer card; put it here so the feature owns both surfaces)
- Create: `src/features/info-board/components/info-sheet.tsx`
- Modify: `src/features/customer-dashboard/index.tsx:129` (insert `<InfoCard />` between `NextBookingCard`/`NextBookingEmpty` and the grid)
- Modify: `src/lib/i18n/messages/{id,en}/*.ts`
- Test: `src/features/info-board/info-card.test.tsx`

**Interfaces:**
- Consumes: `fetchInfoBoard()`, `markInfoRead(id)`.
- Produces: `<InfoCard />`, no props.

- [ ] **Step 1: Write the failing tests**

```tsx
it('does not break the dashboard when the board request fails', async () => {
  // mock fetchInfoBoard to reject; render the dashboard with other queries mocked
  expect(await screen.findByText('Papan Informasi')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Coba lagi' })).toBeInTheDocument()
})

it('shows the NEW dot only for an unread announcement and clears it after opening', async () => {
  // two items: announcement unread, guide unread
  expect(screen.getAllByLabelText('Baru')).toHaveLength(1)
  await user.click(screen.getByText('Dock 3 perbaikan'))
  expect(markInfoRead).toHaveBeenCalledWith('ann-1')
})
```

Run: `npx vitest run src/features/info-board/info-card.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 2: Implement `InfoCard`**

`useQuery({ queryKey: ['info'], queryFn: fetchInfoBoard, staleTime: 60_000, refetchOnWindowFocus: true })`. Body: hours row (`infoBoard.hours` with `{ open, close }`), up to three items (`items.slice(0, 3)` already ordered by the server; unread announcements first is a stable client sort by `read` only), each row a button opening the sheet, "Lihat semua" (`infoBoard.viewAll`) when `items.length > 3`. Loading: three skeleton rows. Error: one line plus a retry button calling `refetch`. Empty: hours row plus `infoBoard.empty`. Never throw.

- [ ] **Step 3: Implement `InfoSheet`**

Sheet with title, kind badge, date line (`formatDateShort` for `expiresAt`, label `infoBoard.validUntil`), body with `whitespace-pre-line`, then numbered steps. A step's image renders `<img>` with `loading="lazy"` and alt from the step title; its video renders a link (`target="_blank"`, `rel="noreferrer"`) labelled `infoBoard.watchVideo`. On open: if `item.kind === 'ANNOUNCEMENT' && !item.read`, optimistically set `read: true` in the `['info']` cache, call `markInfoRead(item.id)`, and on rejection roll back with `setQueryData`.

- [ ] **Step 4: Insert into the dashboard**

Place `<InfoCard />` after the `next ? <NextBookingCard/> : <NextBookingEmpty/>` block and before the `grid` div at line 129.

- [ ] **Step 5: Add dictionary keys and run the tests**

Run: `npx vitest run src/features/info-board src/features/customer-dashboard; npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 6: Check the dictionary parity and screenshot**

Run: `npx vitest run src/lib/i18n`
Expected: PASS. Then start the dev server, sign in as a customer with one seeded announcement and one guide, and capture `/home` at 375 px and 1280 px.

- [ ] **Step 7: Commit**

```bash
git add src/features/info-board src/features/customer-dashboard src/lib/i18n
git commit -m "feat(info): information board card on customer dashboard"
```

---

## Self-review notes

- Spec §9 "warehouse rule empty = unrestricted" is covered by Task 2's second test only through a restricted customer; add one assertion there that an unrestricted customer sees the warehouse-scoped item too.
- Spec §12 "unread announcements first within kind" is client-side (Step 2) because the server cannot rank by `read` without a join on the reader; this is stated in the step.
- Spec §13's "two conditions" for `imageUrl` is Task 2 Step 5.
- Spec §15 item 8 (manual check) is Task 6 Step 6.
