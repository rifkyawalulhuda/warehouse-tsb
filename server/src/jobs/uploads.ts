import { readdir, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { getSettings } from '../lib/settings'
import { prisma } from '../lib/prisma'
import {
  uploadedFileName,
  uploadsDir,
} from '../modules/settings/uploads'

/**
 * Unggahan yang tidak pernah tersimpan tetap tinggal di disk: Admin memilih
 * gambar, melihat pratinjau, lalu menutup dialog tanpa menekan Simpan. Berkas
 * lama yang diganti lewat penyimpanan sudah dihapus saat itu juga; job ini
 * hanya menyapu sisanya.
 *
 * Tenggang 24 jam memberi ruang untuk unggahan yang masih di tengah formulir:
 * berkas baru belum dirujuk siapa pun sampai pengaturan disimpan.
 */
const ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000

/**
 * Menghapus berkas di folder unggahan yang tidak dirujuk database dan sudah
 * melewati tenggang.
 *
 * Folder yang sama menyimpan lima jenis berkas: gambar panel halaman masuk,
 * logo aplikasi, denah gudang, foto profil pengguna, dan gambar langkah
 * panduan. Dua yang pertama hidup di baris pengaturan, denah di
 * `warehouses.map_image_url`, foto profil di `users.avatar_url`, dan gambar
 * panduan di `info_steps.image_url`. Daftar rujukan harus memuat kelimanya:
 * berkas yang lupa didaftarkan akan dianggap yatim dan dihapus, sementara
 * URL-nya tetap disajikan ke tiket supir, peta langsung, sidebar pemiliknya,
 * dan panduan di Beranda customer.
 */
export async function pruneOrphanUploads(now: Date = new Date()): Promise<string[]> {
  const [settings, maps, avatars, steps] = await Promise.all([
    getSettings(),
    prisma.warehouse.findMany({
      where: { mapImageUrl: { not: null } },
      select: { mapImageUrl: true },
    }),
    prisma.user.findMany({
      where: { avatarUrl: { not: null } },
      select: { avatarUrl: true },
    }),
    prisma.infoStep.findMany({
      where: { imageUrl: { not: null } },
      select: { imageUrl: true },
    }),
  ])

  const referenced = new Set(
    [
      uploadedFileName(settings.loginCoverUrl),
      uploadedFileName(settings.appLogoUrl),
      ...maps.map((warehouse) => uploadedFileName(warehouse.mapImageUrl)),
      ...avatars.map((user) => uploadedFileName(user.avatarUrl)),
      ...steps.map((step) => uploadedFileName(step.imageUrl)),
    ].filter((name): name is string => name !== null)
  )

  let entries
  try {
    entries = await readdir(uploadsDir(), { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }

  const cutoff = now.getTime() - ORPHAN_GRACE_MS
  const removed: string[] = []

  for (const entry of entries) {
    if (!entry.isFile()) continue
    if (referenced.has(entry.name)) continue

    const path = join(uploadsDir(), entry.name)
    const info = await stat(path)
    if (info.mtimeMs > cutoff) continue

    await unlink(path)
    removed.push(entry.name)
  }

  return removed
}

const INTERVAL_MS = 24 * 60 * 60 * 1000

export function startUploadPruneJob(): NodeJS.Timeout {
  const run = async () => {
    try {
      const removed = await pruneOrphanUploads()
      if (removed.length > 0) {
        // eslint-disable-next-line no-console
        console.log(`[job] ${removed.length} berkas unggahan yatim dihapus`)
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('[job] pembersihan berkas unggahan gagal', error)
    }
  }

  void run()
  const timer = setInterval(run, INTERVAL_MS)
  timer.unref()
  return timer
}
