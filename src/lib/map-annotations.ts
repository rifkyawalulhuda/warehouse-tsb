/**
 * Kunci terjemahan nama zona. Dipisah dari `ZONE_KINDS` supaya tipe teks
 * terjemahan tidak bergantung pada urutan array.
 */
import type { MessageKey } from '@/lib/i18n/translate'

/**
 * Anotasi denah: zona dan teks yang digambar Admin di atas foto gudang.
 *
 * Tiga aturan yang membuat anotasi tetap terbaca di mana pun ia dipakai:
 *
 * 1. Semua koordinat ternormalisasi 0..1 terhadap gambar, sama seperti titik
 *    dock. Dengan begitu denah yang sama tetap sejajar di layar selebar apa pun
 *    dan di kanvas tiket.
 * 2. Warna zona diambil dari palet tetap, bukan dari pemilih warna bebas.
 *    Admin boleh memilih warna mana pun DARI palet itu, dan jenis zona hanya
 *    menentukan warna awalnya. Palet ini duduk di atas FOTO, jadi ia tidak
 *    boleh ikut tema terang/gelap — latar sebuah foto tidak berubah saat mode
 *    gelap dinyalakan. Setiap warna dipilih dari keluarga 700 yang kontrasnya
 *    di atas putih ≥ 4.5:1, dan label selalu putih di atas warna itu, sehingga
 *    teks tetap terbaca baik di mode terang maupun gelap.
 * 3. Ukuran teks memakai `cqw` (persen lebar wadah), bukan px. Denah yang
 *    menyusut di ponsel harus menyusutkan labelnya juga; px tetap akan
 *    menutupi seluruh peta di layar 360 px.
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
 * Palet warna zona.
 *
 * Semua dari keluarga 700, bukan pilihan bebas: zona digambar di atas FOTO,
 * dan foto tidak ikut berubah saat mode gelap dinyalakan. Keluarga 700
 * memberi kontras ≥ 4.5:1 terhadap putih maupun latar gelap, sehingga satu
 * warna tetap terbaca di kedua mode tanpa perlu varian kedua.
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

export type MapZone = {
  type: 'zone'
  id: string
  kind: ZoneKind
  /** Warna pilihan Admin. Tidak ada = warna bawaan jenis zona. */
  color?: MapColor
  /**
   * Disembunyikan dari SEMUA denah (tiket supir, Denah Langsung, papan).
   *
   * Dipakai saat Admin menyiapkan ulang denah: elemen yang belum selesai
   * digambar bisa disembunyikan tanpa harus dihapus, sehingga isinya tidak
   * hilang. Tidak ada = tampil.
   */
  hidden?: boolean
  x: number
  y: number
  w: number
  h: number
}

export type MapLabel = {
  type: 'text'
  id: string
  x: number
  y: number
  text: string
  size: TextSize
  /**
   * Ukuran huruf dalam persen, 50..250. Tidak ada = label lama yang hanya punya
   * `size`; label itu digambar dengan tabel `LEGACY_TEXT_FONT_SIZE` supaya denah
   * yang sudah dibuat Admin tidak berubah rupa.
   */
  scale?: number
  /** Disembunyikan dari semua denah. Sama seperti `MapZone.hidden`. */
  hidden?: boolean
}

export type MapAnnotation = MapZone | MapLabel

/** Batas yang sama dengan validasi server; dijaga di klien agar editor jujur. */
export const MAX_ANNOTATIONS = 60
export const MIN_BOX = 0.02
export const MAX_LABEL_LENGTH = 80

/**
 * Warna per kunci palet, bukan per jenis zona: Admin boleh memilih warna
 * sendiri, dan jenis zona hanya menentukan warna awal.
 */
export const MAP_COLOR_VALUES: Record<
  MapColor,
  { stroke: string; fill: string }
> = {
  green: { stroke: '#047857', fill: 'rgba(4, 120, 87, 0.22)' },
  blue: { stroke: '#1d4ed8', fill: 'rgba(29, 78, 216, 0.22)' },
  amber: { stroke: '#b45309', fill: 'rgba(180, 83, 9, 0.22)' },
  violet: { stroke: '#6d28d9', fill: 'rgba(109, 40, 217, 0.22)' },
  slate: { stroke: '#475569', fill: 'rgba(71, 85, 105, 0.22)' },
  red: { stroke: '#b91c1c', fill: 'rgba(185, 28, 28, 0.22)' },
  teal: { stroke: '#0f766e', fill: 'rgba(15, 118, 110, 0.22)' },
}

