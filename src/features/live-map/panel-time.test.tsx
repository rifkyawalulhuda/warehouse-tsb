import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import type { OpsMap } from '@/lib/api/types'

/**
 * Panel dock di denah hidup menampilkan jam, bukan stempel waktu mentah.
 *
 * `booking.startTime` dan `endTime` datang dari kolom DateTime Prisma, jadi
 * sampai ke klien sebagai ISO penuh ("2026-11-29T02:00:00.000Z"). Tanpa
 * `formatTime`, panel menampilkan string itu apa adanya — bukan "09:00–10:00".
 * Yang membuat ini mudah lolos: `dockAssignedAt` tepat di baris berikutnya
 * SUDAH diformat, sehingga tampilannya tampak benar sekilas.
 *
 * Gambar denah memakai data URL 1×1 sungguhan supaya `onLoad` benar-benar
 * terpanggil — penanda hanya dirender setelah gambar siap.
 */
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const opsMap: OpsMap = {
  warehouse: { id: 1, name: 'Gudang Utama' },
  mapImageUrl: PIXEL,
  pinScale: 100,
  mapPointsStale: false,
  annotations: [],
  docks: [
    {
      id: 1,
      dockCode: 'A1',
      areaName: 'Area Kiri',
      allowedActivity: 'LOADING',
      x: 0.5,
      y: 0.5,
      state: 'OCCUPIED',
      maintenance: false,
      booking: {
        id: 'bk-1',
        bookingCode: 'TSB-20261129-001',
        licensePlate: 'B 1234 XY',
        driverName: 'Budi',
        driverPhone: '08123456789',
        activityType: 'LOADING',
        status: 'IN_PROGRESS',
        customerName: 'PT Alpha Logistik',
        truckName: 'Fuso',
        // 02:00Z dan 03:00Z = 09:00–10:00 di Asia/Jakarta.
        startTime: '2026-11-29T02:00:00.000Z',
        endTime: '2026-11-29T03:00:00.000Z',
        dockAssignedAt: '2026-11-29T02:05:00.000Z',
        processStartedAt: '2026-11-29T02:10:00.000Z',
      },
    },
  ],
}

vi.mock('@/lib/api/endpoints', () => ({
  fetchWarehouses: () => Promise.resolve([{ id: 1, name: 'Gudang Utama' }]),
  fetchOpsMap: () => Promise.resolve(opsMap),
  startProcess: () => Promise.resolve({}),
  finishProcess: () => Promise.resolve({}),
}))

vi.mock('@/hooks/use-realtime', () => ({
  useRealtimeSync: () => undefined,
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}))

describe('panel dock denah hidup', () => {
  it('menampilkan jadwal sebagai jam, bukan ISO mentah', async () => {
    const { LiveMapPage } = await import('./index')
    const screen = await render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <LiveMapPage />
      </QueryClientProvider>
    )

    await screen.getByRole('button', { name: /A1/ }).click()
    await expect
      .element(screen.getByText('TSB-20261129-001'))
      .toBeInTheDocument()

    const text = document.body.textContent ?? ''
    expect(text).not.toContain('2026-11-29T02:00:00.000Z')
    expect(text).not.toContain('T03:00:00.000Z')
    // Jam ditampilkan dalam zona Jakarta, apa pun zona waktu mesin uji.
    // Pemisahnya titik pada lokal Indonesia dan titik dua pada Inggris.
    const rows = [...document.querySelectorAll('dd')].map(
      (node) => node.textContent ?? ''
    )
    expect(
      rows.some((value) => /^\d{2}[:.]\d{2}–\d{2}[:.]\d{2}$/.test(value))
    ).toBe(true)
  })
})
