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

/**
 * Batas ukuran pin dock, dalam persen terhadap ukuran dasar.
 *
 * Bukan angka bulat sembarang: di bawah 50% kode dock tidak terbaca di tiket
 * supir, dan di atas 250% satu pin menutupi zona di sekitarnya sehingga Admin
 * justru menghilangkan informasi yang ingin ia tampilkan.
 */
export const MAP_PIN_SCALE_MIN = 50
export const MAP_PIN_SCALE_MAX = 250
export const MAP_PIN_SCALE_DEFAULT = 100

const mapPinScaleSchema = z
  .number()
  .int()
  .min(MAP_PIN_SCALE_MIN)
  .max(MAP_PIN_SCALE_MAX)

/** Validasi ukuran pin yang dikirim Admin. Bilangan bulat, bukan pecahan. */
export function assertMapPinScale(input: unknown): number {
  const parsed = mapPinScaleSchema.safeParse(input)
  if (!parsed.success) {
    throw badRequest(
      'MAP_PIN_SCALE_INVALID',
      `Ukuran pin harus bilangan bulat ${MAP_PIN_SCALE_MIN}–${MAP_PIN_SCALE_MAX}.`
    )
  }
  return parsed.data
}

/**
 * Ukuran pin yang tersimpan, dibaca toleran.
 *
 * Baris lama atau tulisan manual di database tidak boleh membuat denah gagal
 * dirender hanya karena angkanya di luar batas — dipotong ke batas, bukan
 * dilempar.
 */
export function readMapPinScale(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return MAP_PIN_SCALE_DEFAULT
  return Math.min(Math.max(value, MAP_PIN_SCALE_MIN), MAP_PIN_SCALE_MAX)
}

/* ---------------------------- Anotasi denah ---------------------------- */

/**
 * Jenis zona. Daftar tertutup, bukan teks bebas: label zona diterjemahkan dari
 * jenisnya, jadi zona berbahasa Indonesia tidak muncul di antarmuka Inggris.
 * Teks bebas tetap tersedia sebagai elemen `text` bila Admin butuh kata lain.
 */
export const ZONE_KINDS = [
  'LOADING',
  'UNLOADING',
  'PARKING',
  'QUEUE',
  'OTHER',
] as const
export type ZoneKind = (typeof ZONE_KINDS)[number]

export const TEXT_SIZES = ['sm', 'md', 'lg'] as const
export type TextSize = (typeof TEXT_SIZES)[number]

/**
 * Batas ukuran huruf label, dalam persen. Sama dengan penggeser di klien.
 *
 * Di bawah 50% label tidak terbaca di tiket supir; di atas 250% satu label
 * menutupi zona di sekitarnya.
 */
export const TEXT_SCALE_MIN = 50
export const TEXT_SCALE_MAX = 250

/**
 * Palet warna zona. Daftar tertutup, sama seperti jenis zona: warna disimpan
 * sebagai kunci, bukan hex, supaya kontrasnya dijamin oleh kode dan bukan oleh
 * selera Admin. Palet ini juga yang dipakai klien; keduanya harus sama.
 */
export const MAP_COLORS = [
  'green',
  'blue',
  'amber',
  'violet',
  'slate',
  'red',
  'teal',
] as const
export type MapColor = (typeof MAP_COLORS)[number]

export type MapAnnotation =
  | {
      type: 'zone'
      id: string
      kind: ZoneKind
      color?: MapColor
      /** Disembunyikan dari semua denah. Tidak ada = tampil. */
      hidden?: boolean
      x: number
      y: number
      w: number
      h: number
    }
  | {
      type: 'text'
      id: string
      x: number
      y: number
      text: string
      size: TextSize
      /** 50..250. Tidak ada = label lama, digambar dengan tabel ukuran lama. */
      scale?: number
      hidden?: boolean
    }

/**
 * Batas jumlah elemen. Bukan angka ajaib: payload ini dikirim di SETIAP muatan
 * peta — tiket, detail booking, papan live — jadi denah dengan ratusan elemen
 * memperlambat semua layar itu, bukan hanya editornya.
 */
export const MAX_ANNOTATIONS = 60

/** Kotak lebih kecil dari 2% lebar gambar tidak bisa dibaca maupun diklik. */
const MIN_BOX = 0.02

const unit = z.number().finite().min(0).max(1)

const annotationSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('zone'),
    id: z.string().trim().min(1).max(40),
    kind: z.enum(ZONE_KINDS),
    // Opsional: denah yang dibuat sebelum fitur pilih warna tidak punya kolom
    // ini, dan membacanya harus tetap berhasil.
    color: z.enum(MAP_COLORS).optional(),
    /**
     * Disembunyikan dari semua denah. Opsional karena denah lama tidak punya
     * kolom ini; zod membuang kunci yang tidak ada di skema, jadi tanpa entri
     * ini Admin bisa menyimpan "disembunyikan" tetapi menerima baliknya hilang.
     */
    hidden: z.boolean().optional(),
    x: unit,
    y: unit,
    w: z.number().finite().min(MIN_BOX).max(1),
    h: z.number().finite().min(MIN_BOX).max(1),
  }),
  z.object({
    type: z.literal('text'),
    id: z.string().trim().min(1).max(40),
    x: unit,
    y: unit,
    text: z.string().trim().min(1).max(80),
    size: z.enum(TEXT_SIZES),
    /*
     * Opsional supaya denah yang dibuat sebelum penggeser ukuran teks tetap
     * valid — label itu digambar dengan tabel lama di klien. Batasnya sama
     * dengan penggeser, sehingga nilai di luar rentang tidak bisa tersimpan.
     */
    scale: z.number().int().min(TEXT_SCALE_MIN).max(TEXT_SCALE_MAX).optional(),
    hidden: z.boolean().optional(),
  }),
])

