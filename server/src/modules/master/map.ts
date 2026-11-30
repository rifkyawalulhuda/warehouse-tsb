import { z } from 'zod'
import { badRequest } from '../../lib/http-error'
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
