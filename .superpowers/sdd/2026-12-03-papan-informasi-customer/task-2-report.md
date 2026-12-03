# Task 2 report — Server module: read, filter, mark read, admin CRUD

Status: **DONE**
Commit: `cfffc05 feat(info): customer board and admin CRUD endpoints` (branch `feat/papan-informasi`)

## What I implemented

One `infoRouter` at `/api/info` (mounted in `server/src/app.ts` directly after `reportsRouter`, before `notFoundHandler`), `requireAuth` on the router and a per-route guard, following the `reports` / `live-map` pattern. Success envelopes use `{ data: ... }` (`204` has no body); errors use the shared `http-error` helpers (`{ error: { code, message, details? } }`).

| # | Method | Path | Guard | Success | Errors |
|---|---|---|---|---|---|
| 1 | GET | `/api/info` | `requireExactRole('CUSTOMER')` | `200 { data: { operatingHours: { open, close }, items: [{ id, kind, title, body, publishedAt, expiresAt, isPinned, warehouseName, read, steps: [{ id, title, body, imageUrl, videoUrl }] }] } }` | 401, 403 |
| 2 | POST | `/api/info/:id/read` | `CUSTOMER` | `204` (idempotent `infoRead.upsert` on `itemId_userId`) | 401, 403, 400 (bad uuid, `VALIDATION_ERROR`), 404 (not visible / not existing) |
| 3 | GET | `/api/info/items` | `requireExactRole('ADMIN')` | `200 { data: [ ...all items incl. inactive/scheduled/expired, warehouseId, warehouseName, sortOrder, isPinned, isActive, createdAt, updatedAt, steps:[{id,sortOrder,title,body,imageUrl,videoUrl}] ] }` | 401, 403 |
| 4 | POST | `/api/info/items` | `ADMIN` | `201 { data: <item as #3> }`; item + steps in one `$transaction` | 400 (`VALIDATION_ERROR`, `INFO_VIDEO_INVALID`, `INFO_IMAGE_INVALID`), 404 (unknown `warehouseId`) |
| 5 | PATCH | `/api/info/items/:id` | `ADMIN` | `200 { data: <item as #3> }`; steps replaced wholesale (`deleteMany` + `createMany`) in one `$transaction` | 400, 404 (item or warehouse), 401, 403 |
| 6 | DELETE | `/api/info/items/:id` | `ADMIN` | `204` (steps + reads cascade) | 404, 401, 403 |

Behaviour matched to the brief/spec §9–§11:

