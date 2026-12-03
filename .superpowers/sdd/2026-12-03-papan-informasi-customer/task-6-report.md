# Task 6 report — information board on the Customer Beranda

Status: DONE
Commit: `ddb6dc2` — feat(info): information board on customer home

The implementer session died twice on a transport error, leaving the card and
sheet uncommitted under `src/features/info-board/`. The controller finished the
task instead of restarting it.

## What changed

- Moved `info-card.tsx`, `info-sheet.tsx` and `info-card.test.tsx` to
  `src/features/customer-dashboard/` (the page owns them); `isInfoUnread` stays
  in `src/features/info-board/shared.ts` because both surfaces share it.
- Mounted `<InfoCard />` in `src/features/customer-dashboard/index.tsx` after the
  next-booking block / action band and before the "Truk Anda" + KPI grid. It is
  rendered even when the summary request fails: the board has its own query and
  must not disappear with the rest of the page.
- Fixed the initial focus of the sheet (focus the scroll area, not the close
  button) and returned focus to the trigger on close, since the sheet unmounts.
- Replaced `IntersectionObserver` with explicit geometry against the scroll
  container. Its first callback arrived before the sheet's flex layout settled,
  reported every item as visible, and marked the whole board read on open.
- Required visibility is capped by the item's own height, so a short
  announcement that is fully visible can be marked (the old formula demanded
  360 px of it).
- Froze the sheet order when it opens. Marking an announcement read re-sorted it
  to the bottom of its group, which slid the next item into view and marked that
  one too.
- The BARU dot now returns when the mark-read POST fails (the local `seen` flag
  previously hid it for the rest of the session).

## Tests

- `npx vitest run --config vitest.local.config.ts src/features/customer-dashboard src/lib/i18n`
  → 4 files, 36 tests pass. (The local config only pins the browser test host to
  `127.0.0.1:64415`; the repo config binds `::1`, which Windows denies. The file
  was deleted after the run and is not committed.)
- `npx tsc -p tsconfig.app.json --noEmit` → clean.
- `src/features/customer-dashboard/index.test.tsx` now mocks `fetchInfoBoard`;
  without it the page test made real `/api/info` proxy calls.

## Concerns

- The card order still follows the live cache: after marking a read, that item
  can drop out of the three shown while the sheet is open behind it. The sheet
  itself is frozen, so nothing moves under the reader.
- `content-visibility: auto` on the sheet rows keeps long boards cheap; the
  geometry check reads the intrinsic (240 px) height of skipped rows, which is
  conservative — it under-marks rather than over-marks.
