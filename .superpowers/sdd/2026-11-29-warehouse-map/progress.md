# SDD ledger — plan: docs/superpowers/plans/2026-11-29-warehouse-map.md

Setup: worktree — none created; work continues on `main` as it has for every prior task in this session (commits `00386f5`..`db78b65` are all direct on main). Consent: user said "lanjut eksekusi" against a plan written for this repo.
Pre-flight: no blocking interface conflict found. Rows checked:
- Task 1 → 3, 4: schema columns `mapImageUrl`, `mapPointsStale`, `mapX`, `mapY` — names consistent across tasks.
- Task 3 → 4: `map.ts` exports `mapImageUrlSchema`, `assertMapPoint`; Task 4 adds `warehouseMapPayload` to the same file — no name clash.
- Task 5 → 6, 7, 8: `WarehouseMap`, `WarehouseMapEditor`, `fetchWarehouseMapEditor`, `fetchBookingMap`, `placePoint`, `isPlaced`, `fitWithin`, `downscaleImage` — names consistent.
- Task 7 → 8: `WarehouseMapView` — consistent.
- Task 6 test id `map-dock` vs `map-dock-assigned`: assigned marker uses the second id only, so `getAllByTestId('map-dock')` counts unassigned markers. Ruling pending verification when Task 7 is written.

Task 1: complete (commit 86e717f, tests: `npx vitest run --config server/vitest.config.mts server/test/warehouse-map.test.ts` → 2 passed; verified RED by dropping the columns, then GREEN after restoring)
Ruling: `prisma migrate dev` refuses to run (3 migrations modified after being applied, and one absent from the repo — both predate this work). Wrote the migration SQL by hand and applied it with `migrate deploy`, which is what CI and `global-setup.ts` use. Cost if wrong: the dev database and `schema.prisma` could drift; checked by `migrate status` at Task 9.
**Incident (fixed 2026-11-30):** to prove the Task 1 test could fail, I dropped the new columns — but in the **dev** database `warehouse_tsb`, not the test database. The later "restore" used `migrate deploy`, which reported success and did nothing, because `_prisma_migrations` already had the row: it matches migration names, never the DDL. `migrate status` then reported "21 migrations, schema up to date" while the columns were absent, and the checker screen died with `P2022: The column docks.map_x does not exist`. Fixed by applying the migration's DDL to `warehouse_tsb` directly (all statements are `IF NOT EXISTS`) and verifying with `information_schema.columns` plus the real `dock.findMany`/`warehouse.findMany` queries. The migration file itself was **not** edited — changing an applied migration changes its checksum and `migrate deploy` refuses it. Lesson recorded: verify RED against `warehouse_tsb_test`, and never trust `migrate deploy`'s exit code as proof the columns exist.
Ruling: stopped the `npm run dev` processes (PID 3008 tree) because `prisma generate` could not rename the locked query-engine DLL. Not restarted by the plan; see Task 9.
Task 2: complete (commit 25a17b2, 7 passed; RED first: 5 failed, `/warehouse-map` was 404 and a 5 MB logo answered 413)
Ruling: the 2 MB logo test asserts 400 `UPLOAD_TOO_LARGE` at 2.5 MB rather than 5 MB, because the existing 3 MB parser answers 413 `PAYLOAD_TOO_LARGE` before the size check ever runs. Asserting 5 MB → 400 would have tested the parser, not the business limit. Cost if wrong: the exact code a 5 MB logo gets is untested — it is 413, which is still a rejection.
Task 3: complete (commit eb52fa0, 21 passed; RED first: 12 failed with 404)
Ruling: the plan's `mapImageUrlSchema` was a zod refine inside `parse()`, which would have produced `VALIDATION_ERROR` instead of the specified `MAP_IMAGE_INVALID`. Replaced it with `assertMapImageUrl()`, matching `assertMapPoint()`. Cost if wrong: the image route reports a different error code than the plan text said — the test asserts the specified code, so the test would have caught it.
Task 4: complete (commit 298d05c, 31 passed in the file, 416 passed across 40 API files)
Ruling: the plan passed `booking.assignedDock?.warehouseId ?? DEFAULT_WAREHOUSE_ID`, which would have fallen back to warehouse 1 when no dock was assigned and returned a map for an unrelated warehouse. Changed to `?? null`; `warehouseMapPayload` returns null when the warehouse id is null. Cost if wrong: a booking with no dock gets no map — which is the specified behaviour and is covered by a test.
Task 5: complete (commit 1a61d74, 11 new tests pass, 397 frontend tests pass)
Ruling: adding `warehouseMap` to `PublicTicket` broke four ticket fixtures that build the type inline. Added `warehouseMap: null` to each rather than making the field optional — the server always sends it, so optional would let a consumer forget to handle a map that is actually there.
Task 6: complete (commit c0316b1, 6 new tests pass, 403 frontend tests pass)
Ruling: the plan said the component takes `map` as a prop so it is testable without a query client. It also needs `warehouseId` — without it the "no image yet" text could not appear before a warehouse is picked, and the plan's own test expected it to. Passed it as a prop rather than inferring it from `map`.
Ruling: `@testing-library/react` is not a dependency of this project; frontend tests use `vitest-browser-react` and `vitest/browser`. Rewrote the plan's test in that style. Cost if wrong: none, the tests pass.
Ruling: this repo has no jsx-a11y rules configured, so the plan's `eslint-disable-next-line jsx-a11y/...` comment was itself an error. Replaced the canvas's click-only placement with a click **plus** two percent inputs — the inputs are the keyboard path, so the comment is gone rather than silenced.
Task 7: complete (commit ddd7a43, 3 new tests + 62 ticket tests + 31 server map tests pass)
Ruling: the plan's test highlighted the assigned dock by comparing `dock.x === map.dockMapPoint.x`. That breaks when two docks are placed on the same spot — both get the highlight testid and `getByTestId` throws. Added `dockCode` to `dockMapPoint` on the server and matched on it. Cost if wrong: the payload grows by one string; existing `toMatchObject` assertions still pass.
Task 8: complete (commit b18962b, 3 new tests, 409 frontend tests pass)
Ruling: the plan's test followed "the MSW setup already used in `booking-view.test.ts`", but that file has no MSW — this project has no MSW dependency at all, and no React component test that mounts a page. Used the same `vi.mock` + `QueryClientProvider` pattern as `account/index.test.tsx`. Cost if wrong: the test mocks the endpoint module rather than the network; it still fails if the component stops calling the endpoint.
Ruling: `vi.mock` of `@/lib/api/endpoints` must spread `importOriginal`, because `detail.tsx` imports `updateVehicleInfo` (via `vehicle-dialog`) and an incomplete mock breaks the module graph with "does not provide an export named".
Ruling: the map is a separate query gated on `booking.assignedDock` (not `assignedDockId` — `Booking` has no such field; the plan invented it). Gating on the booking's own field means an unassigned booking never fires a request that can only return null.
Task 9: complete (no new commit beyond ce6b7f7; typecheck all three projects clean, eslint 0 errors, prettier clean, 409 frontend + 416 API tests pass, 21 migrations up to date)
Ruling: `server/tsconfig.test.json` was not in the plan's Step 1 command for this task's earlier runs, so three `Object is possibly 'undefined'` errors in `server/test/warehouse-map.test.ts` only surfaced here. Fixed with non-null assertions on the seeded arrays.
Ruling: the dev server was stopped for `prisma generate` at Task 1 and restarted at the end of the plan; the user then stopped it deliberately. Do not restart it on your own — start it only when the task needs it.






