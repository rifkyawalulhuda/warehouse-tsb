/**
 * Ukuran teks denah.
 *
 * Sama seperti pin dock, teks digambar di beberapa tempat — editor Admin, tiket
 * supir, denah Customer, dan Denah Langsung — dan semuanya memakai satu rumus
 * di sini supaya yang diatur Admin benar-benar sama dengan yang dilihat supir.
 *
 * Satu angka per label, bukan tiga pilihan (kecil/sedang/besar): Admin yang
 * perlu teks sedikit lebih besar tidak seharusnya dipaksa melompat satu tingkat
 * penuh.
 *
 * Label lama hanya menyimpan `size`. Label itu tetap digambar dengan tabel
 * `LEGACY_TEXT_FONT_SIZE` yang persis sama dengan sebelumnya, sehingga denah
 * yang sudah dibuat Admin tidak berubah rupa saat fitur ini ditambahkan.
 *
 * `cqw` (persen lebar wadah), bukan px: teks yang wajar di layar 1200px
 * menutupi seluruh denah di ponsel 360px.
 */
import type { TextSize } from './map-annotations'

export const TEXT_SCALE_MIN = 50
export const TEXT_SCALE_MAX = 250

/** Ukuran dasar pada skala 100: 2% lebar denah. */
const BASE_CQW = 2

/** Lantai keterbacaan pada skala 100; tidak ikut mengecil sampai tak terbaca. */
const MIN_BASE_PX = 10

/** Langit-langit pada skala 100. */
const MAX_BASE_PX = 20

/** Lantai mutlak: di bawah ini teks tidak terbaca lagi di layar apa pun. */
const ABSOLUTE_MIN_PX = 9

/**
 * Posisi awal penggeser untuk label lama, supaya membuka panel tidak langsung
 * menggeser teksnya. Nilainya mengikuti rasio ukuran lama terhadap `md`.
 */
export const SIZE_TO_SCALE: Record<TextSize, number> = {
  sm: 70,
  md: 100,
  lg: 140,
}

/**
 * Ukuran huruf untuk label lama yang belum punya `scale`. Nilainya HARUS sama
 * dengan `TEXT_FONT_SIZE` sebelum fitur penggeser ada — label yang tidak
 * disentuh Admin tidak boleh berubah rupa.
 */
export const LEGACY_TEXT_FONT_SIZE: Record<TextSize, string> = {
  sm: 'clamp(9px, 1.4cqw, 15px)',
  md: 'clamp(10px, 2cqw, 20px)',
  lg: 'clamp(12px, 2.8cqw, 28px)',
}

/** Membatasi skala ke rentang yang bisa dipilih penggeser. */
export function clampTextScale(scale: number | null | undefined): number {
  if (typeof scale !== 'number' || !Number.isFinite(scale)) return 100
  return Math.min(TEXT_SCALE_MAX, Math.max(TEXT_SCALE_MIN, Math.round(scale)))
}

/**
 * Skala efektif sebuah label. Dipakai penggeser sebagai posisi awal: label lama
 * yang berukuran `sm` mulai di 70%, bukan di 100%.
 */
export function labelScale(label: { size: TextSize; scale?: number }): number {
  return clampTextScale(label.scale ?? SIZE_TO_SCALE[label.size])
}

/** Angka tanpa nol berekor, supaya `2.00cqw` ditulis `2cqw`. */
function trim(value: number): string {
  return String(Number(value.toFixed(2)))
}

/** Ukuran huruf dari sebuah skala, sebagai nilai CSS yang siap dipakai. */
export function labelFontSize(scale: number): string {
  const ratio = clampTextScale(scale) / 100
  const minPx = trim(Math.max(ABSOLUTE_MIN_PX, MIN_BASE_PX * ratio))
  const cqw = trim(BASE_CQW * ratio)
  const maxPx = trim(MAX_BASE_PX * ratio)
  return `clamp(${minPx}px, ${cqw}cqw, ${maxPx}px)`
}

/**
 * Satu-satunya pintu masuk untuk menggambar label.
 *
 * Label tanpa `scale` memakai tabel lama; label yang sudah disentuh Admin
 * memakai skalanya. Membedakan keduanya di sini, bukan di setiap pemanggil,
 * supaya tiga permukaan denah tidak bisa berbeda pendapat.
 */
export function labelStyle(label: { size: TextSize; scale?: number }): string {
  if (label.scale === undefined) return LEGACY_TEXT_FONT_SIZE[label.size]
  return labelFontSize(label.scale)
}
