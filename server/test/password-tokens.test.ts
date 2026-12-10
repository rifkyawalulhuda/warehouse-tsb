import { beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma'
import { passwordHash, resetDatabase, seedBase } from './helpers'
import {
  INVITE_TTL_MS,
  RESET_TTL_MS,
  consumePasswordToken,
  createPasswordToken,
  findPasswordToken,
  prunePasswordTokens,
  revokePasswordTokens,
} from '../src/lib/password-tokens'

describe('token kata sandi', () => {
  let userId: string

  beforeEach(async () => {
    await resetDatabase(prisma)
    const seed = await seedBase(prisma)
    userId = seed.customer.id
  })

  it('menyimpan hash, bukan token mentah', async () => {
    const { token } = await createPasswordToken(userId, 'INVITE')
    const row = await prisma.passwordToken.findFirstOrThrow({
      where: { userId },
    })
    expect(row.tokenHash).not.toBe(token)
    expect(await findPasswordToken(token)).not.toBeNull()
  })

  it('hanya bisa dipakai sekali', async () => {
    const { token } = await createPasswordToken(userId, 'RESET')
    expect(
      await consumePasswordToken(token, await passwordHash())
    ).not.toBeNull()
    expect(await consumePasswordToken(token, await passwordHash())).toBeNull()
  })

  it('menolak token kedaluwarsa', async () => {
    const { token } = await createPasswordToken(userId, 'RESET')
    await prisma.passwordToken.updateMany({
      where: { userId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    expect(await findPasswordToken(token)).toBeNull()
  })

  it('menolak token milik akun nonaktif', async () => {
    const { token } = await createPasswordToken(userId, 'INVITE')
    await prisma.user.update({
      where: { id: userId },
      data: { isActive: false },
    })
    expect(await findPasswordToken(token)).toBeNull()
  })

  it('token baru tidak otomatis menghapus token lama', async () => {
    const first = await createPasswordToken(userId, 'INVITE')
    await createPasswordToken(userId, 'INVITE')
    expect(await findPasswordToken(first.token)).not.toBeNull()
  })

  it('memakai satu token menghapus token lain milik akun', async () => {
    const first = await createPasswordToken(userId, 'RESET')
    await createPasswordToken(userId, 'RESET')

    expect(
      await consumePasswordToken(first.token, await passwordHash())
    ).toMatchObject({ userId, purpose: 'RESET' })
    expect(
      await prisma.passwordToken.count({ where: { userId, usedAt: null } })
    ).toBe(0)
  })

  it('revoke menghapus semua token belum terpakai', async () => {
    await createPasswordToken(userId, 'INVITE')
    await revokePasswordTokens(userId)
    expect(await prisma.passwordToken.count({ where: { userId } })).toBe(0)
  })

  it('membersihkan token kedaluwarsa', async () => {
    await createPasswordToken(userId, 'INVITE')
    await prisma.passwordToken.updateMany({
      where: { userId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    expect(await prunePasswordTokens()).toBe(1)
  })

  it('undangan berlaku 7 hari', async () => {
    const { expiresAt } = await createPasswordToken(userId, 'INVITE')
    expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(
      INVITE_TTL_MS - 5000
    )
  })

  it('reset berlaku 1 jam', async () => {
    const { expiresAt } = await createPasswordToken(userId, 'RESET')
    expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(
      RESET_TTL_MS - 5000
    )
    expect(expiresAt.getTime() - Date.now()).toBeLessThan(RESET_TTL_MS + 5000)
  })
})
