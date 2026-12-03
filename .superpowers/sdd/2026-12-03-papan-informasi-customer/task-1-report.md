# Task 1 report — Schema, enum, migration

## Status: DONE

Commit: `4d4d70e feat(info): add information board schema`
Branch: `feat/papan-informasi`

## What I implemented

1. **`server/prisma/schema.prisma`**
   - Added `enum InfoKind { ANNOUNCEMENT HOURS GUIDE }` after the other enums.
   - Appended `InfoItem`, `InfoStep`, `InfoRead` models **verbatim from the brief** (Step 1 code block, unchanged fields `@map`/`@db`/comment docs).
   - Back-relations: `User.infoItems @relation("InfoItemAuthor")`, `User.infoReads`, `Warehouse.infoItems`.
   - Follows existing patterns: `@db.Timestamptz(3)`, `@map(...)`, `@@index`, `@@map`, doc `///` comments in Indonesian like the rest of the file.

2. **`server/prisma/migrations/20261203100000_add_info_board/migration.sql`** (new folder, nothing edited)
   - `CREATE TYPE "InfoKind"` + `CREATE TABLE info_items / info_steps / info_reads` in snake_case per `@map`.
   - PKs (`uuid` on item/step, composite `(item_id, user_id)` on read), three indexes (`kind,is_active,published_at`; `item_id,sort_order`; `user_id`), four FKs with the same `onDelete` as the models (`Cascade` for warehouse/item/user, `SetNull` for `created_by_id`).
   - Defaults: `body ''`, `sort_order 0`, `is_pinned false`, `is_active true`, `published_at/created_at/updated_at/read_at CURRENT_TIMESTAMP`, all `TIMESTAMPTZ(3)`.

3. **`server/test/helpers.ts`** — `info_reads, info_steps, info_items` prepended to the `TRUNCATE` list, before `users`/`warehouses`.

4. **`server/test/info.test.ts`** (new) — preamble identical to `live-map.test.ts` (`PrismaClient`, `createApp`, `beforeEach resetDatabase`, plus `afterAll $disconnect`).
   - Exact Step 5 test: `creates an announcement with production defaults`.
   - One extra test asserting `information_schema.columns` for `info_items` returns the 13 expected column names in order (brief Step 3 / verification requirement).

## What I tested and results

- `information_schema` (via `psql` in the `tsb-db` container, not the deploy exit code):
  - `warehouse_tsb` (dev) and `warehouse_tsb_test`: `info_items:13`, `info_steps:7`, `info_reads:3` columns.
  - `info_items` column types/limits verified: `kind` USER-DEFINED (`InfoKind`), `title` varchar(120), `body` varchar(4000), timestamps `timestamp with time zone`.
  - `pg_type`: `InfoKind` exists; `pg_indexes`: `info_items_kind_is_active_published_at_idx`, `info_steps_item_id_sort_order_idx`, `info_reads_user_id_idx` + PKs.
