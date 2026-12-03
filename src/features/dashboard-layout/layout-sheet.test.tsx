import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { LayoutSheet } from './components/layout-sheet'
import type { DashboardCardMeta } from './model'

const CARDS: DashboardCardMeta[] = [
  { key: 'info', labelKey: 'dashboardLayout.card.info' },
  { key: 'onsite', labelKey: 'dashboardLayout.card.onsite' },
  { key: 'metrics', labelKey: 'dashboardLayout.card.metrics' },
]

async function renderSheet(props: Partial<React.ComponentProps<typeof LayoutSheet>> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const onMove = vi.fn()
  const onToggle = vi.fn()
  const onReset = vi.fn()

  const screen = await render(
    <QueryClientProvider client={queryClient}>
      <LayoutSheet
        open
        onOpenChange={() => {}}
        ordered={CARDS}
        hidden={[]}
        isSaving={false}
        onMove={onMove}
        onToggle={onToggle}
        onReset={onReset}
        {...props}
      />
    </QueryClientProvider>,
    { wrapper: ({ children }: { children: ReactNode }) => <>{children}</> }
  )

  return { screen, onMove, onToggle, onReset }
}

beforeEach(() => {
  document.body.innerHTML = ''
})

describe('LayoutSheet', () => {
  it('menampilkan semua kartu dengan nama yang bisa dibaca', async () => {
    const { screen } = await renderSheet()
    await expect.element(screen.getByText('Papan Informasi')).toBeVisible()
    await expect.element(screen.getByText('Truk Anda di gudang')).toBeVisible()
    await expect.element(screen.getByText('Ringkasan 30 hari')).toBeVisible()
  })

  it('mematikan panah naik di kartu pertama dan panah turun di kartu terakhir', async () => {
    const { screen } = await renderSheet()
    await expect
      .element(screen.getByRole('button', { name: 'Naikkan Papan Informasi' }))
      .toBeDisabled()
    await expect
      .element(screen.getByRole('button', { name: 'Turunkan Ringkasan 30 hari' }))
      .toBeDisabled()
  })

  it('mengirim pergeseran dengan arah yang benar', async () => {
    const { screen, onMove } = await renderSheet()
    await userEvent.click(screen.getByRole('button', { name: 'Turunkan Papan Informasi' }))
    expect(onMove).toHaveBeenCalledWith('info', 1)

    await userEvent.click(screen.getByRole('button', { name: 'Naikkan Truk Anda di gudang' }))
    expect(onMove).toHaveBeenCalledWith('onsite', -1)
  })

  it('sakelar menampilkan dan menyembunyikan kartu', async () => {
    const { screen, onToggle } = await renderSheet({ hidden: ['onsite'] })
    await expect.element(screen.getByText('Disembunyikan')).toBeVisible()
    await userEvent.click(
      screen.getByRole('switch', { name: 'Tampilkan Truk Anda di gudang' })
    )
    expect(onToggle).toHaveBeenCalledWith('onsite')

    await userEvent.click(
      screen.getByRole('switch', { name: 'Sembunyikan Papan Informasi' })
    )
    expect(onToggle).toHaveBeenCalledWith('info')
  })

  it('mengembalikan ke susunan awal', async () => {
    const { screen, onReset } = await renderSheet()
    await userEvent.click(screen.getByRole('button', { name: 'Kembalikan ke susunan awal' }))
    expect(onReset).toHaveBeenCalled()
  })

  it('menampilkan catatan khusus dashboard bila diberikan', async () => {
    const { screen } = await renderSheet({
      note: 'Pita tindakan dan jadwal berikutnya selalu di atas.',
    })
    await expect
      .element(screen.getByText('Pita tindakan dan jadwal berikutnya selalu di atas.'))
      .toBeVisible()
  })
})
