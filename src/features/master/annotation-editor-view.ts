/**
 * Keadaan tampilan editor denah: alat aktif, zoom, dan geseran pandangan.
 *
 * Semua fungsi di sini murni dan tanpa React. Alasannya sama dengan model
 * anotasi: aturan zoom dan jepitan pandangan adalah hal yang paling mudah
 * salah dan paling sulit dilihat di layar — denah yang tergeser keluar bingkai
 * hanya tampak sebagai kotak kosong, tanpa pesan apa pun.
 */

/**
 * Alat aktif editor.
 *
 * Alat dibuat eksplisit karena tanpa itu dua arti bertabrakan pada satu klik:
 * kanvas kosong bisa berarti "batalkan pilihan" atau "taruh dock di sini".
 * Yang menang sebelumnya adalah dock yang sedang terpilih, sehingga Admin yang
 * bermaksud membatalkan pilihan diam-diam memindahkan dock.
 */
export type EditorTool = 'select' | 'zone' | 'text' | 'pin'

export const MIN_ZOOM = 1
export const MAX_ZOOM = 4
export const ZOOM_STEP = 0.25

export type Pan = { x: number; y: number }

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function roundToStep(value: number) {
  // Zoom disimpan dalam kelipatan langkah supaya menekan perbesar lalu
  // memperkecil kembali ke angka yang sama persis, bukan 1.0000000000000002.
  return Math.round(value / ZOOM_STEP) * ZOOM_STEP
}

/**
 * Geseran pandangan dalam pecahan lebar bingkai.
 *
 * Isi yang diperbesar `zoom` kali menempati [0, zoom] bingkai. Supaya tidak ada
 * latar kosong yang terlihat, geseran harus berada di [1 - zoom, 0]: di 1 - zoom
 * tepi kanan isi menempel tepi kanan bingkai, di 0 tepi kiri menempel tepi kiri.
 */
export function clampPan(pan: Pan, zoom: number): Pan {
  const min = 1 - zoom
  return {
    x: clamp(pan.x, min, 0),
    y: clamp(pan.y, min, 0),
  }
}

export function zoomIn(zoom: number): number {
  return clamp(roundToStep(zoom + ZOOM_STEP), MIN_ZOOM, MAX_ZOOM)
}

export function zoomOut(zoom: number): number {
  return clamp(roundToStep(zoom - ZOOM_STEP), MIN_ZOOM, MAX_ZOOM)
}

/**
 * Zoom baru dengan titik tengah bingkai tetap di tempatnya.
 *
 * Tanpa ini, memperbesar selalu menarik pandangan ke sudut kiri atas, sehingga
 * area yang sedang Admin kerjakan melompat keluar layar dan harus dicari ulang
 * setiap kali menekan tombol perbesar.
 */
export function zoomAt(pan: Pan, fromZoom: number, toZoom: number): Pan {
  if (fromZoom <= 0) return { x: 0, y: 0 }
  const centerX = (0.5 - pan.x) / fromZoom
  const centerY = (0.5 - pan.y) / fromZoom
  return clampPan(
    { x: 0.5 - centerX * toZoom, y: 0.5 - centerY * toZoom },
    toZoom
  )
}
