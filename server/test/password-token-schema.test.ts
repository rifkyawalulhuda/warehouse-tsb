import { beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma'
import { resetDatabase, seedBase } from './helpers'

describe('skema token kata sandi', () => {
  beforeEach(async () => {
    await resetDatabase(prisma)
    await seedBase(prisma)
  })

  it('menerima akun tanpa kata sandi dan token ber-hash', async () => {
    const user = await prisma.user.create({
      data: { name: 'Belum Aktif', email: 'belum@test.local', role: 'CUSTOMER', passwordHash: null },
    })
    const token = await prisma.passwordToken.create({
      data: {
        userId: user.id,
        purpose: 'INVITE',
        tokenHash: 'a'.repeat(64),
        expiresAt: new Date(Date.now() + 60_000),
      },
    })

    const stored = await prisma.passwordToken.findUniqueOrThrow({ where: { id: token.id } })
    expect(stored.purpose).toBe('INVITE')
    expect(stored.usedAt).toBeNull()
  })
})
