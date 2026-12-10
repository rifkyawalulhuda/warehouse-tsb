import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import type { CustomerAccount } from '@/lib/api/types'
import { CustomerAccountsPanel } from './customer-accounts'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  resend: vi.fn(),
  reset: vi.fn(),
  update: vi.fn(),
  toastSuccess: vi.fn(),
  toastWarning: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/lib/api/endpoints', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/endpoints')>()),
  createCustomerAccount: mocks.create,
  resendCustomerInvitation: mocks.resend,
  sendCustomerPasswordReset: mocks.reset,
  updateCustomerAccount: mocks.update,
}))

vi.mock('sonner', async (importOriginal) => ({
  ...(await importOriginal<typeof import('sonner')>()),
  toast: {
    success: mocks.toastSuccess,
    warning: mocks.toastWarning,
    error: mocks.toastError,
  },
}))

function renderPanel(accounts: CustomerAccount[], onChanged = () => {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <CustomerAccountsPanel
        customerId='c1'
        accounts={accounts}
        onChanged={onChanged}
      />
    </QueryClientProvider>
  )
}

function account(overrides: Partial<CustomerAccount> = {}): CustomerAccount {
  return {
    id: 'u1',
    name: 'Budi',
    email: 'budi@test.local',
    phone: null,
    isActive: true,
    canApproveBooking: false,
    createdAt: new Date().toISOString(),
    hasPassword: false,
    ...overrides,
  }
}

describe('CustomerAccountsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('menampilkan status menunggu aktivasi dan tidak punya kolom kata sandi', async () => {
    const screen = await renderPanel([account()])

    await expect
      .element(screen.getByText('Menunggu aktivasi'))
      .toBeInTheDocument()
    expect(screen.container.querySelector('input[type="password"]')).toBeNull()
  })

  it('membedakan akun aktif, nonaktif, dan belum aktivasi', async () => {
    const screen = await renderPanel([
      account({ id: 'a', name: 'Sari', hasPassword: true }),
      account({
        id: 'b',
        name: 'Dewi',
        hasPassword: true,
        isActive: false,
      }),
      account({ id: 'c', name: 'Baru', hasPassword: false }),
    ])

    await vi.waitFor(() => {
      const badges = Array.from(
        screen.container.querySelectorAll('[data-slot="badge"]')
      ).map((node) => node.textContent)
      expect(badges).toEqual(['Aktif', 'Nonaktif', 'Menunggu aktivasi'])
    })
  })

  it('mengirim undangan dengan Nama, Email, dan No. HP', async () => {
    mocks.create.mockResolvedValue({
      ...account({ id: 'u2', email: 'staf@test.local' }),
      invitationSent: true,
    })
    const onChanged = vi.fn()
    const screen = await renderPanel([], onChanged)

    await userEvent.fill(screen.getByLabelText(/Nama staf/), 'Staf Baru')
    await userEvent.fill(screen.getByLabelText(/^Email$/), 'staf@test.local')
    await userEvent.fill(screen.getByLabelText(/^No\. HP$/), '0812345678')
    await userEvent.click(screen.getByRole('button', { name: /Kirim undangan/ }))

    await vi.waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create).toHaveBeenCalledWith('c1', {
      name: 'Staf Baru',
      email: 'staf@test.local',
      phone: '0812345678',
    })
    await vi.waitFor(() =>
      expect(mocks.toastSuccess).toHaveBeenCalledWith(
        'Undangan dikirim ke staf@test.local'
      )
    )
    expect(onChanged).toHaveBeenCalled()
  })

  it('memperingatkan saat email undangan gagal', async () => {
    mocks.create.mockResolvedValue({
      ...account({ id: 'u2', email: 'staf@test.local' }),
      invitationSent: false,
    })
    const screen = await renderPanel([])

    await userEvent.fill(screen.getByLabelText(/Nama staf/), 'Staf Baru')
    await userEvent.fill(screen.getByLabelText(/^Email$/), 'staf@test.local')
    await userEvent.click(screen.getByRole('button', { name: /Kirim undangan/ }))

    await vi.waitFor(() => expect(mocks.toastWarning).toHaveBeenCalled())
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
  })

  it('menawarkan kirim ulang untuk akun yang belum punya kata sandi', async () => {
    mocks.resend.mockResolvedValue({ ok: true })
    const screen = await renderPanel([account({ hasPassword: false })])

    await userEvent.click(
      screen.getByRole('button', { name: /Kirim ulang undangan/ })
    )

    await vi.waitFor(() => expect(mocks.resend).toHaveBeenCalledWith('c1', 'u1'))
  })

  it('menawarkan tautan reset untuk akun yang sudah aktif', async () => {
    mocks.reset.mockResolvedValue({ ok: true })
    const screen = await renderPanel([account({ hasPassword: true })])

    await userEvent.click(
      screen.getByRole('button', { name: /Kirim tautan reset/ })
    )

    await vi.waitFor(() => expect(mocks.reset).toHaveBeenCalledWith('c1', 'u1'))
  })

  it('menyembunyikan tombol kirim untuk akun nonaktif', async () => {
    const screen = await renderPanel([
      account({ hasPassword: true, isActive: false }),
    ])

    await expect.element(screen.getByText('Nonaktif')).toBeInTheDocument()
    expect(screen.container.textContent?.includes('Kirim tautan reset')).toBe(
      false
    )
    expect(
      screen.container.textContent?.includes('Kirim ulang undangan')
    ).toBe(false)
  })

  it('memakai toast cooldown saat server menolak karena baru saja dikirim', async () => {
    mocks.reset.mockRejectedValue(
      Object.assign(new Error('Request failed with status code 429'), {
        isAxiosError: true,
        response: {
          status: 429,
          data: {
            error: { code: 'INVITE_COOLDOWN', message: 'Tunggu sebentar' },
          },
        },
      })
    )
    const screen = await renderPanel([account({ hasPassword: true })])

    await userEvent.click(
      screen.getByRole('button', { name: /Kirim tautan reset/ })
    )

    await vi.waitFor(() =>
      expect(mocks.toastWarning).toHaveBeenCalledWith(
        'Tunggu sebentar sebelum mengirim lagi.'
      )
    )
    expect(mocks.toastError).not.toHaveBeenCalled()
  })
})
