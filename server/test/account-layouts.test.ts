import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { resetDatabase, seedBase } from './helpers'

const prisma = new PrismaClient()

beforeEach(async () => {
  await resetDatabase(prisma)
  await seedBase(prisma)
})

afterAll(async () => {
  await prisma.$disconnect()
})

describe('skema tata letak dashboard', () => {
  it('menyimpan satu baris per akun per dashboard', async () => {
    const user = await prisma.user.findFirstOrThrow({ where: { role: 'CUSTOMER' } })

    await prisma.userDashboardLayout.create({
      data: {
        userId: user.id,
        surface: 'CUSTOMER_HOME',
        cardOrder: ['info', 'onsite'],
        hidden: ['onsite'],
      },
    })

    await expect(
      prisma.userDashboardLayout.create({
        data: { userId: user.id, surface: 'CUSTOMER_HOME', cardOrder: [], hidden: [] },
      })
    ).rejects.toThrow()

    const row = await prisma.userDashboardLayout.findUniqueOrThrow({
      where: { userId_surface: { userId: user.id, surface: 'CUSTOMER_HOME' } },
    })
    expect(row.cardOrder).toEqual(['info', 'onsite'])
    expect(row.hidden).toEqual(['onsite'])
  })
})
