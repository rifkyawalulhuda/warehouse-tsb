/**
 * Ukuran pin dock di denah.
 *
 * Pin digambar di tiga tempat — editor Admin, tiket supir, dan Denah Langsung —
 * dan ketiganya memakai rumus yang sama di sini supaya pratinjau di editor
 * benar-benar sama dengan yang dilihat supir.
 *
 * Ukurannya relatif lebar denah (`cqw`), bukan piksel tetap: pin 12px di layar
 * 1200px terbaca wajar, tapi pin yang sama menutupi separuh denah di ponsel.
 * Nilai `scale` dari Admin adalah pengali di atas ukuran dasar itu.
 *
 * Batas bawah (`min`) sengaja TIDAK ikut mengecil: di denah sempit, pin yang
 * mengecil sampai tak terbaca lebih buruk daripada pin yang sedikit berdesakan.
 * Batas atas ikut membesar bersama skala, karena di denah lebar Admin memang
 * perlu pin yang lebih besar untuk menandai dock dari jauh.
 */

export const PIN_SCALE_MIN = 50
export const PIN_SCALE_MAX = 250

/** Ukuran dasar pin pada skala 100: 1.8% lebar denah. */
const BASE_CQW = 1.8

/** Lantai keterbacaan; tidak ikut mengecil bersama denah. */
const MIN_PX = 9

/** Langit-langit pada skala 100, ikut membesar bersama skala. */
const MAX_BASE_PX = 18

/** Membatasi skala ke rentang yang bisa dipilih penggeser. */
export function clampPinScale(scale: number | null | undefined): number {
  if (typeof scale !== 'number' || !Number.isFinite(scale)) return 100
  return Math.min(PIN_SCALE_MAX, Math.max(PIN_SCALE_MIN, Math.round(scale)))
}

/**
 * Angka tanpa nol berekor, supaya `1.80cqw` ditulis `1.8cqw`.
 *
 * Nilai CSS yang sah keduanya, tapi hasil tes dan nilai yang dibaca manusia
 * jauh lebih mudah dicocokkan tanpa ekor nol.
 */
function trim(value: number): string {
  return String(Number(value.toFixed(2)))
}

/**
 * Ukuran huruf pin sebagai nilai CSS yang siap dipakai.
 *
 * `cqw` butuh wadah ber-`container-type: inline-size`; `MapScene` sudah
 * menyediakannya, dan wadah editor dibuat oleh pemanggilnya.
 */
export function pinFontSize(scale: number): string {
  const ratio = clampPinScale(scale) / 100
  const cqw = trim(BASE_CQW * ratio)
  const maxPx = trim(MAX_BASE_PX * ratio)
  return `clamp(${MIN_PX}px, ${cqw}cqw, ${maxPx}px)`
}
