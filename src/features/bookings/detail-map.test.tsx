import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import type { Booking, WarehouseMap } from '@/lib/api/types'
import { BookingDetail } from './detail'

/**
 * Denah pada detail booking customer.
 *
 * Customer tidak memindai tiket; ia membuka detail booking. Denah yang sama
 * harus muncul di sini juga, dan hanya setelah dock-nya punya titik — sebelum
 * itu tidak ada pertanyaan "saya ke mana" yang bisa dijawab gambar.
 */
const fetchBooking = vi.fn()
const fetchBookingMap = vi.fn()

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>()
  return {
    ...actual,
    fetchBooking: (...args: unknown[]) => fetchBooking(...args),
    fetchBookingMap: (...args: unknown[]) => fetchBookingMap(...args),
  }
})

vi.mock('@tanstack/react-router', () => ({
  useParams: () => ({ bookingId: 'b1' }),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('@/hooks/use-realtime', () => ({ useRealtimeSync: () => undefined }))
vi.mock('@/context/page-title-provider', () => ({
  useSetPageTitle: () => undefined,
}))
vi.mock('@/hooks/use-can-go-back', () => ({ useCanGoBack: () => false }))

function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'b1',
    bookingCode: 'TSB-20261110-001',
    qrToken: 'token-b1',
    activityType: 'LOADING',
    bookingDate: '2026-11-10',
    startTime: '2026-11-10T02:00:00.000Z',
    endTime: '2026-11-10T03:00:00.000Z',
    referenceDocNo: 'DO-1',
    licensePlate: 'B 1234 XYZ',
    driverName: 'Budi',
    driverPhone: null,
    status: 'CHECKED_IN_ON_TIME',
    lateMinutes: 0,
    blocksLocked: 2,
    processTypeId: null,
    processName: null,
    processExtraMinutes: 0,
    approvalStatus: 'NOT_REQUIRED',
    approvalDeadline: null,
    approvedAt: null,
    rejectionReason: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    customer: { id: 'c1', name: 'PT A', code: 'ACME' },
    createdBy: { id: 'u1', name: 'Sari' },
    truckType: {
      id: 1,
      truckName: 'CDD',
      durationMinutes: 60,
      isActive: true,
    },
    processType: null,
    assignedDock: { id: 7, dockCode: 'A1', areaName: 'Area A' },
    timeLog: null,
    ...overrides,
  } as Booking
}

const map: WarehouseMap = {
  mapImageUrl: `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"></svg>'
  )}`,
  pinScale: 100,
  dockMapPoint: { dockCode: 'A1', x: 0.5, y: 0.5 },
  docks: [
    { dockCode: 'A1', x: 0.5, y: 0.5 },
    { dockCode: 'A2', x: 0.2, y: 0.8 },
  ],
  annotations: [],
}

async function mount(booking: Booking, mapData: WarehouseMap | null) {
  fetchBooking.mockReset()
  fetchBookingMap.mockReset()
  fetchBooking.mockResolvedValue(booking)
  fetchBookingMap.mockResolvedValue(mapData)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <BookingDetail />
    </QueryClientProvider>
  )
}

describe('Denah di detail booking', () => {
  it('menampilkan denah setelah dock ditugaskan dan punya titik', async () => {
    const screen = await mount(makeBooking(), map)
    // Kartunya tertutup secara bawaan; denah baru dimuat setelah dibuka.
    await vi.waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Denah gudang/ }).elements().length
      ).toBe(1)
    )
    expect(screen.getByAltText('Denah gudang').elements().length).toBe(0)

    await userEvent.click(screen.getByRole('button', { name: /Denah gudang/ }))
    await vi.waitFor(() =>
      expect(screen.getByAltText('Denah gudang').elements().length).toBe(1)
    )
  })

  it('tidak meminta denah bila dock belum ditugaskan', async () => {
    // Tanpa dock tidak ada titik untuk disorot; permintaan yang pasti
    // mengembalikan null hanya membebani server.
    const screen = await mount(makeBooking({ assignedDock: null }), null)
    await vi.waitFor(() =>
      expect(screen.getByText('TSB-20261110-001').elements().length).toBe(1)
    )
    expect(fetchBookingMap).not.toHaveBeenCalled()
    expect(
      screen.getByRole('button', { name: /Denah gudang/ }).elements().length
    ).toBe(0)
  })

  it('tidak menampilkan blok kosong bila server mengirim null', async () => {
    // Dock sudah ditugaskan tapi Admin belum menaruh titiknya di denah.
    const screen = await mount(makeBooking(), null)
    await vi.waitFor(() =>
      expect(screen.getByText('TSB-20261110-001').elements().length).toBe(1)
    )
    expect(
      screen.getByRole('button', { name: /Denah gudang/ }).elements().length
    ).toBe(0)
  })
})
