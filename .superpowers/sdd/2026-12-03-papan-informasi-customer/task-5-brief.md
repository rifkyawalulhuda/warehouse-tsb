# Task 5 brief — Admin page `/info-board`

From plan: docs/superpowers/plans/2026-12-03-papan-informasi-customer.md

## Files
- Create: `src/features/info-board/index.tsx`, `src/features/info-board/components/item-dialog.tsx`, `src/features/info-board/components/steps-editor.tsx`
- Create: `src/routes/_authenticated/info-board.tsx`
- Modify: `src/components/layout/data/sidebar-data.ts` (admin group `management`, `Megaphone` icon, after `nav.settings`)
- Modify: `src/lib/i18n/messages/id/*.ts` and `src/lib/i18n/messages/en/*.ts`
- Test: `src/features/info-board/index.test.tsx`

## Steps

- [ ] **Step 1: Write the failing list test**

```tsx
it('shows a scheduled item as "terjadwal" and an expired one as "kedaluwarsa"', async () => {
  // two items whose publishedAt is tomorrow / expiresAt is yesterday
  expect(await screen.findByText('Terjadwal')).toBeInTheDocument()
  expect(await screen.findByText('Kedaluwarsa')).toBeInTheDocument()
})
```

Run: `npx vitest run src/features/info-board` → FAIL (module not found).

- [ ] **Step 2: Build the route** — `createFileRoute('/_authenticated/info-board')`, page wrapped with `RequireAuth roles={['ADMIN']}`, `Main`, `PageHeader` (title `infoBoard.title`, description `infoBoard.description`, primary button `infoBoard.create`). Run the dev server or `npm run build` once so `src/routeTree.gen.ts` picks up the file.

- [ ] **Step 3: Build the table and status helper** — `infoItemStatus(item, now): 'active' | 'scheduled' | 'expired' | 'inactive'` (check `isActive` first, then `publishedAt > now`, then `expiresAt <= now`). Columns: kind, title, warehouse (name or "Semua gudang"), status badge, `sortOrder`, actions (edit, delete). Empty state links to the create dialog.

- [ ] **Step 4: Build the dialog and step editor** — kind Select, title, body Textarea, warehouse Select ("Semua" + `useWarehouses()`), pinned switch, active switch, `publishedAt` datetime input, `expiresAt` datetime input. `GUIDE` renders `StepsEditor` (add/remove/move up/move down; each step: title, body, image picker with preview uploading via `uploadInfoImage`, video URL). Confirm before saving when the kind changes away from `GUIDE` and steps exist. Show field errors from `VALIDATION_ERROR` next to the field named in `path`.

- [ ] **Step 5: Add the menu entry and dictionary keys** — `nav.infoBoard` ("Papan Informasi" / "Information Board") and every `infoBoard.*` string in both dictionaries.

- [ ] **Step 6: Run** `npx vitest run src/features/info-board; npx tsc --noEmit` → PASS.

- [ ] **Step 7: Commit** `feat(info): admin information board page`.

## Notes from the controller
- Follow `src/features/users/index.tsx` (page + DataTable + dialog) and `src/features/users/edit-user-dialog.tsx` (form + mutation + toast + invalidate) closely.
- `src/features/info-board/` is shared with Task 6 (customer card lives there too); put the Admin page at `src/features/info-board/index.tsx` and customer pieces under `components/`.
