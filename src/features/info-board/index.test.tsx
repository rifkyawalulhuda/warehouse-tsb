import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { fetchInfoItems, fetchWarehouses } from '@/lib/api/endpoints'
import type { InfoItem } from '@/lib/api/types'
import { InfoBoardPage } from './index'
import { infoStatus } from './shared'

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>()
  return {
    ...actual,
    fetchInfoItems: vi.fn(),
    fetchWarehouses: vi.fn(),
    createInfoItem: vi.fn(),
    updateInfoItem: vi.fn(),
    deleteInfoItem: vi.fn(),
    uploadInfoImage: vi.fn(),
  }
})

vi.mock('@/context/page-title-provider', () => ({
  useSetPageTitle: () => undefined,
}))

const itemsMock = vi.mocked(fetchInfoItems)
const warehousesMock = vi.mocked(fetchWarehouses)

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString()
}

function makeItem(partial: Partial<InfoItem> = {}): InfoItem {
  return {
    id: 'info-1',
    kind: 'ANNOUNCEMENT',
    title: 'Dock 3 perbaikan',
    body: 'Dock 3 tidak bisa dipakai.',
    warehouseId: null,
    warehouseName: null,
    sortOrder: 0,
    isPinned: false,
    isActive: true,
    publishedAt: hoursFromNow(-1),
    expiresAt: null,
    createdAt: hoursFromNow(-1),
    updatedAt: hoursFromNow(-1),
    steps: [],
    ...partial,
  }
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <InfoBoardPage />
    </QueryClientProvider>,
    {
      wrapper: ({ children }: { children: ReactNode }) => <>{children}</>,
    }
  )
}

beforeEach(() => {
  itemsMock.mockResolvedValue([])
  warehousesMock.mockResolvedValue([])
})

describe('infoStatus', () => {
  const now = Date.parse('2026-12-03T10:00:00.000Z')

  it('puts isActive first, then publish time, then expiry', () => {
    expect(
      infoStatus(
        {
          isActive: false,
          publishedAt: '2026-12-05T10:00:00.000Z',
          expiresAt: '2026-11-01T10:00:00.000Z',
        },
        now
      )
    ).toBe('inactive')
    expect(
      infoStatus(
        {
          isActive: true,
          publishedAt: '2026-12-05T10:00:00.000Z',
          expiresAt: null,
        },
        now
      )
    ).toBe('scheduled')
    expect(
      infoStatus(
        {
          isActive: true,
          publishedAt: '2026-11-05T10:00:00.000Z',
          expiresAt: '2026-12-03T10:00:00.000Z',
        },
        now
      )
    ).toBe('expired')
    expect(
      infoStatus(
        {
          isActive: true,
          publishedAt: '2026-11-05T10:00:00.000Z',
          expiresAt: '2026-12-03T10:00:01.000Z',
        },
        now
      )
    ).toBe('active')
  })
})

describe('papan informasi admin', () => {
  it('shows a scheduled item as "Terjadwal" and an expired one as "Kedaluwarsa"', async () => {
    itemsMock.mockResolvedValue([
      makeItem({
        id: 'future',
        title: 'Libur perawatan',
        publishedAt: hoursFromNow(24),
      }),
      makeItem({
        id: 'past',
        title: 'Dock 2 tutup',
        publishedAt: hoursFromNow(-48),
        expiresAt: hoursFromNow(-24),
      }),
    ])

    const screen = await renderPage()

    await expect.element(screen.getByText('Terjadwal')).toBeVisible()
    await expect.element(screen.getByText('Kedaluwarsa')).toBeVisible()
    await expect.element(screen.getByText('Aktif')).not.toBeInTheDocument()
  })

  it('marks an inactive item as "Nonaktif" before any date rule', async () => {
    itemsMock.mockResolvedValue([
      makeItem({
        id: 'off',
        title: 'Draf pengumuman',
        isActive: false,
        publishedAt: hoursFromNow(24),
      }),
    ])

    const screen = await renderPage()

    await expect.element(screen.getByText('Nonaktif')).toBeVisible()
    await expect.element(screen.getByText('Terjadwal')).not.toBeInTheDocument()
  })

  it('shows the warehouse name, or "Semua gudang" when global', async () => {
    itemsMock.mockResolvedValue([
      makeItem({
        id: 'now',
        title: 'Info gudang',
        warehouseName: 'Gudang Utama',
      }),
      makeItem({ id: 'all', title: 'Info semua' }),
    ])

    const screen = await renderPage()

    await expect.element(screen.getByText('Aktif').first()).toBeVisible()
    await expect.element(screen.getByText('Gudang Utama')).toBeVisible()
    await expect.element(screen.getByText('Semua gudang')).toBeVisible()
  })

  it('opens the create dialog with the guide step editor', async () => {
    const screen = await renderPage()

    await screen
      .getByRole('button', { name: /Tambah informasi/i })
      .first()
      .click()
    await expect
      .element(screen.getByRole('heading', { name: 'Tambah informasi' }))
      .toBeVisible()

    // Ganti jenis ke Panduan lewat Select shadcn (radix memakai listbox).
    await screen.getByRole('combobox').first().click()
    await userEvent.click(screen.getByRole('option', { name: 'Panduan' }))

    await expect
      .element(screen.getByRole('button', { name: /Tambah langkah/i }))
      .toBeVisible()
  })

  it('asks for confirmation before saving when a guide with steps changes kind', async () => {
    itemsMock.mockResolvedValue([
      makeItem({
        id: 'guide-1',
        kind: 'GUIDE',
        title: 'Cara booking',
        body: '',
        steps: [
          {
            id: 'step-1',
            sortOrder: 0,
            title: 'Buka jadwal',
            body: null,
            imageUrl: null,
            videoUrl: null,
          },
        ],
      }),
    ])

    const screen = await renderPage()

    await screen.getByRole('button', { name: /^Ubah$/ }).click()
    await screen.getByRole('combobox').first().click()
    await userEvent.click(screen.getByRole('option', { name: 'Pengumuman' }))

    await expect.element(screen.getByRole('alertdialog')).toBeVisible()
    await expect
      .element(screen.getByText(/Mengubah jenis dari Panduan/))
      .toBeVisible()
  })

  it('asks for confirmation before deleting an item', async () => {
    itemsMock.mockResolvedValue([makeItem({ id: 'x', title: 'Hapus saya' })])

    const screen = await renderPage()

    await screen.getByRole('button', { name: /Hapus$/ }).click()
    await expect.element(screen.getByRole('alertdialog')).toBeVisible()
    await expect
      .element(screen.getByText(/"Hapus saya" dihapus permanen/))
      .toBeVisible()
  })
})
