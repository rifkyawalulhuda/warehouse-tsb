/**
 * Fungsi murni halaman Papan Informasi customer.
 *
 * Semua penyaringan di sini berjalan di atas daftar yang SUDAH disaring server
 * (aktif, terbit, belum kedaluwarsa, gudang). Klien tidak pernah menambah atau
 * mengurangi izin — hanya mempersempit tampilan menurut jenis dan teks yang
 * diketik pengguna.
 */
import type { InfoItem, InfoKind } from '@/lib/api/types'
import { TIME_ZONE } from '@/lib/format'
import { INFO_KINDS } from '@/features/info-board/shared'

export type InfoKindParam = 'announcement' | 'hours' | 'guide'

const KIND_TO_PARAM: Record<InfoKind, InfoKindParam> = {
  ANNOUNCEMENT: 'announcement',
  HOURS: 'hours',
  GUIDE: 'guide',
}

const PARAM_TO_KIND: Record<InfoKindParam, InfoKind> = {
  announcement: 'ANNOUNCEMENT',
  hours: 'HOURS',
  guide: 'GUIDE',
}

export { INFO_KINDS }

export type InfoSearch = { jenis?: InfoKindParam; q?: string }

/**
 * Search param halaman: nilai asing (tautan lama, salah ketik) diabaikan,
 * jadi URL yang tidak dikenal tidak pernah membuat halaman galat. `q` yang
 * kosong tidak ditulis ke URL supaya `/info` tetap bersih.
 */
export function parseInfoSearch(search: Record<string, unknown>): InfoSearch {
  const jenis =
    search.jenis === 'announcement' ||
    search.jenis === 'hours' ||
    search.jenis === 'guide'
      ? search.jenis
      : undefined
  const q =
    typeof search.q === 'string' && search.q.trim() !== ''
      ? search.q
      : undefined

  return {
    ...(jenis ? { jenis } : {}),
    ...(q ? { q } : {}),
  }
}

export function kindFromParam(param: InfoKindParam | undefined): InfoKind | null {
  return param ? PARAM_TO_KIND[param] : null
}

export function kindToParam(kind: InfoKind): InfoKindParam {
  return KIND_TO_PARAM[kind]
}

export type InfoFilter = { q?: string; kind?: InfoKind | null }

/** Judul, isi, dan langkah (judul + isi) ikut dicari, tanpa peka huruf. */
export function matchesInfoQuery(
  item: Pick<InfoItem, 'title' | 'body' | 'steps'>,
  needle: string
): boolean {
  const text = needle.trim().toLowerCase()
  if (!text) return true

  const fields: string[] = [item.title, item.body ?? '']
  for (const step of item.steps ?? []) {
    fields.push(step.title ?? '', step.body ?? '')
  }

  return fields.some((field) => field.toLowerCase().includes(text))
}

export function filterInfoItems(
  items: InfoItem[],
  filter: InfoFilter
): InfoItem[] {
  return items.filter((item) => {
    if (filter.kind && item.kind !== filter.kind) return false
    return matchesInfoQuery(item, filter.q ?? '')
  })
}

export function countInfoByKind(
  items: InfoItem[]
): Record<InfoKind | 'all', number> {
  const counts: Record<InfoKind | 'all', number> = {
    all: items.length,
    ANNOUNCEMENT: 0,
    HOURS: 0,
    GUIDE: 0,
  }
  for (const item of items) counts[item.kind] += 1
  return counts
}

export function findInfoItem(
  items: InfoItem[],
  id: string | undefined
): InfoItem | undefined {
  if (!id) return undefined
  return items.find((item) => item.id === id)
}

/**
 * Item setelah `id` dalam daftar yang sedang tampil (daftar tersaring), untuk
 * tautan "Berikutnya". Tidak memutar ke awal: item terakhir tidak punya
 * berikutnya.
 */
export function nextInfoItem(
  items: InfoItem[],
  id: string | undefined
): InfoItem | undefined {
  if (!id) return undefined
  const index = items.findIndex((item) => item.id === id)
  if (index === -1) return undefined
  return items[index + 1]
}

export function unreadAnnouncementCount(items: InfoItem[]): number {
  return items.filter((item) => item.kind === 'ANNOUNCEMENT' && !item.read)
    .length
}

/**
 * Urutan kartu Beranda: item tetap dalam urutan server, KECUALI pengumuman
 * yang belum dibaca, yang naik ke atas kelompok pengumumannya.
 *
 * Server tidak bisa mengurutkan menurut "sudah dibaca" tanpa join per akun,
 * dan itu urutan untuk SEMUA akun — padahal yang menentukan "BARU" adalah
 * pembaca ini. Sisanya (jam kantor, panduan, urutan antar-jenis, sematan)
 * tidak disentuh: memindahkan item ke luar jenisnya berarti merebut
 * keputusan rangkaian Admin.
 */
export function sortInfoItems<T extends Pick<InfoItem, 'kind' | 'read'>>(
  items: T[]
): T[] {
  const indices = items
    .map((item, index) => (item.kind === 'ANNOUNCEMENT' ? index : -1))
    .filter((index) => index !== -1)
  if (indices.length === 0) return items

  // Pengumuman hanya bisa dipindah di dalam bloknya sendiri. Bloknya harus
  // bersambung menurut urutan server; bila tidak, urutan dibiarkan apa adanya
  // daripada menebak posisi yang benar.
  const first = indices[0]
  const last = indices[indices.length - 1]
  if (last - first + 1 !== indices.length) return items

  const announcements = items.slice(first, last + 1)
  const ordered = [
    ...announcements.filter((item) => item.read === false),
    ...announcements.filter((item) => item.read !== false),
  ]
  return [...items.slice(0, first), ...ordered, ...items.slice(last + 1)]
}

export type DateRail = { day: string; month: string }

/**
 * Tanggal di rel kiri daftar: nomor hari dua digit di atas singkatan bulan
 * menurut zona waktu gudang (`Asia/Jakarta`), bukan zona peramban. Lokal
 * dipilih oleh pemanggil agar singkatan bulan mengikuti bahasa antarmuka.
 */
export function dateRail(
  value: string | null | undefined,
  locale = 'id-ID'
): DateRail | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null

  const parts = new Intl.DateTimeFormat(locale, {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: 'short',
  }).formatToParts(date)
  const day = parts.find((part) => part.type === 'day')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  if (!day || !month) return null
  return { day, month }
}