- Visibility (all must hold): `isActive`, `publishedAt <= now`, `expiresAt IS NULL OR expiresAt > now`, `warehouseId IS NULL` **or** empty customer rule (unrestricted) **or** `warehouseId IN rule`. Built with `customerWarehouseRule` (via `warehouseRuleFor`); an empty rule adds **no** warehouse clause.
- Order: `isPinned DESC` → kind rank (ANNOUNCEMENT 0, HOURS 1, GUIDE 2) → `sortOrder ASC` → `publishedAt DESC` → `createdAt DESC`, sorted in JS (`Prisma` cannot order by enum rank), as the brief's note allows.
- `operatingHours` from `getSettings()` + `minuteToLabel`, never stored on items.
- `read` filtered by `user.id` from the session only; compound upsert `itemId_userId`.
- `createdById` always from `req.user.id`; a customer id is never read from the request.
- Validation: title 1..120; body ≤4000 and required for ANNOUNCEMENT/HOURS; GUIDE needs body or ≥1 step; steps forbidden on ANNOUNCEMENT/HOURS; ≤30 steps; each step needs at least one of title/body/imageUrl/videoUrl; video must start `https://` and ≤500; image must match `/^\/api\/uploads\/info-[A-Za-z0-9-]+\.(png|jpe?g)$/i` (exactly the brief's regex); `expiresAt > publishedAt` when both set; blank strings normalised to `null`; `publishedAt` omitted = DB default `now()`.
- PATCH merges body slots onto the stored row **before** validating, so changing kind to/from GUIDE is judged on the final state; `steps` untouched unless sent.
- Plain-text bodies (no HTML handling); nothing added beyond the brief.

## Tests added (all in `server/test/info.test.ts`; the 3 schema tests are untouched)

`GET /api/info`: future/expired/inactive hidden (expect `['Dock 3 perbaikan']`); restricted customer sees only global + own warehouse (`['Global','Gudang A']`); unrestricted customer sees all three; pinned → kind → sortOrder ordering; `operatingHours` = `{open:'08:00',close:'17:00'}`, `read:false`, `warehouseName`, step shapes; staff → 403.
`POST /:id/read`: read per customer + second POST still 204 and one row; hidden item → 404 with **no** row written; unknown uuid → 404; staff → 403.
Admin: list with steps + warehouse name; customer write → 403 and nothing created; create records `createdById` from session; `http://` video → 400 `INFO_VIDEO_INVALID`; foreign `/api/uploads/app-logo-…png` image → 400 `INFO_IMAGE_INVALID`; empty body / steps on HOURS → 400 `VALIDATION_ERROR`; blank guide / blank step → 400; `expiresAt <= publishedAt` → 400, unknown warehouse → 404; PATCH replaces steps wholesale; PATCH/DELETE missing id → 404, DELETE → 204 then 404.

Results: focused file **23/23 passed**; full server suite **42 files / 508 tests passed**; `npx tsc --noEmit -p server` clean.

## TDD evidence

RED — `npx vitest run --config server/vitest.config.mts server/test/info.test.ts` before any server module existed:

```
Tests  19 failed | 4 passed (23)
AssertionError: expected 404 to be 200
path: /api/info
```

Expected reason: every module test hit `notFoundHandler` because `/api/info` was not mounted. Three schema tests passed. The fourth was "404 for an item id that does not exist" — satisfied by the generic 404. It is kept as documentation of the contract; the detection of a wrong generic-404 implementation lives in the companion test, which also asserts `infoRead.count() === 0`, so an ungated upsert cannot pass.

GREEN — same command after implementing:

```
 Test Files  1 passed (1)
      Tests  23 passed (23)
```

Full suite: `npx vitest run --config server/vitest.config.mts server/test` → `Test Files 42 passed (42)`, `Tests 508 passed (508)`.

## Files changed

- Added `server/src/modules/info/routes.ts` (router, guards, CRUD, mark-read).
- Added `server/src/modules/info/payload.ts` (visibility `where`, display sort, customer payload, admin list, shared `adminInfoSelect`).
- Added `server/src/modules/info/validate.ts` (zod schema, per-kind rules, video/image/expiry checks, PATCH input).
- Modified `server/src/app.ts` (import + mount).
- Modified `server/test/info.test.ts` (+19 tests, existing 3 kept verbatim).
- Not committed on purpose: `.agents/.engram/agent-hook-cache.json` (machine-local churn from tooling).

## Self-review findings

Fixed during review:
- Dropped a redundant second image check (`uploadedFileName` on top of a regex that already pins `info-`); the brief names only the regex.
- Stopped `validateInfo` from defaulting `publishedAt` to its own `now`; an omitted value now falls to the DB's `now()` default, and PATCH always passes the stored value, so the expiry comparison and the stored timestamp use one clock.
- Factored the three-times-copied admin select into `adminInfoSelect` reused by `infoItemById`.
- Rewrote two comment blocks that were misleading (router structure rationale; Prisma `where` blaming).
- Trimmed the test's `createdAt`-tie assertions: the seeded rows share a timestamp, so "newest published first" cannot be distinguished from insertion order. That assertion would have been vacuous, so it is not asserted.

Known during development (not a code defect): my first `where` builders attached the warehouse scope in ways Prisma merged incorrectly. The final `visibilityWhere` keeps the four conditions flat and adds an `AND: [scope]` group only when the rule is non-empty; the restricted and unrestricted tests are what pin that down. The earlier JS-filter experiment was discarded.

## Concerns

1. **Route order vs brief.** The brief says `/items` routes registered before `/:id/read`. Since `/:id/read` is `POST` and `/items` is `GET`, they cannot collide; the mark-read route is placed with the other customer routes for readability. If a later reviewer reads the brief literally, this is the one deviation.
2. `PATCH` re-validates the merged row, so an old row that was created before a rule existed (e.g. an empty-body ANNOUNCEMENT seeded directly in tests) cannot be patched without fixing that field. Endpoints are new, so no such rows exist in production.
3. `INFO_VIDEO_INVALID` / `INFO_IMAGE_INVALID` are raised from `validate.ts`; the `details[].path` is `steps.<i>.<field>` so the Admin form can highlight the step. Fine to keep, but the client must read `details` to point at the right row.
4. Reads/visibility are computed with a `new Date()` per request; two requests a millisecond apart around an expiry boundary can disagree, which is inherent to a moving clock.
