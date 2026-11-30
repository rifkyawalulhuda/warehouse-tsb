export type MapPoint = { x: number; y: number }

/** Jaga nilai di 0..1. NaN dan Infinity jatuh ke tepi, bukan merusak seluruh render. */
function clamp01(value: number): number {
  if (!Number.isFinite(value)) return value > 0 ? 1 : 0
  return Math.min(1, Math.max(0, value))
}

/**
 * Titik dari posisi kursor, ternormalisasi terhadap kotak gambar.
 *
 * Tepi tetap sah: x = 0 berarti dock menempel di dinding kiri, dan memotongnya
 * ke 0.01 akan menggeser tanda itu beberapa sentimeter di lapangan.
 */
export function placePoint(nx: number, ny: number): MapPoint {
  return { x: clamp01(nx), y: clamp01(ny) }
}

/**
 * Dock dianggap sudah ditempatkan hanya bila KEDUA koordinat ada dan masuk
 * akal. Satu koordinat saja berarti penulisan yang terputus — menampilkannya
 * sebagai (x, 0) akan menaruh titik palsu di tepi atas denah.
 */
export function isPlaced(dock: {
  mapX: number | null
  mapY: number | null
}): boolean {
  const { mapX, mapY } = dock
  if (typeof mapX !== 'number' || typeof mapY !== 'number') return false
  return mapX >= 0 && mapX <= 1 && mapY >= 0 && mapY <= 1
}
