# Task 3 brief — Info image upload and orphan-prune registration

From plan: docs/superpowers/plans/2026-12-03-papan-informasi-customer.md

## Files
- Modify: `server/src/modules/settings/uploads.ts` (after the avatar route)
- Modify: `server/src/jobs/uploads.ts` (the `Promise.all` + `referenced` set)
- Test: `server/test/info.test.ts`

## Steps

- [ ] **Step 1: Write the failing prune test**

```ts
it('keeps an info step image and removes an unreferenced one', async () => {
  // write two files older than 24h into uploadsDir(); reference one from a step's imageUrl; run pruneOrphanUploads()
  expect(await pruneOrphanUploads()).toEqual([orphanName])
})
```

Run: `cd server; npx vitest run test/info.test.ts -t "info step image"` → FAIL (the referenced file is deleted).

- [ ] **Step 2: Register the reference** in `server/src/jobs/uploads.ts`: extend `Promise.all` with `prisma.infoStep.findMany({ where: { imageUrl: { not: null } }, select: { imageUrl: true } })` and add `...steps.map((step) => uploadedFileName(step.imageUrl))` to `referenced`. Update the doc comment to name the fifth kind.

- [ ] **Step 3: Add the upload route**

```ts
uploadsRouter.put('/info', requireAuth, requireExactRole('ADMIN'), rawImage, handleUpload('info'))
```

- [ ] **Step 4: Run the tests** → PASS.

- [ ] **Step 5: Commit** `feat(info): guide image upload and prune registration`.

## Notes from the controller
- `uploadsDir()` and `handleUpload(prefix)` already exist in that file; avatar is the closest template.
- To age a test file past the 24h grace, use `utimes` from `node:fs/promises`.
