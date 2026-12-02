import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { parse } from '../../lib/validate'
import { conflict, notFound } from '../../lib/http-error'
import { requireAuth, requireExactRole } from '../../middleware/auth'
import { capacityMap, getSettings } from '../../lib/settings'
import { blocksForDuration as blocksForDurationMinutes } from '../../lib/blocks'
import {
  assertMapAnnotations,
  assertMapImageUrl,
  assertMapPinScale,
  assertMapPoint,
  readMapAnnotations,
  readMapPinScale,
} from './map'
import { removeUploadedFile } from '../settings/uploads'

export const masterRouter = Router()

masterRouter.use(requireAuth)

/**
 * Gudang pertama adalah gudang yang namanya juga dipakai di pengaturan
 * (`warehouse_settings.warehouse_name`) untuk dicetak di tiket supir.
 * Menamainya di satu tempat ikut mengubah yang lain — lihat settings routes.
 */
const DEFAULT_WAREHOUSE_ID = 1

/**
 * Daftar dock beserta kapasitasnya hanya untuk Admin.
 *
 * `capacities` adalah jumlah dock aktif per aktivitas — angka yang juga
 * menjadi sumber kuota — dan tiap baris `docks` memuat `allowedActivity` serta
 * `currentStatus`, yaitu bahan yang sama untuk menghitungnya. Karena itu
 * menyembunyikan `capacities` saja tidak cukup: satu-satunya pembaca endpoint
 * ini adalah layar Master Data yang memang Admin, sedangkan customer mengenal
 * dock lewat denah (`/api/map/:warehouseId`) yang sudah dibatasi aturan
 * gudangnya. Aturan ini sama dengan pengaturan dan ketersediaan slot yang
 * menyembunyikan angka kapasitas dari customer.
 */
masterRouter.get('/docks', requireExactRole('ADMIN'), async (_req, res, next) => {
  try {
    const [docks, capacities] = await Promise.all([
      prisma.dock.findMany({
        orderBy: { id: 'asc' },
        include: { warehouse: { select: { id: true, name: true } } },
      }),
      capacityMap(),
    ])
    res.json({ data: { docks, capacities } })
  } catch (error) {
    next(error)
  }
})

const dockActivitySchema = z.enum(['LOADING', 'UNLOADING', 'BOTH'])
const dockStatusSchema = z.enum(['AVAILABLE', 'OCCUPIED', 'MAINTENANCE'])

/** Nama area bersifat teks bebas — kosongkan untuk menghapusnya. */
const areaNameSchema = z
  .string()
  .trim()
  .max(80, 'Nama area maksimal 80 karakter')
  .nullable()
  .optional()

const dockCreateSchema = z.object({
  dockCode: z.string().trim().min(1, 'Kode dock wajib diisi').max(20),
  allowedActivity: dockActivitySchema,
  currentStatus: dockStatusSchema.default('AVAILABLE'),
  areaName: areaNameSchema,
  warehouseId: z.coerce.number().int().positive('Gudang wajib dipilih'),
})

masterRouter.post('/docks', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const body = parse(dockCreateSchema, req.body, 'Data dock')
    const exists = await prisma.dock.findUnique({ where: { dockCode: body.dockCode } })
    if (exists) throw conflict('DOCK_CODE_TAKEN', 'Kode dock sudah dipakai')
    await assertWarehouseExists(body.warehouseId)

    const dock = await prisma.dock.create({
      data: body,
      include: { warehouse: { select: { id: true, name: true } } },
    })
    res.status(201).json({ data: dock })
  } catch (error) {
    next(error)
  }
})

const dockUpdateSchema = z.object({
  dockCode: z.string().trim().min(1).max(20).optional(),
  allowedActivity: dockActivitySchema.optional(),
  currentStatus: dockStatusSchema.optional(),
  areaName: areaNameSchema,
  warehouseId: z.coerce.number().int().positive('Gudang wajib dipilih').optional(),
})

