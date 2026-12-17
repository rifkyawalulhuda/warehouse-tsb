/**
 * Papan Informasi — layar Admin yang menulis isi papan di Beranda customer.
 *
 * Berkas ini memuat potongan yang dipakai lebih dari satu tempat di fitur:
 * label jenis, aturan status baris, dan pembentuk isian dari item. Aturan
 * status sengaja satu fungsi: tabel, dialog, dan tes harus sepakat tentang
 * arti "Terjadwal" dan "Kedaluwarsa".
 */
import { BookOpen, Clock, Megaphone } from 'lucide-react'
import type { InfoItem, InfoKind } from '@/lib/api/types'
import type { MessageKey } from '@/lib/i18n/translate'

export const INFO_KINDS: InfoKind[] = ['ANNOUNCEMENT', 'HOURS', 'GUIDE']

/** Ikon per jenis, dipakai kartu Beranda, daftar, dan artikel. */
export const infoKindIcon: Record<InfoKind, typeof Megaphone> = {
  ANNOUNCEMENT: Megaphone,
  HOURS: Clock,
  GUIDE: BookOpen,
}

export const infoKindLabelKey = {
  ANNOUNCEMENT: 'infoBoard.kind.announcement',
  HOURS: 'infoBoard.kind.hours',
  GUIDE: 'infoBoard.kind.guide',
} as const satisfies Record<InfoKind, MessageKey>

/**
 * Status satu baris, dihitung saat gambar (bukan disimpan): jam berjalan terus
 * setelah halaman dibuka, jadi item terjadwal harus berubah sendiri.
 *
 * Urutannya mengikuti spesifikasi: nonaktif lebih dulu — item yang dimatikan
 * Admin tidak tayang besok pun, jadi tanggalnya tidak boleh menutupi fakta itu.
 */
export type InfoStatus = 'inactive' | 'scheduled' | 'expired' | 'active'

export const infoStatusLabelKey = {
  inactive: 'infoBoard.status.inactive',
  scheduled: 'infoBoard.status.scheduled',
  expired: 'infoBoard.status.expired',
  active: 'infoBoard.status.active',
} as const satisfies Record<InfoStatus, MessageKey>

/**
 * Penanda "BARU" hanya untuk pengumuman yang server nyatakan belum dibaca.
 * Papan Admin tidak mengirim `read`, dan `read` yang hilang bukan alasan
 * menandai item baru — itu hanya akan memunculkan titik untuk semua orang.
 */
export function isInfoUnread(
  item: Pick<InfoItem, 'kind' | 'read'>
): boolean {
  return item.kind === 'ANNOUNCEMENT' && item.read === false
}

export function infoStatus(
  item: Pick<InfoItem, 'isActive' | 'publishedAt' | 'expiresAt'>,
  now: number = Date.now()
): InfoStatus {
  if (item.isActive === false) return 'inactive'
  if (new Date(item.publishedAt).getTime() > now) return 'scheduled'
  if (item.expiresAt && new Date(item.expiresAt).getTime() <= now) {
    return 'expired'
  }
  return 'active'
}

/** Batas server, dipakai juga untuk penghitung dan `maxLength` di form. */
export const INFO_LIMITS = {
  title: 120,
  body: 4000,
  stepTitle: 120,
  stepBody: 2000,
  steps: 30,
  /** Heuristik ungguhan di peramban; server tetap menolak berkas besar. */
  imageMaxEdge: 1600,
} as const

/** Langkah dalam bentuk isian; `key` hanya untuk React, bukan untuk server. */
export type InfoStepForm = {
  key: string
  title: string
  body: string
  imageUrl: string | null
  videoUrl: string
}

/** Nilai mentah form. Tanggal berbentuk `datetime-local` atau kosong. */
export type InfoForm = {
  kind: InfoKind
  title: string
  body: string
  warehouseId: string
  isPinned: boolean
  isActive: boolean
  publishedAt: string
  expiresAt: string
  steps: InfoStepForm[]
}

let stepCounter = 0
export function newStepKey() {
  stepCounter += 1
  return `step-${stepCounter}`
}

export function emptyStep(): InfoStepForm {
  return {
    key: newStepKey(),
    title: '',
    body: '',
    imageUrl: null,
    videoUrl: '',
  }
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/**
 * ISO → nilai `datetime-local` dalam jam perangkat.
 *
 * `datetime-local` tidak membawa zona, jadi konversi lewat waktu lokal
 * pengguna: Admin mengetik jam dinding, bukan jam UTC.
 */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Nilai `datetime-local` → ISO; kosong berarti null (terbit sekarang). */
export function localInputToIso(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}

/** Isian dialog dari item yang sedang diubah; `null` untuk item baru. */
export function formFromItem(item: InfoItem | null): InfoForm {
  if (!item) {
    return {
      kind: 'ANNOUNCEMENT',
      title: '',
      body: '',
      warehouseId: '',
      isPinned: false,
      isActive: true,
      publishedAt: '',
      expiresAt: '',
      steps: [],
    }
  }
  return {
    kind: item.kind,
    title: item.title,
    body: item.body,
    warehouseId: item.warehouseId ? String(item.warehouseId) : '',
    isPinned: item.isPinned,
    isActive: item.isActive ?? true,
    publishedAt: isoToLocalInput(item.publishedAt),
    expiresAt: isoToLocalInput(item.expiresAt),
    steps: item.steps.map((step) => ({
      key: step.id,
      title: step.title ?? '',
      body: step.body ?? '',
      imageUrl: step.imageUrl,
      videoUrl: step.videoUrl ?? '',
    })),
  }
}

/** Langkah terisi = punya isi yang akan dikirim server. */
export function filledSteps(form: InfoForm): InfoStepForm[] {
  return form.steps.filter(
    (step) =>
      step.title.trim() ||
      step.body.trim() ||
      step.imageUrl ||
      step.videoUrl.trim()
  )
}

/**
 * Nama field dari `details[].path` pada `VALIDATION_ERROR`, mis. `steps.2.title`
 * → `steps`. Path kosong berarti kesalahan berlaku untuk seluruh isian.
 */
export function errorFieldFromDetails(details: unknown): string | null {
  if (!Array.isArray(details)) return null
  for (const entry of details) {
    const path = (entry as { path?: unknown })?.path
    if (typeof path === 'string' && path) return path.split('.')[0]
  }
  return null
}
