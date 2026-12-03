import { afterAll, beforeEach, expect, it } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { resetDatabase } from './helpers'

/**
 * Papan Informasi: bentuk data yang dilihat customer di Beranda.
 *
 * Berkas ini mulai dari skema: kolom, bawaan produksi, dan kaskade. Perilaku
 * tampil (penyaringan, urutan, tanda baca) diuji di tes modul server yang
 * menumpang tabel yang sama.
 */
const prisma = new PrismaClient()

beforeEach(async () => {
  await resetDatabase(prisma)
})

afterAll(async () => {
  await prisma.$disconnect()
})

it('creates an announcement with production defaults', async () => {
  const item = await prisma.infoItem.create({
    data: { kind: 'ANNOUNCEMENT', title: 'Dock 3 perbaikan', body: 'Gunakan dock 2.' },
  })
  expect(item.isActive).toBe(true)
  expect(item.isPinned).toBe(false)
  expect(item.warehouseId).toBeNull()
})

it('has the thirteen columns the customer card reads', async () => {
  const columns = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'info_items'
    ORDER BY ordinal_position
  `
  expect(columns.map((row) => row.column_name)).toEqual([
    'id',
    'kind',
    'title',
    'body',
    'warehouse_id',
    'sort_order',
    'is_pinned',
    'is_active',
    'published_at',
    'expires_at',
    'created_by_id',
    'created_at',
    'updated_at',
  ])
})

it('removes the steps of a deleted guide', async () => {
  const item = await prisma.infoItem.create({
    data: {
      kind: 'GUIDE',
      title: 'Cara mengisi tiket',
      steps: {
        create: [
          { sortOrder: 1, title: 'Buka aplikasi' },
          { sortOrder: 2, title: 'Pilih jadwal' },
        ],
      },
    },
  })
  expect(await prisma.infoStep.count({ where: { itemId: item.id } })).toBe(2)

  await prisma.infoItem.delete({ where: { id: item.id } })

  expect(await prisma.infoStep.count({ where: { itemId: item.id } })).toBe(0)
})
