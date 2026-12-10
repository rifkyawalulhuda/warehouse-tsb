import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { prisma } from '../src/lib/prisma'
import { loginCookie, resetDatabase, seedBase } from './helpers'

vi.mock('../src/lib/password-email', () => ({
  issuePasswordEmail: vi.fn(async () => ({ sent: false, expiresAt: new Date() })),
}))

const { createApp } = await import('../src/app')
const app = createApp()

describe('undangan saat email gagal', () => {
  beforeEach(async () => {
    await resetDatabase(prisma)
    await seedBase(prisma)
  })

  it('tetap membuat akun pending dan melaporkan invitationSent=false', async () => {
    const adminCookie = await loginCookie(app, 'admin@test.local')
    const company = await prisma.customer.findFirstOrThrow({
      where: { name: 'PT Alpha Logistik' },
    })

    const response = await request(app)
      .post(`/api/customers/${company.id}/users`)
      .set('Cookie', adminCookie)
      .send({ name: 'Tetap Ada', email: 'tetap@alpha.test' })

    expect(response.status).toBe(201)
    expect(response.body.data.invitationSent).toBe(false)
    expect(await prisma.user.count({ where: { email: 'tetap@alpha.test' } })).toBe(1)
  })
})
