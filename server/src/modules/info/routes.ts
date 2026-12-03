import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { notFound } from '../../lib/http-error'
import { parse } from '../../lib/validate'
import { pathParam } from '../../lib/params'
import { getSettings } from '../../lib/settings'
import { requireAuth, requireExactRole } from '../../middleware/auth'
import {
  adminInfoItems,
  adminInfoSelect,
  customerInfoItems,
  customerInfoPayload,
  visibleItemIds,
} from './payload'
import { parseInfoInput, validateInfo, type InfoInput } from './validate'

/**
 * Papan informasi: satu router, penjagaan per rute.
 *
 * Baca dan tulis tinggal di prefix yang sama (`/api/info`) karena keduanya
 * tentang benda yang sama; yang membedakan hanya peran (pola modul `reports`).
 */
export const infoRouter = Router()

infoRouter.use(requireAuth)

const customerOnly = requireExactRole('CUSTOMER')
const adminOnly = requireExactRole('ADMIN')

const idParams = z.object({ id: z.uuid('Id informasi tidak valid') })

/* --------------------------- customer --------------------------- */

infoRouter.get('/', customerOnly, async (req, res, next) => {
  try {
    const user = req.user!
    const [items, settings] = await Promise.all([
      customerInfoItems({ userId: user.id, customerId: user.customerId }),
      getSettings(),
    ])
    res.json({ data: customerInfoPayload(items, settings) })
  } catch (error) {
    next(error)
  }
})

/**
 * Menandai satu item sudah dibaca oleh akun ini.
 *
 * 404 untuk item yang tidak terlihat, bukan 403: item terjadwal atau milik
 * gudang lain belum pernah ada di layar customer, jadi jawabannya sama dengan
 * id yang memang tidak ada — id item tersembunyi pun tidak bisa ditebak.
 *
 * Rute `/:id/read` tidak akan tertangkap `GET /items` (method dan bentuk
 * jalurnya berbeda), jadi urutan pendaftaran di sini tidak menimbulkan
 * tabrakan. Rute admin tetap dikelompokkan sesudah rute customer supaya
 * pembacaan berkas ini mengikuti pembagian peran, bukan urutan acak.
 */
infoRouter.post('/:id/read', customerOnly, async (req, res, next) => {
  try {
    const user = req.user!
    const { id } = parse(idParams, req.params, 'Id informasi')

    const visible = await visibleItemIds({ userId: user.id, customerId: user.customerId })
    if (!visible.has(id)) throw notFound('Informasi tidak ditemukan')

    // `upsert`, bukan `create`: membuka sheet dua kali (atau dua tab) tidak
    // boleh menjadi galat di layar karena barisnya sudah ada.
    await prisma.infoRead.upsert({
      where: { itemId_userId: { itemId: id, userId: user.id } },
      create: { itemId: id, userId: user.id },
      update: {},
    })

    res.status(204).end()
  } catch (error) {
    next(error)
  }
})

/* ----------------------------- admin ---------------------------- */

infoRouter.get('/items', adminOnly, async (_req, res, next) => {
  try {
    res.json({ data: await adminInfoItems() })
  } catch (error) {
    next(error)
  }
})

infoRouter.post('/items', adminOnly, async (req, res, next) => {
  try {
    const values = validateInfo(req.body, req.user!.id)
    await assertWarehouseExists(values.warehouseId)

    const created = await prisma.$transaction(async (tx) => {
      const item = await tx.infoItem.create({
        data: {
          kind: values.kind,
          title: values.title,
          body: values.body,
          warehouseId: values.warehouseId,
          sortOrder: values.sortOrder,
          isPinned: values.isPinned,
          isActive: values.isActive,
          publishedAt: values.publishedAt,
          expiresAt: values.expiresAt,
          createdById: values.createdById,
        },
      })
      if (values.steps.length > 0) {
        await tx.infoStep.createMany({
          data: values.steps.map((step, index) => ({ ...step, itemId: item.id, sortOrder: index + 1 })),
        })
      }
      return item
    })

    res.status(201).json({ data: await infoItemById(created.id) })
  } catch (error) {
    next(error)
  }
})

/**
 * Mengubah satu item. Langkah diganti utuh, bukan disunting per baris: urutan
 * langkah adalah bagian dari isi panduan, dan menyinkronkan tambah/hapus/geser
 * satu per satu membuat tiga jalur galat untuk satu formulir.
 *
 * Kolom yang tidak dikirim memakai nilai lama. `body` dan `steps` digabung
 * dulu supaya aturan per jenis melihat item hasil akhirnya — mengubah jenis
 * pengumuman menjadi panduan tetap butuh isi atau langkah.
 */
