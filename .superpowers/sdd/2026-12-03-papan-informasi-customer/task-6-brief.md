# Task 6 brief — Customer card on `/home`

From plan: docs/superpowers/plans/2026-12-03-papan-informasi-customer.md

## Files
- Create: `src/features/info-board/components/info-card.tsx`, `src/features/info-board/components/info-sheet.tsx`
- Modify: `src/features/customer-dashboard/index.tsx` (insert `<InfoCard />` between the `NextBookingCard`/`NextBookingEmpty` block and the `grid` div)
- Modify: `src/lib/i18n/messages/{id,en}/*.ts`
- Test: `src/features/info-board/info-card.test.tsx`

## Steps

- [ ] **Step 1: Write the failing tests**

```tsx
it('does not break the dashboard when the board request fails', ...) // card visible + 'Coba lagi' button
it('shows the NEW dot only for an unread announcement and clears it after opening', ...) // one dot; markInfoRead called
```

Run: `npx vitest run src/features/info-board/info-card.test.tsx` → FAIL (module not found).

- [ ] **Step 2: Implement `InfoCard`** — `useQuery({ queryKey: ['info'], queryFn: fetchInfoBoard, staleTime: 60_000, refetchOnWindowFocus: true })`. Hours row (`infoBoard.hours` with `{ open, close }`), up to three items (unread announcements first within the list), a button per row opening the sheet, `infoBoard.viewAll` when `items.length > 3`. Loading: three skeleton rows. Error: one line + retry (`refetch`). Empty: hours row + `infoBoard.empty`. Never throws.

- [ ] **Step 3: Implement `InfoSheet`** — title, kind badge, date line (`formatDateShort` for `expiresAt`, `infoBoard.validUntil`), body with `whitespace-pre-line`, numbered steps. Step image `<img loading="lazy">` with alt from step title; video a link (`target="_blank"`, `rel="noreferrer"`, `infoBoard.watchVideo`). On open, if `kind === 'ANNOUNCEMENT' && !read`: optimistically `read: true` in the `['info']` cache, call `markInfoRead(id)`, roll back on failure.

- [ ] **Step 4: Insert into the dashboard** at the point named above.

- [ ] **Step 5: Add dictionary keys; run** `npx vitest run src/features/info-board src/features/customer-dashboard; npx tsc --noEmit` → PASS.

- [ ] **Step 6: Dictionary parity** `npx vitest run src/lib/i18n` → PASS.

- [ ] **Step 7: Commit** `feat(info): information board card on customer dashboard`.

## Notes from the controller
- `src/features/customer-dashboard/index.tsx` renders `AttentionBand`, `NextBookingCard`, the grid, `TrendChart`; the card goes right after the next-booking block.
- `useT()` from `@/lib/i18n`; date helpers already exported from `@/lib/format` or similar — reuse whichever the dashboard uses.
