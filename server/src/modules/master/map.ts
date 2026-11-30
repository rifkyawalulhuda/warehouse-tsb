import { z } from 'zod'
import { badRequest } from '../../lib/http-error'
import { prisma } from '../../lib/prisma'
import { uploadedFileName } from '../settings/uploads'

/**
 * URL denah harus milik folder unggahan kita. Tanpa ini Admin bisa menaruh
 * URL domain lain, dan halaman tiket publik akan memuat gambar pihak ketiga
 * ke setiap supir yang memindai.
 */
const mapImageUrlSchema = z.string().trim().nullable()

/** Titik ternormalisasi 0..1. Keduanya harus diisi atau keduanya kosong. */
const mapPointSchema = z.object({
  x: z.number().finite().min(0).max(1).nullable(),
  y: z.number().finite().min(0).max(1).nullable(),
})

export function assertMapImageUrl(input: unknown): string | null {
  const parsed = mapImageUrlSchema.safeParse(input)
  if (!parsed.success) {
    throw badRequest('MAP_IMAGE_INVALID', 'URL gambar denah tidak dikenal.')
  }
  if (parsed.data !== null && uploadedFileName(parsed.data) === null) {
    throw badRequest('MAP_IMAGE_INVALID', 'URL gambar denah tidak dikenal.')
  }
  return parsed.data
}

/**
 * Ubah galat zod jadi kode yang dikenali klien.
 *
 * Titik setengah jadi (hanya x atau hanya y) ditolak, bukan dibiarkan tersimpan:
 * pembacaan peta memperlakukan titik setengah jadi sebagai "belum ditempatkan",
 * jadi menyimpannya hanya menyembunyikan kesalahan penulisan.
 */
export function assertMapPoint(input: unknown): { x: number | null; y: number | null } {
  const parsed = mapPointSchema.safeParse(input)
  if (!parsed.success) {
    throw badRequest('MAP_POINT_INVALID', 'Titik denah harus bernilai 0 sampai 1 untuk x dan y.')
  }
  const { x, y } = parsed.data
  if ((x === null) !== (y === null)) {
    throw badRequest('MAP_POINT_INVALID', 'Titik denah harus berisi x dan y sekaligus.')
  }
  return { x, y }
}

/** Bentuk denah yang dikirim ke layar pembaca. */
export interface WarehouseMap {
  mapImageUrl: string
  dockMapPoint: { dockCode: string; x: number; y: number }
  docks: { dockCode: string; x: number; y: number }[]
}

/**
 * Bentuk denah untuk halaman baca (tiket supir, detail booking customer).
 *
 * Mengembalikan null bila salah satu syarat tidak terpenuhi, dan itu memang
 * jawaban yang benar: denah tanpa dock yang disorot tidak menjawab pertanyaan
 * "saya harus ke mana", dan dock tanpa titik tidak punya tempat di gambar.
 * Layar pemanggil cukup tidak menampilkan blok denah — tidak ada keadaan
 * setengah jadi yang perlu ditangani di klien.
 *
 * Titik setengah jadi (hanya x atau hanya y) sengaja tidak dianggap terpasang,
 * walau endpoint tulis menolaknya: baris lama atau tulisan manual di database
 * tidak boleh muncul sebagai titik di (x, 0) di tepi atas denah.
 */
export async function warehouseMapPayload(
  warehouseId: number | null,
  dockId: number | null
): Promise<WarehouseMap | null> {
  if (warehouseId === null || dockId === null) return null

  const [warehouse, docks] = await Promise.all([
    prisma.warehouse.findUnique({
      where: { id: warehouseId },
      select: { mapImageUrl: true },
    }),
    prisma.dock.findMany({
      where: { warehouseId, mapX: { not: null }, mapY: { not: null } },
      select: { id: true, dockCode: true, mapX: true, mapY: true },
      orderBy: { id: 'asc' },
    }),
  ])

  if (!warehouse?.mapImageUrl) return null

  const assigned = docks.find((dock) => dock.id === dockId)
  if (!assigned || assigned.mapX === null || assigned.mapY === null) return null

  return {
    mapImageUrl: warehouse.mapImageUrl,
    dockMapPoint: {
      dockCode: assigned.dockCode,
      x: assigned.mapX,
      y: assigned.mapY,
    },
    docks: docks
      .filter((dock) => dock.mapX !== null && dock.mapY !== null)
      .map((dock) => ({ dockCode: dock.dockCode, x: dock.mapX as number, y: dock.mapY as number })),
  }
}
