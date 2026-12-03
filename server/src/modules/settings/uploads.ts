import { randomBytes } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import express, { Router, type NextFunction, type Request, type Response } from 'express'
import { requireAuth, requireExactRole } from '../../middleware/auth'
import { badRequest } from '../../lib/http-error'
import { env } from '../../config/env'

export const UPLOAD_PATH = '/api/uploads'

/**
 * Gambar halaman masuk disimpan di disk, bukan di database: satu foto 2 MB di
 * kolom teks akan ikut terbaca setiap kali pengaturan dibuka.
 *
 * Ukuran 2 MB dipilih karena halaman masuk hanya menampilkannya di panel
 * kanan berukuran ~500 px — file lebih besar dari itu tidak menambah ketajaman
 * yang terlihat, hanya memperlambat muat pertama tanpa sesi.
 */
const MAX_BYTES = 2 * 1024 * 1024

/**
 * Denah gudang boleh lebih besar: yang diunggah adalah hasil pindai atau foto
 * denah bangunan, bukan panel halaman masuk. Batas 2 MB menolak hampir semua
 * foto ponsel sebelum sempat disimpan, dan denah yang diperkecil sampai muat
 * kehilangan justru label dock yang dibutuhkan.
 *
 * Klien tetap memperkecil gambar sebelum mengirim (lihat `downscaleImage`),
 * jadi 8 MB di sini adalah batas aman untuk berkas yang lolos tanpa dikecilkan,
 * bukan ukuran yang diharapkan tiba setiap kali.
 */
const MAX_MAP_BYTES = 8 * 1024 * 1024

/**
 * Batas parser biner selalu di atas batas berkasnya, supaya berkas yang
 * kebesaran tetap mendapat pesan `UPLOAD_TOO_LARGE` yang jelas, bukan galat
 * parser `entity.too.large` yang membingungkan.
 */
const PARSE_SLACK = 1024 * 1024

/** Tipe yang diterima, beserta ekstensi yang dipakai saat disimpan. */
const SIGNATURES: { mime: string; ext: string; test: (b: Buffer) => boolean }[] = [
  {
    mime: 'image/png',
    ext: 'png',
    test: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    mime: 'image/jpeg',
    ext: 'jpg',
    test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
]

/**
 * Jenis berkas ditentukan dari isi, bukan dari header `Content-Type` yang
 * dikirim peramban: header bisa berbohong, sedangkan tanda tangan biner tidak.
 * Ini mencegah file SVG berisi skrip disamarkan sebagai PNG.
 */
function sniff(buffer: Buffer) {
  return SIGNATURES.find((entry) => entry.test(buffer)) ?? null
}

export function uploadsDir() {
  return env.uploadsDir
}

/**
 * Nama berkas dari URL unggahan kita, atau null bila URL bukan milik kita.
 *
 * Nama dibuat server (`prefix-timestamp-hex.ext`), jadi satu-satunya bentuk
 * yang sah tidak memuat pemisah jalur. Pemeriksaan ini yang mencegah URL
 * seperti `/api/uploads/../../etc/passwd` berubah menjadi penghapusan berkas
 * di luar folder unggahan.
 */
export function uploadedFileName(url: string | null | undefined): string | null {
  if (!url) return null
  const prefix = `${UPLOAD_PATH}/`
  if (!url.startsWith(prefix)) return null

  const name = url.slice(prefix.length)
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) return null
  if (name.includes('..')) return null
  return name
}

/**
 * Menghapus satu berkas unggahan berdasarkan URL-nya.
 *
 * Mengembalikan `false` bila URL bukan milik kita atau berkasnya sudah tidak
 * ada. Galat lain (mis. izin folder) dilempar ke pemanggil: pembersihan yang
 * gagal diam-diam akan menumpuk berkas selamanya.
 */