infoRouter.patch('/items/:id', adminOnly, async (req, res, next) => {
  try {
    const { id } = parse(idParams, req.params, 'Id informasi')
    const existing = await prisma.infoItem.findUnique({
      where: { id },
      select: { ...itemColumns, steps: true },
    })
    if (!existing) throw notFound('Informasi tidak ditemukan')

    const input = parseInfoInput(req.body)
    const values = validateInfo(mergeUpdate(existing, input), existing.createdById ?? req.user!.id)
    await assertWarehouseExists(values.warehouseId)

    await prisma.$transaction(async (tx) => {
      await tx.infoItem.update({
        where: { id },
        data: {
          kind: values.kind,
          title: values.title,
          body: values.body,
          warehouseId: values.warehouseId,
          sortOrder: values.sortOrder,
          isPinned: values.isPinned,
          isActive: values.isActive,
          publishedAt: values.publishedAt,
          expiresAt: values.expiresAt,
        },
      })
      await tx.infoStep.deleteMany({ where: { itemId: id } })
      if (values.steps.length > 0) {
        await tx.infoStep.createMany({
          data: values.steps.map((step, index) => ({ ...step, itemId: id, sortOrder: index + 1 })),
        })
      }
    })

    res.json({ data: await infoItemById(id) })
  } catch (error) {
    next(error)
  }
})

infoRouter.delete('/items/:id', adminOnly, async (req, res, next) => {
  try {
    const id = pathParam(req, 'id')
    // `deleteMany`: id berformat apa pun menjadi "tidak ada", bukan galat
    // Prisma. Langkah dan tanda baca ikut terhapus lewat cascade di skema.
    const result = await prisma.infoItem.deleteMany({ where: { id } })
    if (result.count === 0) throw notFound('Informasi tidak ditemukan')
    res.status(204).end()
  } catch (error) {
    next(error)
  }
})

/* ---------------------------- helpers --------------------------- */

const itemColumns = {
  kind: true,
  title: true,
  body: true,
  warehouseId: true,
  sortOrder: true,
  isPinned: true,
  isActive: true,
  publishedAt: true,
  expiresAt: true,
  createdById: true,
} as const

/**
 * Gudang opsional: id yang tidak ada akan gagal sebagai galat foreign key,
 * bukan pesan yang bisa dibaca Admin.
 */
async function assertWarehouseExists(warehouseId: number | null): Promise<void> {
  if (warehouseId === null) return
  const warehouse = await prisma.warehouse.findUnique({ where: { id: warehouseId }, select: { id: true } })
  if (!warehouse) throw notFound('Gudang tidak ditemukan')
}

type ExistingItem = {
  kind: InfoInput['kind']
  title: string
  body: string
  warehouseId: number | null
  sortOrder: number
  isPinned: boolean
  isActive: boolean
  publishedAt: Date
  expiresAt: Date | null
  createdById: string | null
  steps: { title: string | null; body: string | null; imageUrl: string | null; videoUrl: string | null }[]
}

/**
 * Baris lama + kiriman PATCH, dalam bentuk yang diterima `validateInfo`.
 *
 * `steps` hanya diambil dari kiriman bila ada: PATCH yang hanya mengubah judul
 * tidak boleh menghapus panduan.
 */
function mergeUpdate(existing: ExistingItem, input: Partial<InfoInput>) {
  return {
    kind: input.kind ?? existing.kind,
    title: input.title ?? existing.title,
    body: input.body !== undefined ? input.body : existing.body,
    warehouseId: input.warehouseId !== undefined ? input.warehouseId : existing.warehouseId,
    sortOrder: input.sortOrder ?? existing.sortOrder,
    isPinned: input.isPinned ?? existing.isPinned,
    isActive: input.isActive ?? existing.isActive,
    publishedAt: input.publishedAt !== undefined ? input.publishedAt : existing.publishedAt.toISOString(),
    expiresAt: input.expiresAt !== undefined ? input.expiresAt : existing.expiresAt?.toISOString() ?? null,
    steps:
      input.steps !== undefined
        ? input.steps
        : existing.steps.map(({ title, body, imageUrl, videoUrl }) => ({ title, body, imageUrl, videoUrl })),
  }
}

/** Satu item sesudah ditulis, dalam bentuk yang juga dipakai daftar Admin. */
async function infoItemById(id: string) {
  const { warehouse, ...row } = await prisma.infoItem.findUniqueOrThrow({
    where: { id },
    select: adminInfoSelect,
  })
  return { ...row, warehouseName: warehouse?.name ?? null }
}
