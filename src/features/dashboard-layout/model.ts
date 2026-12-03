import type { MessageKey } from '@/lib/i18n'
import type { DashboardLayout } from '@/lib/api/types'

/**
 * Kartu yang dikenal versi klien ini. `key` adalah string pendek stabil —
 * mengganti nama komponen atau mengubah judulnya tidak boleh mengubah susunan
 * yang sudah tersimpan di akun orang.
 */
export type DashboardCardMeta = { key: string; labelKey: MessageKey }

export type LayoutState = { order: string[]; hidden: string[] }

export function defaultLayout(known: string[]): LayoutState {
  return { order: [...known], hidden: [] }
}

/**
 * Menyesuaikan susunan tersimpan dengan kartu yang benar-benar ada di versi
 * klien ini.
 *
 * Tiga hal yang dijaga:
 * 1. Kunci asing dibuang — kartu yang sudah dihapus dari kode tidak boleh
 *    menyisakan lubang.
 * 2. Duplikat dibuang, kemunculan pertama menang.
 * 3. Kartu yang belum ada di simpanan ditaruh di akhir, menurut urutan bawaan.
 *    Tanpa aturan ini, kartu baru dari versi berikutnya tidak akan pernah
 *    terlihat oleh orang yang pernah menyimpan susunan.
 *
 * Hasilnya selalu memuat semua kartu yang dikenal, dan `hidden` selalu
 * himpunan bagian dari `order`.
 */
export function normalizeLayout(
  saved: Pick<DashboardLayout, 'cardOrder' | 'hidden'> | null | undefined,
  known: string[]
): LayoutState {
  if (!saved || saved.cardOrder.length === 0) return defaultLayout(known)

  const knownSet = new Set(known)
  const order: string[] = []
  for (const key of saved.cardOrder) {
    if (knownSet.has(key) && !order.includes(key)) order.push(key)
  }
  for (const key of known) {
    if (!order.includes(key)) order.push(key)
  }

  const hidden = (saved.hidden ?? []).filter(
    (key) => knownSet.has(key) && order.includes(key)
  )
  return { order, hidden: [...new Set(hidden)] }
}

export function moveCard(order: string[], key: string, delta: -1 | 1): string[] {
  const index = order.indexOf(key)
  const target = index + delta
  if (index < 0 || target < 0 || target >= order.length) return [...order]
  const next = [...order]
  next[index] = order[target]
  next[target] = order[index]
  return next
}

export function toggleHidden(hidden: string[], key: string): string[] {
  return hidden.includes(key) ? hidden.filter((item) => item !== key) : [...hidden, key]
}