/**
 * Jaga kotak tetap di dalam gambar.
 *
 * Memotong lebar/tinggi lebih baik daripada menolak: menyeret zona melewati
 * tepi adalah hal yang wajar dilakukan Admin, dan menolak simpanan hanya
 * karena sebagian kotaknya keluar layar akan terasa seperti bug.
 */
function fitInside(annotation: MapAnnotation): MapAnnotation {
  if (annotation.type !== 'zone') return annotation
  const x = Math.min(annotation.x, 1 - MIN_BOX)
  const y = Math.min(annotation.y, 1 - MIN_BOX)
  return {
    ...annotation,
    x,
    y,
    w: Math.min(annotation.w, 1 - x),
    h: Math.min(annotation.h, 1 - y),
  }
}

function normalized(list: MapAnnotation[]): MapAnnotation[] {
  const seen = new Set<string>()
  const output: MapAnnotation[] = []
  for (const item of list) {
    // Id ganda membuat React memakai key yang sama untuk dua elemen, dan
    // menyunting satu elemen ikut mengubah yang lain.
    if (seen.has(item.id)) continue
    seen.add(item.id)
    output.push(fitInside(item))
    if (output.length >= MAX_ANNOTATIONS) break
  }
  return output
}

/**
 * Baca anotasi dari database.
 *
 * Toleran, bukan ketat: baris lama, tulisan manual di database, atau versi
 * skema yang lebih baru dari kode ini tidak boleh membuat seluruh denah gagal
 * dirender. Elemen yang tidak dikenali dibuang satu per satu.
 *
 * Skala teks di luar rentang DIPOTONG, bukan membuang labelnya: tulisan manual
 * `scale: 9000` tidak boleh menghapus teks dari denah — label yang terlalu besar
 * masih bisa dibaca, label yang hilang tidak.
 */
export function readMapAnnotations(value: unknown): MapAnnotation[] {
  if (!Array.isArray(value)) return []
  const valid: MapAnnotation[] = []
  for (const item of value) {
    const parsed = annotationSchema.safeParse(clampTextScaleOf(item))
    if (parsed.success) valid.push(parsed.data)
  }
  return normalized(valid)
}

/** Menjepit `scale` sebelum validasi baca, supaya nilai liar tidak membuang label. */
function clampTextScaleOf(item: unknown): unknown {
  if (typeof item !== 'object' || item === null) return item
  const record = item as Record<string, unknown>
  if (record.type !== 'text' || typeof record.scale !== 'number') return item
  if (!Number.isFinite(record.scale)) {
    const { scale: _ignored, ...rest } = record
    return rest
  }
  return {
    ...record,
    scale: Math.min(
      TEXT_SCALE_MAX,
      Math.max(TEXT_SCALE_MIN, Math.round(record.scale))
    ),
  }
}

/** Validasi anotasi yang dikirim Admin. Ketat: semua atau ditolak. */
export function assertMapAnnotations(input: unknown): MapAnnotation[] {
  if (!Array.isArray(input)) {
    throw badRequest('MAP_ANNOTATION_INVALID', 'Anotasi denah harus berupa daftar.')
  }
  if (input.length > MAX_ANNOTATIONS) {
    throw badRequest(
      'MAP_ANNOTATION_INVALID',
      `Denah maksimal berisi ${MAX_ANNOTATIONS} elemen.`
    )
  }
  const parsed = z.array(annotationSchema).safeParse(input)
  if (!parsed.success) {
    throw badRequest('MAP_ANNOTATION_INVALID', 'Ada elemen denah yang tidak valid.')
  }
  return normalized(parsed.data)
}

/** Bentuk denah yang dikirim ke layar pembaca. */
export interface WarehouseMap {
  mapImageUrl: string
  pinScale: number
  dockMapPoint: { dockCode: string; x: number; y: number }
  docks: { dockCode: string; x: number; y: number }[]
  annotations: MapAnnotation[]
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
      select: { mapImageUrl: true, mapAnnotations: true, mapPinScale: true },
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
    pinScale: readMapPinScale(warehouse.mapPinScale),
    dockMapPoint: {
      dockCode: assigned.dockCode,
      x: assigned.mapX,
      y: assigned.mapY,
    },
    docks: docks
      .filter((dock) => dock.mapX !== null && dock.mapY !== null)
      .map((dock) => ({ dockCode: dock.dockCode, x: dock.mapX as number, y: dock.mapY as number })),
    annotations: readMapAnnotations(warehouse.mapAnnotations),
  }
}
