/**
 * Zoom dan geser untuk pratinjau denah.
 *
 * Berbeda dari `annotation-editor-view.ts`: di sana isi selalu selebar bingkai
 * (kanvas editor), jadi geseran disimpan sebagai pecahan bingkai. Pratinjau
 * menampilkan SELURUH gambar — bila perlu dengan pita kosong di kiri-kanan atau
 * atas-bawah — sehingga isinya bisa lebih kecil dari bingkai. Memakai model
 * pecahan di sini akan menggeser denah lebih jauh daripada isinya dan
 * menyisakan latar kosong yang tidak pernah bisa dikembalikan ke tengah.
 *
 * Karena itu semua angka di sini dalam piksel, dan geseran diukur dari titik
 * tengah bingkai. Isi selalu terpasang di tengah, jadi `pan = 0` berarti
 * "gambar di tengah" pada zoom berapa pun.
 */

export const PREVIEW_MIN_ZOOM = 1
export const PREVIEW_MAX_ZOOM = 4
export const PREVIEW_ZOOM_STEP = 0.25

export type ZoomPoint = { x: number; y: number }
export type ZoomSize = { w: number; h: number }

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

/**
 * Zoom dibulatkan ke kelipatan langkah supaya menekan perbesar lalu memperkecil
 * kembali ke angka yang sama persis, bukan 1.0000000000000002.
 */
function roundToStep(value: number) {
  return Math.round(value / PREVIEW_ZOOM_STEP) * PREVIEW_ZOOM_STEP
}

export function clampZoom(zoom: number): number {
  return clamp(roundToStep(zoom), PREVIEW_MIN_ZOOM, PREVIEW_MAX_ZOOM)
}

export function zoomIn(zoom: number): number {
  return clampZoom(zoom + PREVIEW_ZOOM_STEP)
}

export function zoomOut(zoom: number): number {
  return clampZoom(zoom - PREVIEW_ZOOM_STEP)
}

/**
 * Ukuran gambar setelah dipaskan ke dalam bingkai tanpa memotong apa pun.
 *
 * `natural` adalah ukuran asli gambar (dari `naturalWidth`/`naturalHeight`).
 * Bila salah satunya belum diketahui — gambar belum termuat — hasilnya nol dan
 * pemanggil wajib memakai cadangan, bukan membagi dengan nol.
 */
export function fitSize(natural: ZoomSize, frame: ZoomSize): ZoomSize {
  if (natural.w <= 0 || natural.h <= 0 || frame.w <= 0 || frame.h <= 0) {
    return { w: 0, h: 0 }
  }
  const scale = Math.min(frame.w / natural.w, frame.h / natural.h)
  return { w: natural.w * scale, h: natural.h * scale }
}

/**
 * Menahan geseran agar isi tidak meninggalkan bingkai.
 *
 * Isi yang diperbesar `zoom` kali berukuran `content * zoom` dan tetap
 * berpusat. Sisa ruang di tiap sisi adalah `(ukuran isi - bingkai) / 2`, jadi
 * geseran hanya boleh bergerak sejauh itu. Bila isi masih lebih kecil dari
 * bingkai pada satu sumbu, batasnya nol — sumbu itu terkunci di tengah.
 */
export function clampPan(
  pan: ZoomPoint,
  zoom: number,
  content: ZoomSize,
  frame: ZoomSize
): ZoomPoint {
  const maxX = Math.max(0, (content.w * zoom - frame.w) / 2)
  const maxY = Math.max(0, (content.h * zoom - frame.h) / 2)
  // `|| 0` mengubah -0 menjadi 0. Nilainya sama, tapi -0 yang bocor ke gaya
  // CSS `translate(-0px)` membuat hasil dan tangkapan layar sulit dibandingkan.
  return {
    x: clamp(pan.x, -maxX, maxX) || 0,
    y: clamp(pan.y, -maxY, maxY) || 0,
  }
}

/**
 * Geseran baru setelah zoom, dengan titik `focus` tetap di bawah jari/kursor.
 *
 * `focus` dalam piksel dari sudut kiri-atas bingkai. Isi yang berada di bawah
 * titik itu sebelum zoom adalah `(focus - tengah - pan) / fromZoom`; setelah
 * zoom ia harus kembali ke titik yang sama, sehingga
 * `pan' = focus - tengah - isi * toZoom`.
 *
 * Tanpa ini, memperbesar selalu menarik pandangan ke tengah dan bagian denah
 * yang sedang ditunjuk menjauh — persis yang membuat orang menyeret denah
 * bolak-balik saat mencari satu dock.
 */
export function zoomAt(
  pan: ZoomPoint,
  fromZoom: number,
  toZoom: number,
  focus: ZoomPoint,
  content: ZoomSize,
  frame: ZoomSize
): ZoomPoint {
  if (fromZoom <= 0) return { x: 0, y: 0 }
  if (fromZoom === toZoom) return pan
  const cx = focus.x - frame.w / 2
  const cy = focus.y - frame.h / 2
  return clampPan(
    {
      x: cx - ((cx - pan.x) / fromZoom) * toZoom,
      y: cy - ((cy - pan.y) / fromZoom) * toZoom,
    },
    toZoom,
    content,
    frame
  )
}
