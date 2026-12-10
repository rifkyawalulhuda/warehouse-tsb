import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { ForgotPassword } from '.'

const mocks = vi.hoisted(() => ({ reset: vi.fn() }))

vi.mock('@/lib/api/endpoints', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/endpoints')>()),
  requestPasswordReset: mocks.reset,
}))

// Tata letak halaman memuat branding (butuh QueryClient); tes ini hanya
// menguji isi formulir, jadi bingkainya dibuat passthrough.
vi.mock('@/features/auth/auth-layout', () => ({
  AuthLayout: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}))

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}))

describe('ForgotPassword', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengirim permintaan hanya untuk email yang valid', async () => {
    const screen = await render(<ForgotPassword />)
    const submit = screen.getByRole('button', { name: /Kirim tautan/ })

    await userEvent.fill(screen.getByLabelText(/^Email$/i), 'bukan-email')
    await expect.element(submit).toBeDisabled()

    await userEvent.fill(screen.getByLabelText(/^Email$/i), 'budi@test.local')
    await expect.element(submit).toBeEnabled()
  })

  it('menampilkan kalimat generik setelah terkirim', async () => {
    mocks.reset.mockResolvedValue({ ok: true })
    const screen = await render(<ForgotPassword />)

    await userEvent.fill(screen.getByLabelText(/^Email$/i), 'budi@test.local')
    await userEvent.click(screen.getByRole('button', { name: /Kirim tautan/ }))

    await expect
      .element(screen.getByText(/Jika email itu terdaftar/))
      .toBeInTheDocument()
    expect(mocks.reset).toHaveBeenCalledWith('budi@test.local')
  })

  it('tidak pernah membocorkan email tidak terdaftar', async () => {
    // Server tetap menjawab sukses untuk email yang tidak ada; halaman tidak
    // boleh punya jalur yang menampilkan hasil berbeda.
    mocks.reset.mockResolvedValue({ ok: true })
    const screen = await render(<ForgotPassword />)

    await userEvent.fill(
      screen.getByLabelText(/^Email$/i),
      'tidak-ada@test.local'
    )
    await userEvent.click(screen.getByRole('button', { name: /Kirim tautan/ }))

    await expect
      .element(screen.getByText(/Jika email itu terdaftar/))
      .toBeInTheDocument()
  })

  it('menampilkan galat jaringan di dalam form', async () => {
    mocks.reset.mockRejectedValue(
      Object.assign(new Error('Network Error'), {
        isAxiosError: true,
        response: undefined,
      })
    )
    const screen = await render(<ForgotPassword />)

    await userEvent.fill(screen.getByLabelText(/^Email$/i), 'budi@test.local')
    await userEvent.click(screen.getByRole('button', { name: /Kirim tautan/ }))

    await expect.element(screen.getByRole('alert')).toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: /Kirim tautan/ }))
      .toBeEnabled()
  })
})
