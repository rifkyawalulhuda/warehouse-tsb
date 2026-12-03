import { z } from 'zod'
import type { InfoKind } from '@prisma/client'
import { badRequest } from '../../lib/http-error'
import { parse } from '../../lib/validate'

/**
 * Bentuk tulisan Admin untuk papan informasi.
 *
 * Isi papan ditampilkan apa adanya di layar customer, bukan HTML, jadi
 * validasi di sini hanya soal bentuk dan panjang — tidak ada pembersihan tag
 * karena tidak ada tempat yang menafsirkan tag itu sebagai markup.
 */

export const MAX_STEPS = 30

const TITLE_MAX = 120
const BODY_MAX = 4000
const STEP_BODY_MAX = 2000

const instantSchema = z.iso.datetime({ offset: true })

const stepSchema = z.object({
  title: z.string().trim().max(TITLE_MAX, `Judul langkah maksimal ${TITLE_MAX} karakter`).nullish(),
  body: z.string().trim().max(STEP_BODY_MAX, `Isi langkah maksimal ${STEP_BODY_MAX} karakter`).nullish(),
  imageUrl: z.string().trim().max(255, 'URL gambar terlalu panjang').nullish(),
  videoUrl: z.string().trim().max(500, 'URL video maksimal 500 karakter').nullish(),
})

export type InfoStepInput = z.infer<typeof stepSchema>

/**
 * Bentuk kiriman.
 *
 * `1..120` dijaga skema di bawah (batas 120 juga ada di kolom database).
 * `body` dan `steps` sengaja `nullish` — kekosongannya ditentukan bersama
 * jenis item di `validateInfo`, bukan oleh skema. `publishedAt: null` berarti
 * "sekarang", sama dengan bawaan kolom di database.
 */
const infoSchema = z.object({
  kind: z.enum(['ANNOUNCEMENT', 'HOURS', 'GUIDE']),
  title: z
    .string()
    .trim()
    .min(1, 'Judul wajib diisi')
    .max(TITLE_MAX, `Judul maksimal ${TITLE_MAX} karakter`),
  body: z.string().trim().max(BODY_MAX, `Isi maksimal ${BODY_MAX} karakter`).nullish(),
  warehouseId: z.number().int().positive().nullish(),
  sortOrder: z.number().int().optional(),
  isPinned: z.boolean().optional(),
  isActive: z.boolean().optional(),
  publishedAt: instantSchema.nullish(),
  expiresAt: instantSchema.nullish(),
  steps: z
    .array(stepSchema)
    .max(MAX_STEPS, `Langkah maksimal ${MAX_STEPS}`)
    .nullish(),
})

export type InfoInput = z.infer<typeof infoSchema>

/** Baris yang ditulis ke `info_items`; selalu lengkap, siap untuk create/update. */
export type InfoItemValues = {
  kind: InfoKind
  title: string
  body: string
  warehouseId: number | null
  sortOrder: number
  isPinned: boolean
  isActive: boolean
  /** Selalu terisi: `validateInfo` mengisi "sekarang" bila formulir kosong. */
  publishedAt: Date
  expiresAt: Date | null
  createdById: string
  steps: { title: string | null; body: string | null; imageUrl: string | null; videoUrl: string | null }[]
}

function invalid(path: string, message: string): never {
  throw badRequest('VALIDATION_ERROR', 'Data informasi tidak valid', [{ path, message }])
}

/**
 * Tautan video hanya `https://`: papan dibuka di perangkat yang bisa berada di
 * jaringan kantor, dan tautan `http://` membuat peramban memblokir atau
 * memperingatkan pemutaran.
 */
function validateVideo(value: string | null, path: string) {
  if (value === null) return
  if (!value.startsWith('https://')) {
    throw badRequest('INFO_VIDEO_INVALID', 'Tautan video harus diawali https://', [
      { path, message: 'Tautan video harus diawali https://' },
    ])
  }
}

