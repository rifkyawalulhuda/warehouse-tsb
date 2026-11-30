/** Ukuran setelah diperkecil agar sisi terpanjang tidak melebihi `maxEdge`. */
export function fitWithin(width: number, height: number, maxEdge: number) {
  const longest = Math.max(width, height)
  if (longest <= maxEdge) return { width, height }
  const scale = maxEdge / longest
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  }
}

/**
 * Perkecil gambar di peramban sebelum diunggah.
 *
 * Denah difoto dari kertas A3 dan bisa 6 MB; memperkecilnya di sini membuat
 * unggahan berhasil di jaringan gudang tanpa menurunkan ketajaman yang
 * terlihat di layar ponsel. PNG tetap PNG (garis denah tajam), JPEG tetap
 * JPEG (foto), supaya jenis gambar aslinya tidak berubah.
 */
export async function downscaleImage(
  file: Blob,
  maxEdge = 2400
): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const { width, height } = fitWithin(bitmap.width, bitmap.height, maxEdge)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Kanvas tidak tersedia')
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error('Gagal memperkecil gambar')),
      type,
      0.92
    )
  })
}
