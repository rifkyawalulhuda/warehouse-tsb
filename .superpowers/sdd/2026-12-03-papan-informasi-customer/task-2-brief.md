# Task 2 brief — Server module: read, filter, mark read, admin CRUD

From plan: docs/superpowers/plans/2026-12-03-papan-informasi-customer.md

## Files
- Create: `server/src/modules/info/routes.ts`, `server/src/modules/info/payload.ts`, `server/src/modules/info/validate.ts`
- Modify: `server/src/app.ts` (import + mount `app.use('/api/info', infoRouter)` before `notFoundHandler`)
- Test: `server/test/info.test.ts`

## Interfaces
- Consumes: `customerWarehouseRule(customerId)` and `warehouseAllowed(rule, warehouseId)` from `server/src/modules/customers/warehouses.ts`; `getSettings()` from `server/src/lib/settings.ts`; `minuteToLabel` from `server/src/lib/time.ts`; `requireAuth`, `requireExactRole` from `server/src/middleware/auth`; `parse`, `badRequest`, `notFound` from `server/src/lib/*`.
- Produces: `GET /api/info`, `POST /api/info/:id/read`, `GET|POST /api/info/items`, `PATCH|DELETE /api/info/items/:id`.

## Visibility rule (spec §9) — every condition must hold
1. `isActive`
2. `publishedAt <= now`
3. `expiresAt IS NULL OR expiresAt > now`
4. `warehouseId IS NULL` OR customer rule is empty (unrestricted) OR `warehouseId IN rule`

Order: `isPinned DESC`, kind rank (ANNOUNCEMENT 0, HOURS 1, GUIDE 2), `sortOrder ASC`, `publishedAt DESC`, `createdAt DESC`.

## Steps

- [ ] **Step 1: Write the failing visibility tests** (in `server/test/info.test.ts`, seeded via `seedBase` + `loginCookie` like `live-map.test.ts`; two customers are already in the seed):

```ts
it('hides an item scheduled for the future and one already expired', ...)   // expect ['Dock 3 perbaikan']
it('shows only global items and items of the customer warehouses', ...)      // restricted to warehouse A → ['Global','Gudang A']
it('lets an unrestricted customer see warehouse-scoped items', ...)         // no customerWarehouse rows → all three
it('marks read per customer', ...)                                          // a.read true, b.read false, second POST still 204
it('returns 404 when marking an item the customer cannot see', ...)
```

- [ ] **Step 2: Run and verify they fail** — 404 on `/api/info`.

- [ ] **Step 3: Implement `payload.ts`** — `customerInfoItems({ userId, customerId })`, `visibleItemIds(...)` shared with the read route, `customerInfoPayload(items, settings)` returning `{ operatingHours: { open, close }, items }`.

- [ ] **Step 4: Implement `routes.ts`** — `infoRouter.use(requireAuth)`; `customerOnly = requireExactRole('CUSTOMER')`, `adminOnly = requireExactRole('ADMIN')`; `/items` routes registered before `/:id/read`; read uses `infoRead.upsert` on the composite key `itemId_userId`; admin write replaces steps inside `$transaction` (`deleteMany` + `createMany`).

- [ ] **Step 5: Implement `validate.ts`** — zod schema per spec §10, plus `INFO_VIDEO_INVALID` (non-`https://`) and `INFO_IMAGE_INVALID` (not `/^\/api\/uploads\/info-[A-Za-z0-9-]+\.(png|jpe?g)$/i`). Body empty on ANNOUNCEMENT/HOURS → 400. GUIDE with empty body AND zero steps → 400. Steps on ANNOUNCEMENT/HOURS → 400. `expiresAt <= publishedAt` → 400. Steps > 30 → 400. Step with no title/body/image/video → 400.

- [ ] **Step 6: Admin tests** — CUSTOMER POST /items → 403; http video → 400 `INFO_VIDEO_INVALID`; update replaces steps wholesale.

- [ ] **Step 7: Commit** `feat(info): customer board and admin CRUD endpoints`.

## Notes from the controller
- Follow `server/src/modules/reports/routes.ts` for the "per-route guard, one router" pattern and `server/src/modules/live-map/routes.ts` for response shape (`res.json({ data })` vs plain body — use whichever those modules use, consistently).
- Prisma cannot order by an enum rank directly; either use `orderBy` array where possible or sort the fetched rows in JS (a few dozen rows).
