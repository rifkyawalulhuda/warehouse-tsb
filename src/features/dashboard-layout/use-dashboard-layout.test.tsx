import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { useDashboardLayout } from './use-dashboard-layout'
import type { DashboardCardMeta } from './model'

const fetchDashboardLayouts = vi.fn()
const saveDashboardLayout = vi.fn()

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>()
  return {
    ...actual,
    fetchDashboardLayouts: () => fetchDashboardLayouts(),
    saveDashboardLayout: (...args: unknown[]) => saveDashboardLayout(...args),
  }
})

const CARDS: DashboardCardMeta[] = [
  { key: 'info', labelKey: 'dashboardLayout.card.info' },
  { key: 'onsite', labelKey: 'dashboardLayout.card.onsite' },
  { key: 'metrics', labelKey: 'dashboardLayout.card.metrics' },
]

function Harness() {
  const layout = useDashboardLayout('CUSTOMER_HOME', CARDS)
  return (
    <div>
      <p data-testid='visible'>{layout.visible.map((card) => card.key).join(',')}</p>
      <p data-testid='ordered'>{layout.ordered.map((card) => card.key).join(',')}</p>
      <p data-testid='saving'>{String(layout.isSaving)}</p>
      <button onClick={() => layout.move('info', 1)}>move</button>
      <button onClick={() => layout.toggle('onsite')}>toggle</button>
      <button onClick={() => layout.reset()}>reset</button>
    </div>
  )
}

async function renderHarness() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <Harness />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  fetchDashboardLayouts.mockReset()
  saveDashboardLayout.mockReset()
  fetchDashboardLayouts.mockResolvedValue([])
  saveDashboardLayout.mockResolvedValue({
    surface: 'CUSTOMER_HOME',
    cardOrder: CARDS.map((card) => card.key),
    hidden: [],
    updatedAt: new Date().toISOString(),
  })
})

describe('useDashboardLayout', () => {
  it('memakai susunan bawaan saat belum ada simpanan', async () => {
    const screen = await renderHarness()
    await expect.element(screen.getByTestId('ordered')).toHaveTextContent('info,onsite,metrics')
    await expect.element(screen.getByTestId('visible')).toHaveTextContent('info,onsite,metrics')
  })

  it('mengikuti susunan tersimpan dan menyembunyikan yang dimatikan', async () => {
    fetchDashboardLayouts.mockResolvedValue([
      {
        surface: 'CUSTOMER_HOME',
        cardOrder: ['metrics', 'info', 'onsite'],
        hidden: ['info'],
        updatedAt: new Date().toISOString(),
      },
    ])
    const screen = await renderHarness()
    await expect.element(screen.getByTestId('ordered')).toHaveTextContent('metrics,info,onsite')
    await expect.element(screen.getByTestId('visible')).toHaveTextContent('metrics,onsite')
  })

  it('mengubah layar seketika lalu mengirim ke server', async () => {
    const screen = await renderHarness()
    await screen.getByRole('button', { name: 'move' }).click()
    await expect.element(screen.getByTestId('ordered')).toHaveTextContent('onsite,info,metrics')
    expect(saveDashboardLayout).toHaveBeenCalledWith('CUSTOMER_HOME', {
      cardOrder: ['onsite', 'info', 'metrics'],
      hidden: [],
    })
  })

  it('mengembalikan susunan bila simpan gagal', async () => {
    saveDashboardLayout.mockRejectedValue(new Error('offline'))
    const screen = await renderHarness()
    await screen.getByRole('button', { name: 'move' }).click()
    await expect.element(screen.getByTestId('ordered')).toHaveTextContent('info,onsite,metrics')
  })

  it('menyembunyikan dan menampilkan lagi', async () => {
    const screen = await renderHarness()
    await screen.getByRole('button', { name: 'toggle' }).click()
    await expect.element(screen.getByTestId('visible')).toHaveTextContent('info,metrics')
    await expect.element(screen.getByTestId('ordered')).toHaveTextContent('info,onsite,metrics')
  })

  it('mengembalikan ke susunan awal', async () => {
    fetchDashboardLayouts.mockResolvedValue([
      {
        surface: 'CUSTOMER_HOME',
        cardOrder: ['metrics', 'onsite', 'info'],
        hidden: ['onsite'],
        updatedAt: new Date().toISOString(),
      },
    ])
    const screen = await renderHarness()
    await expect.element(screen.getByTestId('ordered')).toHaveTextContent('metrics,onsite,info')
    await userEvent.click(screen.getByRole('button', { name: 'reset' }))
    await expect.element(screen.getByTestId('ordered')).toHaveTextContent('info,onsite,metrics')
    await expect.element(screen.getByTestId('visible')).toHaveTextContent('info,onsite,metrics')
  })
})
