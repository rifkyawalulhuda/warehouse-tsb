# Task 4 brief — Client API types and endpoints

From plan: docs/superpowers/plans/2026-12-03-papan-informasi-customer.md

## Files
- Modify: `src/lib/api/types.ts` (append)
- Modify: `src/lib/api/endpoints.ts` (append)

## Steps

- [ ] **Step 1: Append the types**

```ts
export type InfoKind = 'ANNOUNCEMENT' | 'HOURS' | 'GUIDE'
export type InfoStep = { id: string; sortOrder: number; title: string | null; body: string | null; imageUrl: string | null; videoUrl: string | null }
export type InfoItem = { id: string; kind: InfoKind; title: string; body: string; warehouseId: number | null; warehouseName: string | null; sortOrder: number; isPinned: boolean; isActive: boolean; publishedAt: string; expiresAt: string | null; createdAt: string; updatedAt: string; steps: InfoStep[]; read?: boolean }
export type InfoBoard = { operatingHours: { open: string; close: string }; items: InfoItem[] }
export type InfoItemInput = { kind: InfoKind; title: string; body: string; warehouseId?: number | null; sortOrder?: number; isPinned?: boolean; isActive?: boolean; publishedAt?: string; expiresAt?: string | null; steps: { title?: string | null; body?: string | null; imageUrl?: string | null; videoUrl?: string | null }[] }
```

- [ ] **Step 2: Append the endpoints** — `fetchInfoBoard()`, `markInfoRead(id)`, `fetchInfoItems()`, `createInfoItem(input)`, `updateInfoItem(id, input)`, `deleteInfoItem(id)`, `uploadInfoImage(file: Blob)` using the same helpers as `uploadAvatar` (`putData`) and `fetchMySummary` (`getData`).

- [ ] **Step 3: Type-check** `npx tsc --noEmit` → no errors.

- [ ] **Step 4: Commit** `feat(info): client types and endpoints`.

## Notes from the controller
- Align with what Task 2's routes actually return (check `server/src/modules/info/routes.ts` in the working tree). If the server wraps the body in `{ data }`, unwrap it in the endpoint function so the types above stay the component-facing shape.
