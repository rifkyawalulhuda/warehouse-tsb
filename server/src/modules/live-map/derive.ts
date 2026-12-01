import type { BookingStatus, DockStatus } from '@prisma/client'

/**
 * Status dock di peta dihitung dari booking yang menempatinya.
 *
 * Kolom `docks.current_status` adalah cache yang dipelihara manual di empat
 * tempat (tugaskan, mulai, selesaikan, gate-out). Repo ini sudah pernah
 * digigit bug berbentuk persis ini: `approval_status` yang tidak pernah
 * berubah setelah booking berakhir membuat lima layar berbohong. Peta yang
 * menunjuk dock kosong padahal truknya masih di sana lebih buruk daripada
 * tidak ada peta, jadi tampilan membaca booking, bukan cache.
 *
 * `maintenance` dikembalikan terpisah, bukan sebagai salah satu dari tiga
 * status: operator bisa menandai perawatan pada dock yang truknya masih
 * dilayani, dan memilih salah satu akan menyembunyikan fakta yang lain.
 */
export type DockLiveState = 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE'

/** Booking yang dianggap sedang menempati dock. Sama dengan `/ops/docks`. */
export const OCCUPYING_STATUSES: BookingStatus[] = ['DOCK_ASSIGNED', 'IN_PROGRESS']

export function deriveDockState(
  dockStatus: DockStatus,
  occupyingBookingId: string | null
): DockLiveState {
  if (occupyingBookingId) return 'OCCUPIED'
  if (dockStatus === 'MAINTENANCE') return 'MAINTENANCE'
  return 'AVAILABLE'
}
