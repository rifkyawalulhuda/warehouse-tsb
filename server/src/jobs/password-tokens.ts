import { prunePasswordTokens } from '../lib/password-tokens'

const INTERVAL_MS = 6 * 60 * 60 * 1000

/**
 * Token yang sudah kedaluwarsa tidak bisa dipakai lagi, tetapi barisnya tetap
 * tumbuh. Pembersihan berkala menjaga tabel tetap kecil tanpa bergantung pada
 * permintaan pengguna.
 */
export function startPasswordTokenPruneJob(): NodeJS.Timeout {
  const run = async () => {
    try {
      const removed = await prunePasswordTokens()
      if (removed > 0) {
        // eslint-disable-next-line no-console
        console.log(`[job] ${removed} token kata sandi lama dihapus`)
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('[job] pemangkasan token kata sandi gagal', error)
    }
  }

  void run()
  const timer = setInterval(run, INTERVAL_MS)
  timer.unref()
  return timer
}