/**
 * Warna bawaan tiap jenis zona. Nilainya meniru palet lama supaya denah yang
 * sudah dibuat Admin tidak berubah warna saat fitur pilih warna ditambahkan.
 */
export const ZONE_DEFAULT_COLOR: Record<ZoneKind, MapColor> = {
  LOADING: 'green',
  UNLOADING: 'blue',
  PARKING: 'amber',
  QUEUE: 'violet',
  OTHER: 'slate',
}

/** Warna efektif sebuah zona: pilihan Admin, atau bawaan jenisnya. */
export function zoneColor(zone: MapZone): MapColor {
  return zone.color ?? ZONE_DEFAULT_COLOR[zone.kind]
}

export function zonePalette(zone: MapZone): { stroke: string; fill: string } {
  return MAP_COLOR_VALUES[zoneColor(zone)]
}

/** Nilai `clamp` per ukuran; dipakai sebagai `fontSize` sehingga ikut lebar peta. */
export const TEXT_FONT_SIZE: Record<TextSize, string> = {
  sm: 'clamp(9px, 1.4cqw, 15px)',
  md: 'clamp(10px, 2cqw, 20px)',
  lg: 'clamp(12px, 2.8cqw, 28px)',
}

/** Latar label teks: netral gelap, kontras ≥ 7:1 dengan teks putih. */
export const LABEL_BACKGROUND = 'rgba(15, 23, 42, 0.82)'

export const ZONE_LABEL_KEY: Record<ZoneKind, MessageKey> = {
  LOADING: 'map.zone.LOADING',
  UNLOADING: 'map.zone.UNLOADING',
  PARKING: 'map.zone.PARKING',
  QUEUE: 'map.zone.QUEUE',
  OTHER: 'map.zone.OTHER',
}

/**
 * Toleran terhadap muatan lama: `annotations` bisa tidak ada pada server yang
 * belum diperbarui, dan satu elemen rusak tidak boleh menghapus seluruh denah.
 * Penyaringan di sini hanya untuk bentuk, bukan pengganti validasi server.
 */
export function readAnnotations(value: unknown): MapAnnotation[] {
  if (!Array.isArray(value)) return []
  const output: MapAnnotation[] = []
  for (const item of value) {
    const annotation = readAnnotation(item)
    if (annotation) output.push(annotation)
  }
  return output
}

function isFiniteUnit(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
  )
}

/**
 * Satu elemen dibaca menjadi salinan bersih, bukan sekadar diperiksa.
 *
 * Warna di luar palet DIBUANG sementara zonanya tetap dipakai: warna adalah
 * hiasan, dan zona tanpa warna masih menunjukkan area yang benar. Membuang
 * seluruh zona karena satu warna asing akan menghapus denah yang sebenarnya
 * masih terbaca.
 */
function readAnnotation(value: unknown): MapAnnotation | null {
  if (typeof value !== 'object' || value === null) return null
  const item = value as Record<string, unknown>
  if (typeof item.id !== 'string' || item.id === '') return null
  if (!isFiniteUnit(item.x) || !isFiniteUnit(item.y)) return null

  if (item.type === 'zone') {
    if (
      !ZONE_KINDS.includes(item.kind as ZoneKind) ||
      !isFiniteUnit(item.w) ||
      !isFiniteUnit(item.h)
    ) {
      return null
    }
    const zone: MapZone = {
      type: 'zone',
      id: item.id,
      kind: item.kind as ZoneKind,
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
    }
    if (MAP_COLORS.includes(item.color as MapColor)) {
      zone.color = item.color as MapColor
    }
    if (item.hidden === true) zone.hidden = true
    return zone
  }

  if (item.type === 'text') {
    if (
      typeof item.text !== 'string' ||
      item.text.trim() === '' ||
      !TEXT_SIZES.includes(item.size as TextSize)
    ) {
      return null
    }
    return {
      type: 'text',
      id: item.id,
      x: item.x,
      y: item.y,
      text: item.text,
      size: item.size as TextSize,
      ...(typeof item.scale === 'number' &&
      Number.isFinite(item.scale) &&
      item.scale >= 0
        ? { scale: item.scale }
        : {}),
      ...(item.hidden === true ? { hidden: true } : {}),
    }
  }

  return null
}