masterRouter.patch('/docks/:id', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const body = parse(dockUpdateSchema, req.body, 'Data dock')
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw notFound('Dock tidak ditemukan')

    const dock = await prisma.dock.findUnique({ where: { id } })
    if (!dock) throw notFound('Dock tidak ditemukan')
    if (body.warehouseId !== undefined) await assertWarehouseExists(body.warehouseId)

    const updated = await prisma.dock.update({
      where: { id },
      data: body,
      include: { warehouse: { select: { id: true, name: true } } },
    })
    res.json({ data: updated })
  } catch (error) {
    next(error)
  }
})

async function assertWarehouseExists(warehouseId: number): Promise<void> {
  const warehouse = await prisma.warehouse.findUnique({ where: { id: warehouseId } })
  if (!warehouse) throw notFound('Gudang tidak ditemukan')
}

/* --------------------------- Warehouses -------------------------- */

/**
 * Daftar gudang hanya dipakai sebagai sumber pilihan di Master Data Dock.
 * Kuota dan laporan tidak membedakan gudang — lihat catatan di schema.prisma.
 *
 * Baris gudang membawa kolom denah (`mapImageUrl`, `mapAnnotations`,
 * `mapPinScale`, `mapPointsStale`), dan gambar denah disajikan sebagai berkas
 * statis publik — URL-nya sendiri sudah cukup untuk membukanya. Karena itu
 * daftar ini dibatasi Admin seperti `/docks` dan `/warehouses/:id/map`:
 * ketiga pembacanya (Master Data, Denah Langsung, dan tab Customer) adalah
 * layar Admin. Customer mengenal gudang lewat `/api/map`, yang hanya
 * mengembalikan id, nama, dan `hasMap` sesuai aturan gudangnya.
 */
masterRouter.get('/warehouses', requireExactRole('ADMIN'), async (_req, res, next) => {
  try {
    const warehouses = await prisma.warehouse.findMany({
      orderBy: [{ isActive: 'desc' }, { id: 'asc' }],
      include: { _count: { select: { docks: true } } },
    })
    res.json({ data: warehouses })
  } catch (error) {
    next(error)
  }
})

const warehouseCreateSchema = z.object({
  name: z.string().trim().min(2, 'Nama gudang wajib diisi').max(120),
})

masterRouter.post('/warehouses', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const body = parse(warehouseCreateSchema, req.body, 'Gudang')
    const exists = await prisma.warehouse.findUnique({ where: { name: body.name } })
    if (exists) throw conflict('WAREHOUSE_NAME_TAKEN', 'Nama gudang sudah dipakai')

    const warehouse = await prisma.warehouse.create({ data: body })
    res.status(201).json({ data: warehouse })
  } catch (error) {
    next(error)
  }
})

const warehouseUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  isActive: z.boolean().optional(),
})

masterRouter.patch('/warehouses/:id', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const body = parse(warehouseUpdateSchema, req.body, 'Gudang')
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw notFound('Gudang tidak ditemukan')

    const existing = await prisma.warehouse.findUnique({ where: { id } })
    if (!existing) throw notFound('Gudang tidak ditemukan')

    // Gudang yang masih menampung dock tidak boleh dimatikan: dock adalah
    // entitas yang selalu berada di satu gudang, jadi tidak ada tempat
    // untuk memindahkannya tanpa mengubah dock satu per satu.
    if (body.isActive === false) {
      const dockCount = await prisma.dock.count({ where: { warehouseId: id } })
      if (dockCount > 0) {
        throw conflict(
          'WAREHOUSE_IN_USE',
          `Masih ada ${dockCount} dock di gudang ini. Pindahkan dulu sebelum mematikan.`,
        )
      }
    }

    if (body.name !== undefined) {
      const taken = await prisma.warehouse.findUnique({ where: { name: body.name } })
      if (taken && taken.id !== id) throw conflict('WAREHOUSE_NAME_TAKEN', 'Nama gudang sudah dipakai')
    }

    // Gudang pertama adalah gudang yang namanya juga tercetak di tiket supir
    // (lihat catatan di schema.prisma), jadi keduanya diubah bersamaan.
    const updated = await prisma.$transaction(async (tx) => {
      const warehouse = await tx.warehouse.update({ where: { id }, data: body })
      if (id === DEFAULT_WAREHOUSE_ID && body.name !== undefined) {
        await tx.warehouseSetting.update({ where: { id: DEFAULT_WAREHOUSE_ID }, data: { warehouseName: body.name } })
      }
      return warehouse
    })
    res.json({ data: updated })
  } catch (error) {
    next(error)
  }
})

