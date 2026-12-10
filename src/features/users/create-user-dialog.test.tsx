import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { CreateUserDialog } from './create-user-dialog'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
}))

vi.mock('@/lib/api/endpoints', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/endpoints')>()),
  createUser: mocks.create,
}))

vi.mock('sonner', async (importOriginal) => ({
  ...(await importOriginal<typeof import('sonner')>()),
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}))

function renderDialog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <CreateUserDialog open onOpenChange={() => {}} />
    </QueryClientProvider>
  )
}

describe('CreateUserDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('menonaktifkan simpan sampai kata sandi kuat', async () => {
    const screen = await renderDialog()

    await userEvent.fill(screen.getByLabelText(/Nama/), 'Staf Baru')
    await userEvent.fill(screen.getByLabelText(/Email/), 'staf@test.local')
    await userEvent.fill(screen.getByLabelText(/Kata sandi awal/), 'rahasiaku')

    await expect
      .element(screen.getByRole('button', { name: /Simpan/ }))
      .toBeDisabled()

    await userEvent.fill(
      screen.getByLabelText(/Kata sandi awal/),
      'Rahasia123!'
    )

    await expect
      .element(screen.getByRole('button', { name: /Simpan/ }))
      .toBeEnabled()
  })

  it('menampilkan daftar syarat kata sandi', async () => {
    const screen = await renderDialog()

    await expect
      .element(screen.getByText(/Minimal 8 karakter/))
      .toBeInTheDocument()
    await expect.element(screen.getByText(/Huruf besar/)).toBeInTheDocument()
  })
})
