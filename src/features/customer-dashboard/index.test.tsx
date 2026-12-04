import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { fetchDashboardLayouts, fetchInfoBoard, fetchMyBookings, fetchMySummary } from '@/lib/api/endpoints'
import type { Booking, CustomerSummaryResponse } from '@/lib/api/types'
import { CustomerDashboardPage } from './index'

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>()
  return {
    ...actual,
    fetchMySummary: vi.fn(),
    fetchMyBookings: vi.fn(),
    fetchInfoBoard: vi.fn(),
    fetchDashboardLayouts: vi.fn().mockResolvedValue([]),
  }
})

vi.mock('@tanstack/react-router', () => ({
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

const summaryMock = vi.mocked(fetchMySummary)
const bookingsMock = vi.mocked(fetchMyBookings)

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString()
}

function makeBooking(
  partial: Partial<Booking> & Pick<Booking, 'bookingCode'>
): Booking {
  const start = hoursFromNow(3)
  return {
    id: partial.bookingCode,
    qrToken: `token-${partial.bookingCode}`,
    activityType: 'UNLOADING',
    bookingDate: start.slice(0, 10),
    startTime: start,
    endTime: hoursFromNow(4),
    referenceDocNo: 'DO-1',
    licensePlate: 'B 1234 XYZ',
    driverName: 'Budi',
    driverPhone: null,
    status: 'BOOKED_READY',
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
    customer: { id: 'c1', name: 'PT Alpha Logistik', code: 'CUST-001' },
    createdBy: { id: 'u1', name: 'Sari' },
    truckType: {
      id: 1,
      truckName: 'CDD Long',
      durationMinutes: 60,
      blocksRequired: 2,
    },
    assignedDock: null,
    timeLog: null,
    ...partial,
  }
}

function makeSummary(
  overrides: Partial<CustomerSummaryResponse> = {}
): CustomerSummaryResponse {
  return {
    customer: { code: 'CUST-001', name: 'PT Alpha Logistik' },
    range: { from: '2026-11-01', to: '2026-11-30' },
    trend: {
      from: '2026-11-17',
      to: '2026-11-30',
      series: [],
    },
    kpi: {
      totalBookings: 12,
      completed: 9,
      cancelled: 1,
      noShow: 1,
      expiredPending: 0,
      onTimeRate: 83,
      averageWaitingMinutes: 14,
      averageProcessingMinutes: 45,
      averageTurnaroundMinutes: 72,
      averageLateMinutes: 4,
      averageSlotUsedPercent: 88,
      overrunCount: 1,
    },
    ...overrides,
  }
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <CustomerDashboardPage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.mocked(fetchDashboardLayouts).mockResolvedValue([])
  summaryMock.mockResolvedValue(makeSummary())
  bookingsMock.mockResolvedValue([])
  vi.mocked(fetchInfoBoard).mockResolvedValue({
    operatingHours: { open: '08:00', close: '17:00' },
    items: [],
  })
})

describe('dashboard customer', () => {
  it('menampilkan booking yang menunggu tindakan customer', async () => {
    bookingsMock.mockResolvedValue([
      makeBooking({
        bookingCode: 'TSB-20261130-001',
        status: 'BOOKED_INCOMPLETE',
      }),
    ])

    const screen = await renderPage()

    await expect.element(screen.getByText('Perlu tindakan Anda')).toBeVisible()
    await expect
      .element(screen.getByText(/Data booking belum lengkap/))
      .toBeVisible()
  })

  it('menyatakan tidak ada tugas saat semua booking beres', async () => {
    bookingsMock.mockResolvedValue([makeBooking({ bookingCode: 'TSB-1' })])

    const screen = await renderPage()

    await expect
      .element(screen.getByText(/Tidak ada yang perlu dikerjakan/))
      .toBeVisible()
  })

  it('menampilkan truk yang sedang di gudang beserta tahapnya', async () => {
    bookingsMock.mockResolvedValue([
      makeBooking({
        bookingCode: 'TSB-2',
        status: 'IN_PROGRESS',
        timeLog: {
          gateInAt: hoursFromNow(-1),
          dockAssignedAt: hoursFromNow(-1),
          processStartedAt: hoursFromNow(-1),
          processCompletedAt: null,
          vehicleCompletedAt: null,
          gateOutAt: null,
        },
      }),
    ])

    const screen = await renderPage()

    await expect.element(screen.getByText(/Sedang bongkar muat/)).toBeVisible()
  })

  it('menampilkan booking berikutnya, bukan daftar penuh', async () => {
    bookingsMock.mockResolvedValue([makeBooking({ bookingCode: 'TSB-3' })])

    const screen = await renderPage()

    await expect.element(screen.getByText('TSB-3')).toBeVisible()
  })

  it('mengganti blok booking berikutnya dengan ajakan membuat booking', async () => {
    const screen = await renderPage()

    await expect
      .element(screen.getByText(/Belum ada booking berikutnya/))
      .toBeVisible()
  })

  it('tidak mengulang truk yang sudah di gudang sebagai jadwal berikutnya', async () => {
    // Regresi: `pickNextBooking` memilih booking yang belum berakhir, termasuk
    // yang sedang berjalan. Truk yang sudah masuk lalu muncul dua kali — di
    // kartu "di gudang" dan di kartu jadwal, yang menghitung mundur ke negatif.
    bookingsMock.mockResolvedValue([
      makeBooking({
        bookingCode: 'TSB-ONSITE',
        status: 'IN_PROGRESS',
        timeLog: {
          gateInAt: hoursFromNow(-1),
          dockAssignedAt: hoursFromNow(-1),
          processStartedAt: hoursFromNow(-0.5),
          processCompletedAt: null,
          vehicleCompletedAt: null,
          gateOutAt: null,
        },
      }),
    ])

    const screen = await renderPage()

    await expect
      .element(screen.getByText(/Sedang bongkar muat/))
      .toBeVisible()
    await expect.element(screen.getByText('TSB-ONSITE')).not.toBeInTheDocument()
  })

  it('menampilkan KPI 30 hari dari server', async () => {
    const screen = await renderPage()

    await expect.element(screen.getByText('Total trip')).toBeVisible()
    await expect.element(screen.getByText('83%')).toBeVisible()
  })

  it('mengganti grafik kosong dengan penjelasan', async () => {
    const screen = await renderPage()

    await expect
      .element(screen.getByText(/Belum ada trip dalam dua minggu terakhir/))
      .toBeVisible()
  })

  it('mengikuti susunan tersimpan dan menyembunyikan kartu yang dimatikan', async () => {
    vi.mocked(fetchDashboardLayouts).mockResolvedValue([
      {
        surface: 'CUSTOMER_HOME',
        cardOrder: ['metrics', 'onsite', 'info', 'trend'],
        hidden: ['info'],
        updatedAt: new Date().toISOString(),
      },
    ])
    const screen = await renderPage()

    await expect.element(screen.getByText('Total trip')).toBeVisible()
    await expect.element(screen.getByText('Papan Informasi')).not.toBeInTheDocument()
  })

  it('menampilkan pemberitahuan saat semua kartu disembunyikan', async () => {
    vi.mocked(fetchDashboardLayouts).mockResolvedValue([
      {
        surface: 'CUSTOMER_HOME',
        cardOrder: ['info', 'onsite', 'metrics', 'trend'],
        hidden: ['info', 'onsite', 'metrics', 'trend'],
        updatedAt: new Date().toISOString(),
      },
    ])
    const screen = await renderPage()

    await expect.element(screen.getByText('Semua kartu disembunyikan')).toBeVisible()
    // Pita tindakan tidak ikut hilang.
    await expect
      .element(screen.getByText(/Tidak ada yang perlu dikerjakan/))
      .toBeVisible()
  })
})
