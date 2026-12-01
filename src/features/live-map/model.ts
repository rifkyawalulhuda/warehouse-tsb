import type { CustomerMapDock, MapDockState, OpsMapDock } from '@/lib/api/types'
import type { MessageKey } from '@/lib/i18n'

/**
 * Label dan nada untuk satu keadaan dock di peta.
 *
 * Keadaan tidak pernah disampaikan lewat warna saja: setiap penanda membawa
 * bentuk berbeda (ikon) DAN label teks di panel, karena peta sering dilihat di
 * layar gudang yang silaunya tinggi dan sebagian operator buta warna.
 */
export const dockStateLabelKeys: Record<MapDockState, MessageKey> = {
  AVAILABLE: 'map.state.available',
  OCCUPIED: 'map.state.occupied',
  MAINTENANCE: 'map.state.maintenance',
}

export type DockTone = 'available' | 'occupied' | 'maintenance' | 'mine'

export function dockTone(dock: {
  state: MapDockState
  mine?: boolean
}): DockTone {
  if (dock.mine) return 'mine'
  if (dock.state === 'OCCUPIED') return 'occupied'
  if (dock.state === 'MAINTENANCE') return 'maintenance'
  return 'available'
}

/** Dock yang belum punya titik di denah: tidak bisa digambar, tapi tetap ada. */
export function unplacedDocks<T extends { x: number | null; y: number | null }>(
  docks: T[]
): T[] {
  return docks.filter((dock) => dock.x === null || dock.y === null)
}

export function placedDocks<T extends { x: number | null; y: number | null }>(
  docks: T[]
): (T & { x: number; y: number })[] {
  return docks.filter(
    (dock): dock is T & { x: number; y: number } =>
      dock.x !== null && dock.y !== null
  )
}

export function opsMapCounts(docks: OpsMapDock[]) {
  const counts = { available: 0, occupied: 0, maintenance: 0 }
  for (const dock of docks) {
    if (dock.state === 'OCCUPIED') counts.occupied += 1
    else if (dock.maintenance || dock.state === 'MAINTENANCE')
      counts.maintenance += 1
    else counts.available += 1
  }
  return counts
}

export function customerMapCounts(docks: CustomerMapDock[]) {
  const counts = { mine: 0, occupied: 0, available: 0, maintenance: 0 }
  for (const dock of docks) {
    if (dock.mine) counts.mine += 1
    else if (dock.state === 'OCCUPIED') counts.occupied += 1
    else if (dock.maintenance || dock.state === 'MAINTENANCE')
      counts.maintenance += 1
    else counts.available += 1
  }
  return counts
}
