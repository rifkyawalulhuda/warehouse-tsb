# Task 4 report — Client API types and endpoints

Status: DONE
Commit: `a318e1c feat(info): client types and endpoints` (branch `feat/papan-informasi`)

## What I implemented

### `src/lib/api/types.ts` (appended, new section "papan informasi")

- `InfoKind = 'ANNOUNCEMENT' | 'HOURS' | 'GUIDE'`
- `InfoStep = { id, sortOrder, title|null, body|null, imageUrl|null, videoUrl|null }`
- `InfoItem` — one type covering both server shapes (see discrepancy #1). Always present:
  `id, kind, title, body, warehouseName, isPinned, publishedAt, expiresAt, steps`.
  Optional: `warehouseId?`, `sortOrder?`, `isActive?`, `createdAt?`, `updatedAt?` (Admin
  list only), `read?` (customer board only).
- `InfoBoard = { operatingHours: { open: string; close: string }; items: InfoItem[] }`
- `InfoItemInput` — mirrors `server/src/modules/info/validate.ts` `infoSchema`:
  `kind` and `title` required; `body`, `warehouseId`, `publishedAt`, `expiresAt` also
  accept `null`; `steps` optional array of `{ title?, body?, imageUrl?, videoUrl? }`
  (all nullable). No client-side length rules duplicated.

### `src/lib/api/endpoints.ts` (appended)

| Signature | Server route | Envelope handling |
| --- | --- | --- |
| `fetchInfoBoard(): Promise<InfoBoard>` | `GET /api/info` (CUSTOMER) | `getData` unwraps `{ data }` |
| `markInfoRead(id: string): Promise<void>` | `POST /api/info/:id/read` (CUSTOMER) | raw `api.post`, 204 no body |
| `fetchInfoItems(): Promise<InfoItem[]>` | `GET /api/info/items` (ADMIN) | `getData` unwraps `{ data }` |
| `createInfoItem(payload: InfoItemInput): Promise<InfoItem>` | `POST /api/info/items` (ADMIN) | `postData`, 201 `{ data }` |
| `updateInfoItem(id: string, payload: Partial<InfoItemInput>): Promise<InfoItem>` | `PATCH /api/info/items/:id` (ADMIN) | `patchData`, `{ data }` |
| `deleteInfoItem(id: string): Promise<void>` | `DELETE /api/info/items/:id` (ADMIN) | raw `api.delete`, 204 no body |
| `uploadInfoImage(file: Blob): Promise<string>` | `PUT /api/uploads/info` (ADMIN) | reuses `uploadImage` (raw binary body, returns `url`) |

Endpoint functions return the unwrapped, component-facing shape as the brief asks.

## Server-vs-brief discrepancies and resolutions

1. **`InfoItem` in the brief is one shape; the server sends two.**
   - Customer board (`GET /info`, `payload.ts:109-120`) sends only:
     `id, kind, title, body, publishedAt, expiresAt, isPinned, warehouseName, read, steps`
     — steps without `sortOrder`, and no `warehouseId`, `sortOrder`, `isActive`,
     `createdAt`, `updatedAt`.
   - Admin list (`GET /info/items`, `payload.ts:162-169`) sends all columns including
     `warehouseId`, `sortOrder`, `isActive`, `createdAt`, `updatedAt`, and steps with
     `sortOrder`, but no `read`.
   - Resolution: kept the single brief-mandated type but marked the Admin-only fields
     and `read` as optional and documented which surface carries which. This matches
     both payloads without inventing fields. Step `sortOrder` stays required because
     the Admin list always supplies it; the customer board's steps omit it (a call I
     could not make both ways in one type — see concerns).

2. **`body` on the customer board is always a string**; the brief's `InfoItem` already
   says `body: string`. `InfoItemInput.body` is optional/nullable because the write
   schema accepts `nullish` and server defaults it to `''`. Brief and server agree here.

3. **`publishedAt`/`expiresAt` in the input accept `null`** (server: `nullish`, null means
   "now" for `publishedAt`). The brief typed them as plain `string`; I widened them to
   `string | null` to match `validate.ts`. Added `null` acceptance is strictly
   compatible with the brief's usage.

4. **204 routes cannot use `postData`/`deleteData`.** Both helpers do `data.data` on the
   response, which is `undefined` for a 204. `markInfoRead` and `deleteInfoItem`
   therefore call `api.post` / `api.delete` directly with an explicit `Promise<void>`
   return. (`deleteData<T>` is used elsewhere for routes that return an object; not
   applicable here.) The brief said to use the helpers "same as uploadAvatar/fetchMySummary";
   this is the one deliberate deviation, and it keeps the endpoint safe at runtime.

5. **`PATCH` is partial on the server.** `routes.ts:134-144` runs `parseInfoSchema.partial()`
   then merges with the existing row. So `updateInfoItem` takes `Partial<InfoItemInput>`;
   the brief implied a full input.

## Type check

- `npx tsc -p tsconfig.app.json --noEmit` → exit 0 (no errors). This is the frontend
  half of the `typecheck` script in package.json.
- `npx prettier --check src/lib/api/endpoints.ts src/lib/api/types.ts` → all matched files clean.

## Files changed

- `src/lib/api/types.ts` (+71)
- `src/lib/api/endpoints.ts` (+53)
- `.superpowers/sdd/2026-12-03-papan-informasi-customer/task-4-report.md` (this report; not committed)

## Concerns for Task 6 / later tasks

- `InfoStep.sortOrder` is required in the type but absent on customer-board steps. If a
  customer component reads `step.sortOrder`, it will be `undefined` at runtime; ordering
  there comes from the array. If any component needs it, either widen `sortOrder?: number`
  or split the type. I left it required to match the Admin payload exactly.
- The many optional Admin-only fields on `InfoItem` weaken type safety: Admin code must
  not assume `warehouseId`/`sortOrder`/`isActive` are defined. A discriminated pair of
  types (`InfoBoardItem` / `AdminInfoItem`) would be stricter but breaks the brief's
  single-type contract; flag for the controller if they prefer that.
- `markInfoRead`/`deleteInfoItem` bypass `getData/postData/deleteData`; Task 6 tests
  should assert they resolve to `undefined` on 204 and reject on 404/403.
- Image URL validation on the server requires `/api/uploads/info-<id>.<png|jpe?g>`;
  `uploadInfoImage` returns exactly that URL from the server, so callers must not
  rewrite the path.
- No component pages wired yet — that is Task 5's scope.
