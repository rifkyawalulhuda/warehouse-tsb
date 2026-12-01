import { describe, expect, it } from 'vitest'
import { queryKeysForEvent } from './realtime-keys'

/**
 * Peta mana yang harus disegarkan untuk setiap peristiwa realtime.
 *
 * Ini pernah salah: `useRealtimeSync` hanya menyegarkan `bookings`, `ops`, dan
 * `approvals`, sementara kunci query denah adalah `map`. Akibatnya "denah
 * hidup" tidak pernah hidup — peta hanya berubah saat halaman dimuat ulang
 * atau gudang diganti, dan tidak ada galat yang memberi tahu.
 */
function has(keys: readonly (readonly string[])[], wanted: string): boolean {
  return keys.some((key) => key[0] === wanted)
}

describe('kunci query per peristiwa realtime', () => {
  it('menyegarkan denah saat booking berubah', () => {
    expect(has(queryKeysForEvent('booking.updated'), 'map')).toBe(true)
  })

  it('menyegarkan denah saat dock berubah', () => {
    expect(has(queryKeysForEvent('dock.updated'), 'map')).toBe(true)
  })

  it('menyegarkan denah setelah sambung ulang', () => {
    // Peristiwa yang terjadi saat koneksi putus tidak pernah diterima; satu-
    // satunya kesempatan menutup selisih itu adalah saat sambung kembali.
    expect(has(queryKeysForEvent('connect'), 'map')).toBe(true)
  })

  it('TIDAK menyegarkan denah untuk ping antrean', () => {
    // `queue.updated` dikirim tanpa isi ke SEMUA socket terautentikasi, jadi
    // menyegarkan denah di sini berarti setiap booking di gudang mana pun
    // memicu satu permintaan denah di setiap tab customer yang terbuka.
    // Perubahan milik customer sendiri sudah datang lewat `booking.updated`.
    expect(has(queryKeysForEvent('queue.updated'), 'map')).toBe(false)
  })

  it('tetap menyegarkan jadwal dan operasional untuk perubahan booking', () => {
    const keys = queryKeysForEvent('booking.updated')
    expect(has(keys, 'bookings')).toBe(true)
    expect(has(keys, 'ops')).toBe(true)
    expect(has(keys, 'approvals')).toBe(true)
  })

  it('menyegarkan master saat dock berubah', () => {
    // Status dock juga tampil di Master Data → Dock.
    expect(has(queryKeysForEvent('dock.updated'), 'master')).toBe(true)
  })
})
