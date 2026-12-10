import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { PasswordRequirements } from './password-requirements'

describe('PasswordRequirements', () => {
  it('menampilkan lima syarat tanpa galat saat kata sandi kuat', async () => {
    const { getByRole, getByText } = await render(
      <PasswordRequirements value='Rahasia123!' />
    )

    await expect.element(getByText('Minimal 8 karakter')).toBeInTheDocument()
    await expect.element(getByText('Huruf kecil')).toBeInTheDocument()
    await expect.element(getByText('Huruf besar')).toBeInTheDocument()
    await expect.element(getByText('Angka')).toBeInTheDocument()
    await expect.element(getByText('Simbol')).toBeInTheDocument()
    await expect.element(getByRole('alert')).not.toBeInTheDocument()
  })

  it('menampilkan peringatan saat kata sandi melebihi 72 byte', async () => {
    const { getByRole } = await render(
      <PasswordRequirements value={`${'A'.repeat(69)}a1!?`} />
    )

    await expect
      .element(getByRole('alert'))
      .toHaveTextContent('Maksimal 72 byte')
  })
})