/**
 * Gambar langkah harus berkas dari unggahan info sendiri. Bentuknya sama
 * dengan yang dihasilkan `PUT /api/uploads/info` untuk nama berkas `info-*`:
 * tanpa syarat ini, logo atau denah bisa dipasang sebagai gambar langkah lalu
 * terhapus pembersih unggahan yatim saat diganti.
 */
const INFO_IMAGE_RE = /^\/api\/uploads\/info-[A-Za-z0-9-]+\.(png|jpe?g)$/i

function validateImage(value: string | null, path: string) {
  if (value === null) return
  if (!INFO_IMAGE_RE.test(value)) {
    throw badRequest('INFO_IMAGE_INVALID', 'Gambar langkah harus diunggah lewat Papan Informasi', [
      { path, message: 'Gambar langkah harus diunggah lewat Papan Informasi' },
    ])
  }
}

/** Nilai kosong dari formulir berarti "tidak diisi", bukan teks kosong. */
function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' ? null : trimmed
}

function toDate(value: string | null | undefined): Date | null {
  return value === null || value === undefined ? null : new Date(value)
}

/**
 * Validasi satu baris utuh, sesudah kiriman form digabung dengan data lama.
 *
 * Kekhususan jenis dijalankan sesudah bentuk dasar lolos lewat `parse`:
 * aturan "pengumuman wajib berisi" hanya masuk akal bila judul dan jenisnya
 * sendiri sudah sah. `createdById` diberikan pemanggil dari sesi, tidak pernah
 * dari badan permintaan.
 */
export function validateInfo(
  value: unknown,
  createdById: string,
  now: Date = new Date()
): InfoItemValues {
  const body = parse(infoSchema, value, 'Data informasi')

  const bodyText = body.body?.trim() ?? ''
  const steps = (body.steps ?? []).map((step, index) => {
    const path = `steps.${index}`
    const title = blankToNull(step.title)
    const stepBody = blankToNull(step.body)
    const imageUrl = blankToNull(step.imageUrl)
    const videoUrl = blankToNull(step.videoUrl)

    validateVideo(videoUrl, `${path}.videoUrl`)
    validateImage(imageUrl, `${path}.imageUrl`)
    if (!title && !stepBody && !imageUrl && !videoUrl) {
      invalid(path, 'Langkah minimal punya judul, isi, gambar, atau video')
    }
    return { title, body: stepBody, imageUrl, videoUrl }
  })

  if (body.kind === 'GUIDE') {
    if (bodyText === '' && steps.length === 0) {
      invalid('body', 'Panduan minimal berisi isi atau satu langkah')
    }
  } else {
    if (bodyText === '') {
      invalid('body', body.kind === 'HOURS' ? 'Jam kantor wajib berisi' : 'Pengumuman wajib berisi')
    }
    if (steps.length > 0) invalid('steps', 'Hanya panduan yang boleh punya langkah')
  }

  const publishedAt = toDate(body.publishedAt) ?? now
  const expiresAt = toDate(body.expiresAt)
  if (expiresAt && expiresAt.getTime() <= publishedAt.getTime()) {
    invalid('expiresAt', 'Waktu kedaluwarsa harus setelah waktu terbit')
  }

  // Waktu terbit kosong diisi `now` yang sama dengan pembanding `expiresAt`,
  // supaya keduanya dinilai dalam satu patokan waktu. `now` ini juga yang
  // benar-benar disimpan (bukan dibiarkan kosong untuk diisi kolom database),
  // jadi nilai yang dibandingkan dan nilai yang tersimpan tidak pernah berbeda.
  return {
    kind: body.kind,
    title: body.title,
    body: bodyText,
    warehouseId: body.warehouseId ?? null,
    sortOrder: body.sortOrder ?? 0,
    isPinned: body.isPinned ?? false,
    isActive: body.isActive ?? true,
    publishedAt,
    expiresAt,
    createdById,
    steps,
  }
}

/** Baris formulir untuk PATCH sebelum digabung dengan data lama. */
export function parseInfoInput(value: unknown): Partial<InfoInput> {
  return parse(infoSchema.partial(), value, 'Data informasi')
}