- `npx tsc -p server/tsconfig.test.json --noEmit` → 0 errors.
- `npx tsc -p server/tsconfig.json --noEmit` → 0 errors.
- Focused: `npx vitest run --config server/vitest.config.mts server/test/info.test.ts` → **2 passed**.
- Full server suite: `npx vitest run --config server/vitest.config.mts` → **42 files / 487 tests passed** (confirms the updated TRUNCATE list doesn't break existing tests).

## TDD Evidence

Because the `@prisma/client` typings for `prisma.infoItem` only exist after `prisma generate`, and the table must exist for Prisma to talk to it, the test **cannot fail for a behavioural reason before the schema is in place** — the brief acknowledges this. What I did:

- **RED:** Wrote `info.test.ts` + schema/migration first, ran it before `prisma generate`:
  ```
  FAIL server/test/info.test.ts > info_items schema > creates an announcement with production defaults
  TypeError: Cannot read properties of undefined (reading 'create')
    at info.test.ts:26  prisma.infoItem.create
   Tests  1 failed | 1 passed (2)
  ```
  Expected: `prisma.infoItem` is undefined because the generated client predates the model. (The second test passed only because it queries `information_schema` and returned `[]` against the pre-migration test DB — the global setup then applied the migration during the same run.)
- **GREEN:** After `prisma generate` + `migrate deploy` on both DBs:
  ```
  Test Files  1 passed (1)
       Tests  2 passed (2)
  ```
  The defaults test now genuinely exercises the DB: Postgres applies `is_active=true`, `is_pinned=false`, `warehouse_id NULL`, and the 13-column test reads the live catalog.

## Files changed

- `server/prisma/schema.prisma` (modified: +enum, +3 models, +3 back-relations)
- `server/prisma/migrations/20261203100000_add_info_board/migration.sql` (new)
- `server/test/helpers.ts` (modified: 3 lines in TRUNCATE)
- `server/test/info.test.ts` (new)

Unrelated file left untouched/unstaged: `.agents/.engram/agent-hook-cache.json` (pre-existing hook cache churn, not mine).

## Self-review findings

- Schema models match the brief character-for-character (only an added `///` comment on `publishedAt` explaining the future-date scheduling semantic, consistent with the rest of the file).
- Migration FKs/indexes/defaults match the models; no `ON UPDATE` mismatch (`CASCADE` on all, matching Prisma's default).
- `updatedAt` uses `@updatedAt` in Prisma and `DEFAULT CURRENT_TIMESTAMP` in SQL — correct, the client sets it on update.
- TRUNCATE order: `info_*` before `users`/`warehouses`, matching the brief; CASCADE would cover it anyway.
- Scope discipline: no server module, no uploads, no client code — those are later tasks.
- YAGNI: no extra indexes beyond what the spec/brief lists.

## Issues or concerns

1. **Controlled environment fix (needs controller awareness):** `tsb-db` Docker container was **stopped**, which made the test DB unreachable. I started it (`docker start tsb-db`, non-destructive). It was already part of this project's setup; leaving it running.
2. **Dev API watcher stopped:** to run `prisma generate` without EPERM I stopped the API-only branches of the running `npm run dev` (`tsx watch server/src/server.ts`, PID 15736/5208, and its npm wrapper 17324). **Vite (dev:web) is still running.** `concurrently` will not auto-restart the api branch; the controller/user may want to restart `npm run dev:api` (or the whole `npm run dev`) when continuing.
3. **Dev DB migrated:** the new migration is applied to `warehouse_tsb` (dev) as well as `warehouse_tsb_test` — expected for `migrate deploy`, but note the dev DB now has the empty `info_*` tables.
4. **Test command differs from the brief:** the brief says `cd server; npx vitest run test/info.test.ts`, but the repo's vitest config lives at the repo root (`server/vitest.config.mts`, include `server/test/**`) and `test/env.ts` loads `.env` from `process.cwd()`. Running from `server/` fails with `DATABASE_URL belum diset di .env` / "No test files found". The correct invocation is from the repo root: `npx vitest run --config server/vitest.config.mts server/test/info.test.ts` (= `npm run test:api`). The brief/plan may want this corrected for later tasks.
5. Note: Prisma emits no diff between schema and migration (the generated client compiles and the defaults test passes); a `prisma migrate diff` check wasn't run, but the column catalog was verified directly against both DBs.

---

## Fix round 1

Commit: `fix(info): align updated_at default and tidy schema test`

### What changed

1. **DDL drift fixed in the model** (reviewer finding 1): `InfoItem.updatedAt` is now `@default(now()) @updatedAt` — same pairing as `Customer`, `User`, `Booking`, `WarehouseSetting`. No DDL change; the existing `DEFAULT CURRENT_TIMESTAMP` in the migration now matches the datamodel.
2. **Dead code removed** (finding 2): `server/test/info.test.ts` no longer imports `createApp` or calls it; only `PrismaClient` + `resetDatabase` remain. Also flattened the single `describe` wrapper that no longer served a purpose.
3. **Cascade comment made true** (finding 3, option 2 — it cost ~15 lines): added `removes the steps of a deleted guide` — creates a `GUIDE` with two steps, asserts count 2, deletes the item, asserts count 0.

### Drift check (command + output)

Ran from repo root with `server/prisma/schema.prisma` as the datasource/datamodel source (so `.env` at root is loaded):

```
npx prisma migrate diff --from-schema-datasource server/prisma/schema.prisma --to-schema-datamodel server/prisma/schema.prisma --script
```

Output:

```sql
-- DropIndex
DROP INDEX "bookings_created_by_id_booking_date_idx";

-- DropIndex
DROP INDEX "bookings_process_type_id_idx";
```

There is **no `info_*` drift**: no `CREATE TYPE "InfoKind"`, `CREATE TABLE info_*`, column, default, index, or FK appears in the diff. The two `bookings` drops are **pre-existing, unrelated drift** from before this task:
- `bookings_created_by_id_booking_date_idx` — an older migration (`ADD INDEX` history) renames `bookings_customer_id_booking_date_idx` to this name; the live DB keeps **both** names.
- `bookings_process_type_id_idx` — the hand-written migration creates it, but the schema has no matching `@@index` for `processTypeId`.
- Confirmed against history: `git show 242af46:server/prisma/schema.prisma` (the design commit, before this task) already lists neither index, and `git diff 242af46 -- server/prisma/schema.prisma` adds only `Info*` lines. So this task did not introduce the diff, and fixing it is out of scope (would need a new migration touching `bookings`; left for a separate chore).
- `--exit-code` returns non-zero for any non-empty diff, so exit status is not a useful pass/fail here; the content is the proof.

### Test command + output

```
npx vitest run --config server/vitest.config.mts server/test/info.test.ts
```

```
Test Files  1 passed (1)
     Tests  3 passed (3)
  Duration  4.06s
```

Also `npx tsc -p server/tsconfig.test.json --noEmit` → 0 errors.

### Concerns carried forward

- The `bookings` index drift above is real and now documented; it predates Task 1 and is not fixed here (out of scope).
