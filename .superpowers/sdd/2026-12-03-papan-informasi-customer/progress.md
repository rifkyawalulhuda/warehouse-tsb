# SDD ledger — plan: docs/superpowers/plans/2026-12-03-papan-informasi-customer.md

Spec: docs/superpowers/specs/2026-12-03-papan-informasi-customer-design.md
Branch: feat/papan-informasi (worktree: E:/Github/warehouse-tsb — no isolation; branch created for this plan)
Base commit: 242af46 (docs: design + plan)

## Pre-flight conflict scan

| Pair / task | Produces → Consumes | Finding |
|---|---|---|
| T1 → T2 | `prisma.infoItem/infoStep/infoRead`, `InfoKind` → routes/payload | OK. Compound key `itemId_userId` comes from `@@id([itemId, userId])`. |
| T1 → T2 | `server/test/helpers.ts` TRUNCATE list | OK. |
| T2 → T3 | `info_steps.image_url` → prune reference | OK. |
| T2 → T4 | API shapes → client types | Found: customer `steps` omit `sortOrder`; fixed in eba9f5d. |
| T3 → T2 | `/uploads/info` `info-` prefix → imageUrl regex | OK. |
| T4 → T5, T6 | endpoints/types → both surfaces | OK. |
| T5 → T6 | shared `src/features/info-board/`; dictionary keys | OK. |
| T1 self | schema vs migration vs test | R1 (body default). |
| T2 self | tests vs code | OK. |
| T3 self | prune test | OK. |
| T5 self | route + routeTree | OK. |
| T6 self | client sort note | R2. |

Rulings:

- R1: `info_items.body` stays non-null with default `""`; kind-specific "body required" lives in validation only — cost if wrong: an empty announcement could reach the DB through a validation-skipping path.
- R2: T6 sorts unread announcements first within the announcement group on the client — the server cannot rank by the reader's `read` without a per-user join — cost if wrong: one item sits a position lower.
- R3: Pre-flight ruling — repo on `main`, no worktree isolation available through this harness; created `feat/papan-informasi`. All local, unmerged, reversible.
- R4: Token-gated spec add-ons (reactions, attachments, multi-language body, per-customer targeting, video upload) are out of scope (YAGNI). Video is a link.
- R5: Task 3's missing image-cleanup-on-edit/delete is accepted: `pruneOrphanUploads` reclaims the file after the 24h grace. Noted for the final review.

## Task log

- Test runner: `npx vitest run --config server/vitest.config.mts server/test/<file>` from the repo root.
- Task 1: implementer DONE_WITH_CONCERNS (`tsb-db` restarted, API watcher stopped for `prisma generate`, dev DB got the empty tables). Review round 1: Important `updatedAt` DDL drift + 2 Minor. Fixed f3384d3; controller verified the diff. Drift check clean for `info_*`; two pre-existing `bookings` model indexes with no migration are out of scope (known finding).
- Task 1: complete (242af46..f3384d3).
- Task 2: implementer DONE, cfffc05, 23 new tests. Review APPROVED, spec PASS; Minor: a slightly wrong comment about the publishedAt clock, route-order note, PATCH re-validates the merged row. Rulings: comment tuned opportunistically; route order coherent (different methods/shapes); merged-row validation acceptable.
- Task 2: complete (f3384d3..cfffc05).
- Task 3: implementer DONE, 952b931. Review APPROVED; two Important out of brief scope (no cleanup hook for replaced/deleted step images) → R5.
- Task 3: complete (cfffc05..952b931).
- Task 4: implementer DONE, a318e1c. Controller review found `InfoStep.sortOrder` required though the customer payload omits it — fixed by controller in eba9f5d; `tsc -p tsconfig.app.json` clean.
- Task 4: complete (952b931..eba9f5d).
- Task 5: implementer DONE, 176f5a5. Review: spec PASS, CHANGES REQUESTED — Critical (Save not blocked during a step image upload), Important (blank `publishedAt` on edit re-publishes as now), 3 Minor (aria-labels on icon buttons, dead dictionary key, disabled Save with no reason). All fixed in f02069a with two new tests (upload-block RED→GREEN); controller read the fix diff and confirmed each item.
- Task 5: complete (eba9f5d..f02069a).
- Task 6: implementer transport failed mid-run (2×), leaving components uncommitted. Controller finished: moved card/sheet/test into `src/features/customer-dashboard/`, wired the card after the next-booking block (always rendered, even when the summary errors), added focus return + initial focus, replaced IntersectionObserver with explicit geometry (first callback fired before the sheet's layout settled and marked all 8 items), froze the sheet order at open (marking a read item reordered the list and marked the item that slid up), and made the BARU dot return on a failed POST. 13/13 card tests + 36 dashboard/i18n tests green; `tsc` clean.
- Task 6: complete (f02069a..ddb6dc2).
- Final: the review subagent could not run (model unavailable), so the controller did the whole-branch review: read `payload.ts`, `routes.ts`, `validate.ts`, `uploads.ts` (job + route), `info-card.tsx`, `info-sheet.tsx`, the schema block, the route/sidebar/app wiring, and the item-dialog upload lock. Three stale comments/type docs were wrong (route-order claim, `publishedAt` "left to the DB", `publishedAt?:` optional in `InfoItemValues`) — fixed in adbf550, `tsc` clean.
- Final verification: server suite 42 files / 511 tests pass; frontend suite 64 files / 574 tests pass; `tsc` clean for both `tsconfig.app.json` and `server`.
- Known, deliberately deferred: replaced/deleted step images are reclaimed only by `pruneOrphanUploads` after 24 h (R5, recorded as a session note).
- Harness note: `npx vitest run` with `--browser.api.host/--browser.api.port` on the CLI does not override the browser API port; Windows reserves 62648–63353, so the default 63315 fails with `EACCES`. Use a temporary config with `test.browser.api = { host: '127.0.0.1', port: 50080 }` and delete it afterwards.