/* --------------------------- Denah gudang ----------------------- */

/**
 * `GET /api/master/warehouses/:id/map` — denah + semua dock, untuk editor Admin.
 *
 * Payload ini memuat gambar denah, anotasi, skala pin, dan seluruh dock
 * gudang, jadi ia dibatasi Admin seperti `/docks`: satu-satunya pembacanya
 * adalah layar Master Data yang memang Admin. Customer mengenal denah lewat
 * `/api/map/:warehouseId`, yang lebih dulu memeriksa aturan gudang customer
 * sehingga gudang yang tidak boleh ia pakai dijawab 403. Tanpa batas di sini,
 * id di path cukup diganti untuk membaca denah gudang tersebut.
 */
masterRouter.get('/warehouses/:id/map', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw notFound('Gudang tidak ditemukan')

    const warehouse = await prisma.warehouse.findUnique({
      where: { id },
      select: {
        mapImageUrl: true,
        mapPointsStale: true,
        mapAnnotations: true,
        mapPinScale: true,
        docks: {
          orderBy: { id: 'asc' },
          select: { id: true, dockCode: true, areaName: true, mapX: true, mapY: true },
        },
      },
    })
    if (!warehouse) throw notFound('Gudang tidak ditemukan')

    res.json({
      data: {
        mapImageUrl: warehouse.mapImageUrl,
        mapPointsStale: warehouse.mapPointsStale,
        mapAnnotations: readMapAnnotations(warehouse.mapAnnotations),
        mapPinScale: readMapPinScale(warehouse.mapPinScale),
        docks: warehouse.docks,
      },
    })
  } catch (error) {
    next(error)
  }
})

/**
 * `PATCH /api/master/warehouses/:id/map` — memasang, mengganti, atau
 * menghapus gambar denah sebuah gudang.
 *
 * Mengganti gambar menaikkan `mapPointsStale` bila sudah ada titik dock:
 * titik hanya dijamin benar untuk gambar tempat ia ditaruh. Bendera itu
 * bertahan sampai Admin menyatakan titiknya sudah diperiksa — pemberitahuan
 * yang hilang sendiri akan terlupakan, dan peta yang meleset lebih buruk
 * daripada tidak ada peta.
 */
masterRouter.patch('/warehouses/:id/map', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw notFound('Gudang tidak ditemukan')

    const existing = await prisma.warehouse.findUnique({ where: { id } })
    if (!existing) throw notFound('Gudang tidak ditemukan')

    const mapImageUrl = assertMapImageUrl(req.body?.mapImageUrl)
    const replacing = mapImageUrl !== existing.mapImageUrl

    const placedCount =
      mapImageUrl === null
        ? 0
        : await prisma.dock.count({
            where: { warehouseId: id, mapX: { not: null }, mapY: { not: null } },
          })

    const mapPointsStale =
      mapImageUrl === null ? false : existing.mapPointsStale || (replacing && placedCount > 0)

    const updated = await prisma.warehouse.update({
      where: { id },
      data: { mapImageUrl, mapPointsStale },
      select: { mapImageUrl: true, mapPointsStale: true },
    })

    // Berkas lama dihapus SETELAH pembaruan berhasil: kalau penghapusan
    // didahulukan lalu update gagal, denah yang masih dipakai hilang.
    if (replacing && existing.mapImageUrl) {
      await removeUploadedFile(existing.mapImageUrl)
    }

    res.json({ data: updated })
  } catch (error) {
    next(error)
  }
})