export async function removeUploadedFile(url: string | null | undefined): Promise<boolean> {
  const name = uploadedFileName(url)
  if (!name) return false

  try {
    await unlink(join(uploadsDir(), name))
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

/**
 * Folder dibuat sekali, bukan diperiksa di setiap unggahan: `existsSync` +
 * `mkdirSync` menahan seluruh event loop hanya untuk memastikan folder yang
 * sama ada. Bila pembuatan gagal, hasilnya dibuang agar percobaan berikutnya
 * mencoba lagi.
 */
let directoryReady: Promise<void> | null = null

function ensureUploadsDir(): Promise<void> {
  directoryReady ??= mkdir(uploadsDir(), { recursive: true }).then(
    () => undefined,
    (error: unknown) => {
      directoryReady = null
      throw error
    }
  )
  return directoryReady
}

export const uploadsRouter = Router()

/**
 * Parser badan biner untuk satu rute unggahan.
 *
 * Dipasang SESUDAH `requireAuth`, bukan di `app.ts` untuk semua permintaan:
 * dengan begitu permintaan tanpa sesi ditolak sebelum 3 MB badan dibaca. Batas
 * parser (3 MB) sengaja di atas `MAX_BYTES` (2 MB) supaya berkas yang kebesaran
 * tetap mendapat pesan `UPLOAD_TOO_LARGE` yang jelas, bukan galat parser.
 */
const rawImage = express.raw({ type: () => true, limit: '3mb' })

/**
 * Parser yang sama untuk denah, dengan batas lebih longgar. Dipisah karena
 * `limit` terikat pada instance middleware, dan memakai satu parser berbatas
 * 9 MB untuk logo akan membuat logo 5 MB lolos sampai ke pemeriksaan ukuran —
 * boros, meski akhirnya tetap ditolak.
 */
const rawMapImage = express.raw({
  type: () => true,
  limit: `${Math.ceil((MAX_MAP_BYTES + PARSE_SLACK) / (1024 * 1024))}mb`,
})

/**
 * Satu penangan untuk semua unggahan gambar: yang berbeda hanya awalan nama
 * berkas, supaya gambar panel dan logo tidak pernah tertukar di folder disk.
 */
function handleUpload(prefix: string, maxBytes = MAX_BYTES) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body
      if (!Buffer.isBuffer(body) || body.length === 0) {
        throw badRequest('UPLOAD_EMPTY', 'Berkas gambar kosong.')
      }
      if (body.length > maxBytes) {
        throw badRequest(
          'UPLOAD_TOO_LARGE',
          `Gambar maksimal ${Math.round(maxBytes / (1024 * 1024))} MB.`
        )
      }

      const kind = sniff(body)
      if (!kind) {
        throw badRequest('UPLOAD_TYPE', 'Gambar harus PNG atau JPG.')
      }

      const name = `${prefix}-${Date.now()}-${randomBytes(4).toString('hex')}.${kind.ext}`
      await ensureUploadsDir()
      await writeFile(join(uploadsDir(), name), body)

      res.json({ data: { url: `${UPLOAD_PATH}/${name}` } })
    } catch (error) {
      next(error)
    }
  }
}

/**
 * `PUT /api/uploads/login-cover` dengan badan biner mentah (bukan multipart).
 * Admin mengunggah satu gambar; nama berkas dibuat acak sehingga tidak ada
 * nama dari klien yang pernah menyentuh jalur disk.
 *
 * Rute ini memasang parser binernya sendiri (`rawImage`) sesudah otentikasi,
 * karena berkas gambar bukan JSON dan tidak boleh dibaca sebelum sesi diperiksa.
 */
uploadsRouter.put(
  '/login-cover',
  requireAuth,
  requireExactRole('ADMIN'),
  rawImage,
  handleUpload('login-cover')
)

/**
 * `PUT /api/uploads/logo` — logo aplikasi. Batas 2 MB yang sama dipakai karena
 * yang membatasi bukan ukuran berkas, melainkan waktu muat halaman masuk yang
 * dibuka tanpa sesi di jaringan ponsel.
 */
uploadsRouter.put(
  '/logo',
  requireAuth,
  requireExactRole('ADMIN'),
  rawImage,
  handleUpload('app-logo')
)

/**
 * `PUT /api/uploads/warehouse-map` — denah gudang. Batasnya 8 MB, bukan 2 MB:
 * lihat `MAX_MAP_BYTES`. Klien memperkecil gambar sebelum mengirim, jadi rute
 * ini menerima berkas yang lolos tanpa dikecilkan.
 */
uploadsRouter.put(
  '/warehouse-map',
  requireAuth,
  requireExactRole('ADMIN'),
  rawMapImage,
  handleUpload('warehouse-map', MAX_MAP_BYTES)
)

/**
 * `PUT /api/uploads/avatar` — foto profil.
 *
 * Satu-satunya rute unggahan yang terbuka untuk semua peran yang sudah masuk:
 * foto profil bukan pengaturan gudang, dan setiap orang berhak memasang
 * fotonya sendiri. Klien memperkecil gambar ke 512 px sebelum mengirim, jadi
 * batas 2 MB yang sama dengan logo sudah lebih dari cukup.
 */
uploadsRouter.put('/avatar', requireAuth, rawImage, handleUpload('avatar'))

/**
 * `PUT /api/uploads/info` — gambar langkah panduan di Papan Informasi.
 *
 * Hanya admin, karena panduan ditulis admin. Batas 2 MB yang sama dipakai
 * karena klien memperkecil gambar sebelum mengirim; awalan `info-` pada nama
 * berkas juga yang memisahkannya dari gambar logo dan foto profil di folder
 * yang sama, dan disyaratkan oleh validasi simpan langkah.
 */
uploadsRouter.put(
  '/info',
  requireAuth,
  requireExactRole('ADMIN'),
  rawImage,
  handleUpload('info')
)
