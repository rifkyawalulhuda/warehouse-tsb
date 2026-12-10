import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { uploadsDir, uploadedFileName } from '../modules/settings/uploads'
import type { MailAttachment } from './mailer'

/**
 * Logo disisipkan ke dalam email, bukan ditautkan lewat URL.
 *
 * URL logo dibangun dari `PUBLIC_APP_URL`. Saat nilai itu masih `localhost`
 * (dan pada setiap pemasangan yang alamat publiknya belum diisi), penerima
 * email di komputer lain membuka tautan yang menunjuk ke mesinnya sendiri:
 * gambarnya tampil sebagai ikon rusak. Lampiran `cid:` membuat email membawa
 * gambarnya sendiri, jadi logo tetap tampil tanpa bergantung pada alamat
 * server yang bisa dijangkau penerima.
 */
const CONTENT_ID = 'tsb-logo'

/**
 * Batas 256 KB menjaga ukuran email tetap wajar. Logo yang lebih besar dari
 * ini jarang diperlukan untuk tampilan 40 px; memaksakannya masuk membuat
 * setiap undangan menjadi berat dan lebih mudah ditandai sebagai spam.
 */
const MAX_INLINE_BYTES = 256 * 1024

const MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
}

export type InlineLogo = {
  /** Nilai untuk atribut `src`, mis. `cid:tsb-logo`. */
  cid: string
  attachment: MailAttachment
}

/**
 * Membaca berkas logo dari folder unggahan. Mengembalikan null bila URL bukan
 * milik kita, berkasnya tidak ada, atau ukurannya melebihi batas — pemanggil
 * lalu jatuh ke URL biasa. Galat baca tidak pernah dilempar: logo yang gagal
 * dibaca tidak boleh menggagalkan pengiriman undangan.
 */
export async function readInlineLogo(
  logoUrl: string | null | undefined
): Promise<InlineLogo | null> {
  const name = uploadedFileName(logoUrl)
  if (!name) return null

  const dot = name.lastIndexOf('.')
  const contentType = MIME_BY_EXTENSION[name.slice(dot + 1).toLowerCase()]
  if (dot < 0 || !contentType) return null

  let bytes: Buffer
  try {
    bytes = await readFile(join(uploadsDir(), name))
  } catch {
    return null
  }
  if (bytes.length === 0 || bytes.length > MAX_INLINE_BYTES) return null

  return {
    cid: `cid:${CONTENT_ID}`,
    attachment: {
      filename: name,
      content: bytes.toString('base64'),
      contentType,
      contentId: CONTENT_ID,
    },
  }
}
