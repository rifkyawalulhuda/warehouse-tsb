/**
 * Kunci query yang harus disegarkan untuk setiap peristiwa realtime.
 *
 * Dipisahkan dari hook-nya supaya tabel keputusan ini bisa diuji tanpa
 * memasang socket. Isinya sengaja eksplisit, bukan "segarkan semuanya":
 * satu peristiwa memicu satu permintaan per kunci di SETIAP tab yang terbuka,
 * dan di belakang satu Cloudflare Tunnel itu ongkos yang nyata.
 */
export type RealtimeEventName =
  'booking.updated' | 'dock.updated' | 'queue.updated' | 'connect'

export type QueryKeyRoot = readonly string[]

const BOOKING_KEYS: QueryKeyRoot[] = [['bookings'], ['ops'], ['approvals']]
const DOCK_KEYS: QueryKeyRoot[] = [['ops'], ['master']]

/**
 * Denah ikut disegarkan untuk booking dan dock, tetapi TIDAK untuk ping
 * antrean.
 *
 * `queue.updated` dikirim tanpa isi ke semua socket terautentikasi, termasuk
 * setiap customer di perusahaan mana pun. Menyegarkan denah di sana berarti
 * setiap booking di gudang lain memicu permintaan denah di setiap tab customer
 * yang sedang terbuka. Perubahan milik customer sendiri sudah tiba lewat
 * `booking.updated`, yang juga disiarkan ke room perusahaannya.
 */
export function queryKeysForEvent(
  event: RealtimeEventName
): readonly QueryKeyRoot[] {
  switch (event) {
    case 'booking.updated':
      return [...BOOKING_KEYS, ['map']]
    case 'dock.updated':
      return [...DOCK_KEYS, ['map']]
    case 'connect':
      return [['bookings'], ['ops'], ['map']]
    case 'queue.updated':
      return [['bookings'], ['approvals']]
  }
}
