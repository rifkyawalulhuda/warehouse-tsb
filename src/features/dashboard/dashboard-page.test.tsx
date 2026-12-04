import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import {
  fetchActivity,
  fetchDashboardLayouts,
  fetchKpi,
  fetchOpsDocks,
  fetchQueue,
  fetchSettings,
} from '@/lib/api/endpoints'
import { DashboardPage } from './dashboard-page'

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>()
  return {
    ...actual,
    fetchQueue: vi.fn(),
    fetchOpsDocks: vi.fn(),
    fetchActivity: vi.fn(),
    fetchKpi: vi.fn(),
    fetchSettings: vi.fn(),
    fetchDashboardLayouts: vi.fn(),
    saveDashboardLayout: vi.fn(),
  }
})

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => () => undefined,
}))

vi.mock('@/hooks/use-realtime', () => ({ useRealtimeSync: () => undefined }))
vi.mock('@/context/page-title-provider', () => ({ useSetPageTitle: () => undefined }))

const kpiReport = {
  range: { from: '2026-12-03', to: '2026-12-03' },
  kpi: {
    totalBookings: 4,
    onTimeRate: 90,
    averageTurnaroundMinutes: 120,
    averageWaitingMinutes: 20,
  },
  byDock: [],
  byDay: [],
  arrivalsByHour: [],
}

beforeEach(() => {
  vi.mocked(fetchQueue).mockResolvedValue({
    date: '2026-12-03',
    atDock: [],
    onTime: [],
    late: [],
    upcoming: [],
    needsAction: [],
  } as never)
  vi.mocked(fetchOpsDocks).mockResolvedValue([])
  vi.mocked(fetchActivity).mockResolvedValue([])
  vi.mocked(fetchKpi).mockResolvedValue(kpiReport as never)
  vi.mocked(fetchSettings).mockResolvedValue({} as never)
  vi.mocked(fetchDashboardLayouts).mockResolvedValue([])
})

async function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <DashboardPage />
    </QueryClientProvider>,
    { wrapper: ({ children }: { children: ReactNode }) => <>{children}</> }
  )
}

describe('DashboardPage tata letak', () => {
  it('merender kartu sesuai susunan tersimpan', async () => {
    vi.mocked(fetchDashboardLayouts).mockResolvedValue([
      {
        surface: 'STAFF_DASHBOARD',
        cardOrder: ['charts', 'activity', 'kpi'],
        hidden: ['charts'],
        updatedAt: new Date().toISOString(),
      },
    ])
    const screen = await renderPage()

    // Kartu pertama yang tampil adalah "Aktivitas terbaru" (charts disembunyikan).
    await expect.element(screen.getByText('Aktivitas Terbaru')).toBeVisible()
    // KPI tetap tampil karena tidak disembunyikan.
    await expect.element(screen.getByText('Truk hari ini')).toBeVisible()
  })

  it('menampilkan pemberitahuan saat semua kartu disembunyikan', async () => {
    vi.mocked(fetchDashboardLayouts).mockResolvedValue([
      {
        surface: 'STAFF_DASHBOARD',
        cardOrder: ['kpi', 'docks', 'late', 'schedule', 'activity', 'charts'],
        hidden: ['kpi', 'docks', 'late', 'schedule', 'activity', 'charts'],
        updatedAt: new Date().toISOString(),
      },
    ])
    const screen = await renderPage()
    await expect.element(screen.getByText('Semua kartu disembunyikan')).toBeVisible()
  })
})