/** `PATCH /api/master/warehouses/:id/map-verified` — Admin menyatakan titiknya benar. */
masterRouter.patch(
  '/warehouses/:id/map-verified',
  requireExactRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      if (!Number.isInteger(id)) throw notFound('Gudang tidak ditemukan')

      const existing = await prisma.warehouse.findUnique({ where: { id } })
      if (!existing) throw notFound('Gudang tidak ditemukan')

      const updated = await prisma.warehouse.update({
        where: { id },
        data: { mapPointsStale: false },
        select: { mapPointsStale: true },
      })
      res.json({ data: updated })
    } catch (error) {
      next(error)
    }
  }
)

/**
 * `PATCH /api/master/warehouses/:id/map-pin-scale` — ukuran pin dock di denah.
 *
 * Disimpan per gudang karena satu angka ini dipakai tiga layar: editor Admin,
 * tiket supir, dan denah langsung. Kalau ukurannya bisa diubah hanya untuk
 * editor, pratinjau akan berbeda dari yang dilihat supir.
 */
masterRouter.patch(
  '/warehouses/:id/map-pin-scale',
  requireExactRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      if (!Number.isInteger(id)) throw notFound('Gudang tidak ditemukan')

      const existing = await prisma.warehouse.findUnique({ where: { id } })
      if (!existing) throw notFound('Gudang tidak ditemukan')

      const mapPinScale = assertMapPinScale(req.body?.scale)

      const updated = await prisma.warehouse.update({
        where: { id },
        data: { mapPinScale },
        select: { mapPinScale: true },
      })
      res.json({ data: updated })
    } catch (error) {
      next(error)
    }
  }
)

/**
 * `PATCH /api/master/warehouses/:id/map-annotations` — menyimpan anotasi denah.
 *
 * Menulis seluruh daftar sekaligus, bukan per elemen: editor mengirim keadaan
 * akhir, dan menyimpan per elemen berarti urutan dan penghapusan harus
 * direkonstruksi di server dari deretan panggilan yang bisa terputus.
 */
masterRouter.patch(
  '/warehouses/:id/map-annotations',
  requireExactRole('ADMIN'),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id)
      if (!Number.isInteger(id)) throw notFound('Gudang tidak ditemukan')

      const existing = await prisma.warehouse.findUnique({ where: { id } })
      if (!existing) throw notFound('Gudang tidak ditemukan')

      const annotations = assertMapAnnotations(req.body?.annotations)

      await prisma.warehouse.update({
        where: { id },
        data: { mapAnnotations: annotations },
      })

      res.json({ data: { mapAnnotations: annotations } })
    } catch (error) {
      next(error)
    }
  }
)

/** `PATCH /api/master/docks/:id/map-point` — menaruh atau menghapus titik dock. */
masterRouter.patch('/docks/:id/map-point', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const point = assertMapPoint(req.body)
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw notFound('Dock tidak ditemukan')

    const existing = await prisma.dock.findUnique({ where: { id }, select: { id: true } })
    if (!existing) throw notFound('Dock tidak ditemukan')

    const updated = await prisma.dock.update({
      where: { id },
      data: { mapX: point.x, mapY: point.y },
      select: { id: true, mapX: true, mapY: true },
    })
    res.json({ data: updated })
  } catch (error) {
    next(error)
  }
})

/* -------------------------- Truck types ------------------------ */

masterRouter.get('/truck-types', async (_req, res, next) => {
  try {
    const truckTypes = await prisma.truckType.findMany({
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    })
    res.json({ data: truckTypes })
  } catch (error) {
    next(error)
  }
})

