# Task 3 report — Info image upload and orphan-prune registration

## Status
DONE — commit `952b931` feat(info): guide image upload and prune registration on `feat/papan-informasi`.

## What I implemented
- **Route** `server/src/modules/settings/uploads.ts`: `PUT /api/uploads/info` with
  `requireAuth` → `requireExactRole('ADMIN')` → `rawImage` (the existing 3 MB
  binar parser) → `handleUpload('info')`. Default 2 MB limit and PNG/JPEG
  content sniffing come from the shared handler. Generated name is
  `info-<timestamp>-<8hex>.<png|jpg>`, which matches the task‑2 validator regex
  `/^\/api\/uploads\/info-[A-Za-z0-9-]+\.(png|jpe?g)$/i`.
- **Prune registration** `server/src/jobs/uploads.ts`: added
  `prisma.infoStep.findMany({ where: { imageUrl: { not: null } }, select: { imageUrl: true } })`
  as the fourth member of the `Promise.all`, and
  `...steps.map((step) => uploadedFileName(step.imageUrl))` to the `referenced`
  set. Doc comment updated from "empat" to "lima" kinds, naming
  `info_steps.image_url`.
- **Tests** `server/test/info.test.ts` (appended, nothing existing changed
  except import line + a new `afterEach`):
  - `PUT /api/uploads/info` — admin PNG round-trip: route returns a URL that
    passes the save validator and can be referenced from a step (201); customer
    gets 403; non-image body gets 400 `UPLOAD_TYPE`.
  - `pembersihan berkas gambar panduan` — writes two files aged 72h, references
    one from a guide step, asserts `pruneOrphanUploads()` keeps the referenced
    file and removes the orphan.
  - Added `afterEach` that unlinks every file the suite creates (route output
    tracked via `rememberUrl`, aged files via `writeOldUpload`), so the uploads
    folder stays pristine.

## TDD evidence

RED (before implementation) — `npx vitest run --config server/vitest.config.mts server/test/info.test.ts`:
```
× keeps an info step image and removes an unreferenced one
AssertionError: expected [ Array(2) ] to not include 'info-dipakai.png'
 FAIL ... > PUT /api/uploads/info > stores a PNG ... expected 404 to be 200
 FAIL ... > PUT /api/uploads/info > refuses a customer ... expected 404 to be 403
 Tests  3 failed | 23 passed (26)
```
The prune failure is exactly the missing-registration failure the brief wants:
the referenced `info-dipakai.png` is deleted by the job. The route tests fail
because the route does not exist (404). Expected.

GREEN (after implementation) — same focused command:
```
 Test Files  1 passed (1)
      Tests  26 passed (26)
```

Full server suite — `npx vitest run --config server/vitest.config.mts server/test`:
```
 Test Files  42 passed (42)
      Tests  511 passed (511)
```

Type-check — `npm --prefix server run build` (tsc -p tsconfig.json): clean exit 0.

## Files changed
- `server/src/modules/settings/uploads.ts` (+16)
- `server/src/jobs/uploads.ts` (+8 −7, doc comment rewrite)
- `server/test/info.test.ts` (+115 −1)

## Self-review findings
- Verified `INFO_IMAGE_RE` in `server/src/modules/info/validate.ts` accepts the
  `info-<timestamp>-<hex>.png` shape the route emits; the round-trip test
  (upload → save step) proves it end to end.
- Prune `where: { imageUrl: { not: null } }` mirrors the existing maps/avatars
  pattern; `uploadedFileName` returns null for non-own URLs, which are filtered.
- Cleanup is best-effort (`unlink(...).catch(() => undefined)`) because prune
  legitimately deletes the orphan before `afterEach` runs.
- Committed only the three task files; left the unrelated
  `.agents/.engram/agent-hook-cache.json` modification and the `.superpowers/`
  working directory out of the commit.

## Concerns
- None blocking. The test PNG buffer is a signature-only stub, not a decodable
  image — sufficient because the upload path sniffs signatures, but it would
  not render if a browser test later reused it.
- The full suite (511 tests) takes ~6 minutes locally.
