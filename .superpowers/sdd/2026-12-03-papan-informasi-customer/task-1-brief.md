# Task 1 brief — Schema, enum, migration

From plan: docs/superpowers/plans/2026-12-03-papan-informasi-customer.md

## Files
- Modify: `server/prisma/schema.prisma` (append models; add back-relations on `User`, `Warehouse`)
- Create: `server/prisma/migrations/20261203100000_add_info_board/migration.sql`
- Test: `server/test/info.test.ts` (new file)

## Interfaces
- Produces: `prisma.infoItem`, `prisma.infoStep`, `prisma.infoRead`; enum `InfoKind { ANNOUNCEMENT, HOURS, GUIDE }`.

## Steps

- [ ] **Step 1: Add the enum and models**

```prisma
enum InfoKind {
  ANNOUNCEMENT
  HOURS
  GUIDE
}

/// Satu baris = satu informasi yang dibaca customer di Beranda.
/// `warehouse_id` null berarti berlaku untuk semua gudang.
model InfoItem {
  id          String    @id @default(uuid()) @db.Uuid
  kind        InfoKind
  title       String    @db.VarChar(120)
  body        String    @default("") @db.VarChar(4000)
  warehouseId Int?      @map("warehouse_id")
  sortOrder   Int       @default(0) @map("sort_order")
  isPinned    Boolean   @default(false) @map("is_pinned")
  isActive    Boolean   @default(true) @map("is_active")
  publishedAt DateTime  @default(now()) @map("published_at") @db.Timestamptz(3)
  expiresAt   DateTime? @map("expires_at") @db.Timestamptz(3)
  createdById String?   @map("created_by_id") @db.Uuid
  createdAt   DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt   DateTime  @updatedAt @map("updated_at") @db.Timestamptz(3)

  warehouse Warehouse?  @relation(fields: [warehouseId], references: [id], onDelete: Cascade)
  createdBy User?       @relation("InfoItemAuthor", fields: [createdById], references: [id], onDelete: SetNull)
  steps     InfoStep[]
  reads     InfoRead[]

  @@index([kind, isActive, publishedAt])
  @@map("info_items")
}

model InfoStep {
  id        String  @id @default(uuid()) @db.Uuid
  itemId    String  @map("item_id") @db.Uuid
  sortOrder Int     @map("sort_order")
  title     String? @db.VarChar(120)
  body      String? @db.VarChar(2000)
  imageUrl  String? @map("image_url") @db.VarChar(255)
  videoUrl  String? @map("video_url") @db.VarChar(500)

  item InfoItem @relation(fields: [itemId], references: [id], onDelete: Cascade)

  @@index([itemId, sortOrder])
  @@map("info_steps")
}

model InfoRead {
  itemId String   @map("item_id") @db.Uuid
  userId String   @map("user_id") @db.Uuid
  readAt DateTime @default(now()) @map("read_at") @db.Timestamptz(3)

  item InfoItem @relation(fields: [itemId], references: [id], onDelete: Cascade)
  user User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([itemId, userId])
  @@index([userId])
  @@map("info_reads")
}
```

Add to `model User`: `infoItems InfoItem[] @relation("InfoItemAuthor")` and `infoReads InfoRead[]`.
Add to `model Warehouse`: `infoItems InfoItem[]`.

- [ ] **Step 2: Write the migration by hand** into `server/prisma/migrations/20261203100000_add_info_board/migration.sql` — `CREATE TYPE "InfoKind"`, three `CREATE TABLE`, the indexes, and the FKs, matching the models (snake_case per `@map`).

- [ ] **Step 3: Apply and regenerate.** Dev server stopped. `cd server; npx prisma migrate deploy; npx prisma generate`. Then confirm with `information_schema.columns` that `info_items` has 13 columns.

- [ ] **Step 4: Add the tables to the test reset.** In `server/test/helpers.ts`, add `info_reads, info_steps, info_items` to the `TRUNCATE` list (before `users` and `warehouses`).

- [ ] **Step 5: Write and run the schema test** in `server/test/info.test.ts`, preamble as `server/test/live-map.test.ts`:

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

Run `cd server; npx vitest run test/info.test.ts` → PASS.

- [ ] **Step 6: Commit** `feat(info): add information board schema`.

## Notes from the controller
- `db.Timestamptz(3)` requires the generator's Postgres preview provider settings already used by this schema; follow how `bookings` declares its timestamps.
- Test DB is `warehouse_tsb_test` (used by `server/test/global-setup.ts`). NEVER run destructive DDL against the dev database `warehouse_tsb`.