const truckTypeInputSchema = z.object({
  truckName: z.string().trim().min(2, 'Nama jenis truk wajib diisi').max(80),
  durationMinutes: z.coerce.number().int().min(30).max(480),
  sortOrder: z.coerce.number().int().min(0).max(99).default(0),
  isActive: z.boolean().default(true),
})

/**
 * `blocks_required` tidak pernah dikirim klien. Selalu diturunkan dari durasi
 * supaya angka yang dipakai mesin kuota dan yang ditampilkan di UI tidak bisa
 * berbeda — sebelumnya klien mengirimnya bebas sehingga 90 menit bisa tercatat
 * sebagai 2 blok padahal mesin mengunci 3.
 */
async function blocksForDuration(durationMinutes: number): Promise<number> {
  const settings = await getSettings()
  return blocksForDurationMinutes(durationMinutes, settings.slotUnitMinutes)
}

masterRouter.post('/truck-types', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const body = parse(truckTypeInputSchema, req.body, 'Jenis truk')
    const truckType = await prisma.truckType.create({
      data: { ...body, blocksRequired: await blocksForDuration(body.durationMinutes) },
    })
    res.status(201).json({ data: truckType })
  } catch (error) {
    next(error)
  }
})

masterRouter.patch('/truck-types/:id', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const body = parse(truckTypeInputSchema.partial(), req.body, 'Jenis truk')
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw notFound('Jenis truk tidak ditemukan')

    const existing = await prisma.truckType.findUnique({ where: { id } })
    if (!existing) throw notFound('Jenis truk tidak ditemukan')

    // Durasi baru menentukan blok baru; kalau durasi tidak ikut diubah, blok
    // lama dipertahankan apa adanya.
    const durationMinutes = body.durationMinutes ?? existing.durationMinutes
    const blocksRequired = body.durationMinutes !== undefined
      ? await blocksForDuration(durationMinutes)
      : existing.blocksRequired

    const updated = await prisma.truckType.update({
      where: { id },
      data: { ...body, blocksRequired },
    })
    res.json({ data: updated })
  } catch (error) {
    next(error)
  }
})

/* -------------------------- Process types ----------------------- */

/**
 * "Jenis Proses" (cara penanganan barang di dock), mis. Curah 30 menit atau
 * Palletize 15 menit.
 *
 * Durasi di sini **menambah** durasi jenis truk, tidak menggantinya. Karena itu
 * batas bawahnya 1 menit, bukan 30 seperti jenis truk: ini angka tambahan, dan
 * contoh nyata Palletize (15 menit) berada di bawah batas jenis truk.
 */
masterRouter.get('/process-types', async (_req, res, next) => {
  try {
    const processTypes = await prisma.processType.findMany({
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    })
    res.json({ data: processTypes })
  } catch (error) {
    next(error)
  }
})

const processTypeInputSchema = z.object({
  name: z.string().trim().min(2, 'Nama jenis proses wajib diisi').max(80),
  durationMinutes: z.coerce.number().int().min(1).max(480),
  sortOrder: z.coerce.number().int().min(0).max(99).default(0),
  isActive: z.boolean().default(true),
})

masterRouter.post('/process-types', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const body = parse(processTypeInputSchema, req.body, 'Jenis proses')
    const processType = await prisma.processType.create({ data: body })
    res.status(201).json({ data: processType })
  } catch (error) {
    next(error)
  }
})

masterRouter.patch('/process-types/:id', requireExactRole('ADMIN'), async (req, res, next) => {
  try {
    const body = parse(processTypeInputSchema.partial(), req.body, 'Jenis proses')
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) throw notFound('Jenis proses tidak ditemukan')

    const existing = await prisma.processType.findUnique({ where: { id } })
    if (!existing) throw notFound('Jenis proses tidak ditemukan')

    const updated = await prisma.processType.update({ where: { id }, data: body })
    res.json({ data: updated })
  } catch (error) {
    next(error)
  }
})
