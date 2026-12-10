import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { SetPassword } from '.'

const mocks = vi.hoisted(() => ({
  check: vi.fn(),
  set: vi.fn(),
  navigate: vi.fn(),
}))

vi.mock('@/lib/api/endpoints', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/endpoints')>()),
  checkPasswordToken: mocks.check,
  setPasswordWithToken: mocks.set,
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
  useNavigate: () => mocks.navigate,
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}))

describe('SetPassword', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('menolak tautan yang tidak berlaku', async () => {
    mocks.check.mockResolvedValue({ valid: false })
    const screen = await render(<SetPassword token='tok' />)

    await expect
      .element(screen.getByText(/Tautan tidak berlaku/))
      .toBeInTheDocument()
    await expect
      .element(screen.getByText(/Minta tautan baru/))
      .toBeInTheDocument()
  })

  it('menampilkan syarat dan menolak kata sandi lemah', async () => {
    mocks.check.mockResolvedValue({
      valid: true,
      name: 'Budi',
      email: 'b***@test.local',
      purpose: 'INVITE',
    })
    const screen = await render(<SetPassword token='tok' />)

    await expect
      .element(screen.getByText(/Minimal 8 karakter/))
      .toBeInTheDocument()

    await userEvent.fill(screen.getByLabelText(/Kata sandi baru/), 'lemah')
    await userEvent.fill(screen.getByLabelText(/Ulangi kata sandi/), 'lemah')

    await expect
      .element(screen.getByRole('button', { name: /Simpan kata sandi/ }))
      .toBeDisabled()
    expect(mocks.set).not.toHaveBeenCalled()
  })

  it('menolak bila kedua isian berbeda', async () => {
    mocks.check.mockResolvedValue({
      valid: true,
      name: 'Budi',
      email: 'budi@test.local',
      purpose: 'RESET',
    })
    const screen = await render(<SetPassword token='tok' />)

    await userEvent.fill(
      screen.getByLabelText(/Kata sandi baru/),
      'Rahasia123!'
    )
    await userEvent.fill(
      screen.getByLabelText(/Ulangi kata sandi/),
      'Rahasia123?'
    )

    await expect.element(screen.getByText(/belum sama/)).toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: /Simpan kata sandi/ }))
      .toBeDisabled()
  })

  it('mengarahkan ke halaman masuk setelah berhasil', async () => {
    mocks.check.mockResolvedValue({
      valid: true,
      name: 'Budi',
      email: 'budi@test.local',
      purpose: 'RESET',
    })
    mocks.set.mockResolvedValue({ email: 'budi@test.local' })
    const screen = await render(<SetPassword token='tok' />)

    await userEvent.fill(
      screen.getByLabelText(/Kata sandi baru/),
      'Rahasia123!'
    )
    await userEvent.fill(
      screen.getByLabelText(/Ulangi kata sandi/),
      'Rahasia123!'
    )
    await userEvent.click(
      screen.getByRole('button', { name: /Simpan kata sandi/ })
    )

    await vi.waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: '/sign-in',
        search: { email: 'budi@test.local', reset: 1 },
        replace: true,
      })
    )
    expect(mocks.set).toHaveBeenCalledWith('tok', 'Rahasia123!')
  })

  it('menampilkan galat server tanpa berpindah halaman', async () => {
    mocks.check.mockResolvedValue({
      valid: true,
      name: 'Budi',
      email: 'budi@test.local',
      purpose: 'INVITE',
    })
    mocks.set.mockRejectedValue(
      Object.assign(new Error('Request failed with status code 400'), {
        isAxiosError: true,
        response: {
          status: 400,
          data: {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Kata sandi belum memenuhi syarat',
            },
          },
        },
      })
    )
    const screen = await render(<SetPassword token='tok' />)

    await userEvent.fill(
      screen.getByLabelText(/Kata sandi baru/),
      'Rahasia123!'
    )
    await userEvent.fill(
      screen.getByLabelText(/Ulangi kata sandi/),
      'Rahasia123!'
    )
    await userEvent.click(
      screen.getByRole('button', { name: /Simpan kata sandi/ })
    )

    await expect.element(screen.getByRole('alert')).toBeInTheDocument()
    expect(mocks.navigate).not.toHaveBeenCalled()
  })
})
