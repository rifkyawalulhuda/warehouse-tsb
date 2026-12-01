import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import type { WarehouseMap } from '@/lib/api/types'
import { WarehouseMapView } from './warehouse-map'

/**
 * Denah pada tiket.
 *
 * Server sudah menjamin `warehouseMap` hanya ada bila sebuah dock yang punya
 * titik sudah ditugaskan, jadi komponen ini tidak perlu menjaga keadaan
 * setengah jadi. Yang diuji: satu penanda per dock, dan penanda dock yang
 * ditugaskan bisa dibedakan — termasuk saat dua dock kebetulan bertumpuk.
 */
function makeMap(overrides: Partial<WarehouseMap> = {}): WarehouseMap {
  return {
    mapImageUrl: '/api/uploads/x.png',
    pinScale: 100,
    dockMapPoint: { dockCode: 'A1', x: 0.5, y: 0.5 },
    docks: [
      { dockCode: 'A1', x: 0.5, y: 0.5 },
      { dockCode: 'A2', x: 0.2, y: 0.8 },
    ],
    annotations: [],
    ...overrides,
  }
}

describe('WarehouseMapView', () => {
  it('menampilkan gambar denah dan satu penanda per dock', async () => {
    const screen = await render(<WarehouseMapView map={makeMap()} />)

    const image = screen.getByAltText('Denah gudang')
    expect(image.element().getAttribute('src')).toBe('/api/uploads/x.png')
    expect(screen.getByTestId('map-dock').elements().length).toBe(1)
    expect(screen.getByTestId('map-dock-assigned').elements().length).toBe(1)
  })

  it('menyorot dock yang ditugaskan, bukan dock yang bertumpuk dengannya', async () => {
    // Dua dock di titik yang sama persis: membandingkan koordinat akan
    // menyorot keduanya, jadi penanda memakai kode dock.
    const screen = await render(
      <WarehouseMapView
        map={makeMap({
          dockMapPoint: { dockCode: 'A2', x: 0.5, y: 0.5 },
          docks: [
            { dockCode: 'A1', x: 0.5, y: 0.5 },
            { dockCode: 'A2', x: 0.5, y: 0.5 },
          ],
        })}
      />
    )

    expect(screen.getByTestId('map-dock-assigned').element().textContent).toBe(
      'A2'
    )
  })

  it('menjaga penanda di tepi tetap terlihat', async () => {
    const screen = await render(
      <WarehouseMapView
        map={makeMap({
          dockMapPoint: { dockCode: 'A1', x: 0, y: 1 },
          docks: [{ dockCode: 'A1', x: 0, y: 1 }],
        })}
      />
    )

    const marker = screen.getByTestId('map-dock-assigned').element()
    expect(marker.getAttribute('style')).toContain('left: 0%')
    expect(marker.getAttribute('style')).toContain('top: 100%')
  })
})
