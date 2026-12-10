import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app'
import { prisma } from '../src/lib/prisma'
import { clearMailOutbox, getSentMails } from '../src/lib/mailer'
import { loginCookie, resetDatabase, seedBase } from './helpers'

const app = createApp()

function tokenFromText(text: string): string {
  const url = text.match(/https?:\/\/\S+/)![0]
  return new URL(url).searchParams.get('token')!
}

describe('undangan akun customer', () => {
  let adminCookie: string
  let companyId: string

  beforeEach(async () => {
    await resetDatabase(prisma)
    clearMailOutbox()
    await seedBase(prisma)
    adminCookie = await loginCookie(app, 'admin@test.local')
    companyId = (
      await prisma.customer.findFirstOrThrow({ where: { name: 'PT Alpha Logistik' } })
    ).id
  })

  it('membuat akun pending dan mengirim undangan', async () => {
    const response = await request(app)
      .post(`/api/customers/${companyId}/users`)
      .set('Cookie', adminCookie)
      .send({ name: 'Staf Baru', email: 'staf.baru@alpha.test', phone: '0812' })

    expect(response.status).toBe(201)
    expect(response.body.data.hasPassword).toBe(false)
    expect(response.body.data.invitationSent).toBe(true)
    const stored = await prisma.user.findUniqueOrThrow({
      where: { email: 'staf.baru@alpha.test' },
    })
    expect(stored.passwordHash).toBeNull()
    expect(getSentMails()[0]?.to).toBe('staf.baru@alpha.test')
  })

  it('detail customer membawa hasPassword, bukan passwordHash', async () => {
    await request(app)
      .post(`/api/customers/${companyId}/users`)
      .set('Cookie', adminCookie)
      .send({ name: 'Punya Status', email: 'status@alpha.test' })

    const detail = await request(app)
      .get(`/api/customers/${companyId}`)
      .set('Cookie', adminCookie)
    const account = detail.body.data.users.find(
      (user: { email: string }) => user.email === 'status@alpha.test'
    )
    expect(account.hasPassword).toBe(false)
    expect(account).not.toHaveProperty('passwordHash')
  })

  it('menolak kolom password pada PATCH', async () => {
    const created = await request(app)
      .post(`/api/customers/${companyId}/users`)
      .set('Cookie', adminCookie)
      .send({ name: 'Tanpa Sandi', email: 'tanpa@alpha.test' })

    const response = await request(app)
      .patch(`/api/customers/${companyId}/users/${created.body.data.id}`)
      .set('Cookie', adminCookie)
      .send({ password: 'Rahasia123!' })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('PASSWORD_VIA_INVITATION')
  })

  it('mengubah email membatalkan tautan lama', async () => {
    const created = await request(app)
      .post(`/api/customers/${companyId}/users`)
      .set('Cookie', adminCookie)
      .send({ name: 'Ganti Email', email: 'ganti@alpha.test' })
    const token = tokenFromText(getSentMails()[0]!.text)

    await request(app)
      .patch(`/api/customers/${companyId}/users/${created.body.data.id}`)
      .set('Cookie', adminCookie)
      .send({ email: 'ganti.baru@alpha.test' })

    const check = await request(app).get('/api/auth/password/token').query({ token })
    expect(check.body.data.valid).toBe(false)
  })

  it('menonaktifkan akun membatalkan tautan', async () => {
    const created = await request(app)
      .post(`/api/customers/${companyId}/users`)
      .set('Cookie', adminCookie)
      .send({ name: 'Nonaktif', email: 'nonaktif@alpha.test' })
    const token = tokenFromText(getSentMails()[0]!.text)

    await request(app)
      .patch(`/api/customers/${companyId}/users/${created.body.data.id}`)
      .set('Cookie', adminCookie)
      .send({ isActive: false })

    const check = await request(app).get('/api/auth/password/token').query({ token })
    expect(check.body.data.valid).toBe(false)
    // Token juga harus benar-benar dicabut, bukan sekadar ditolak karena akun nonaktif.
    expect(
      await prisma.passwordToken.count({ where: { userId: created.body.data.id } })
    ).toBe(0)
  })

  async function createPending(email: string) {
    const response = await request(app)
      .post(`/api/customers/${companyId}/users`)
      .set('Cookie', adminCookie)
      .send({ name: 'Undangan', email })
    return {
      userId: response.body.data.id as string,
      token: tokenFromText(getSentMails().at(-1)!.text),
    }
  }

  it('kirim ulang menghormati cooldown lalu membatalkan tautan lama', async () => {
    const { userId, token } = await createPending('ulang@alpha.test')

    const tooSoon = await request(app)
      .post(`/api/customers/${companyId}/users/${userId}/invitation`)
      .set('Cookie', adminCookie)
    expect(tooSoon.status).toBe(429)
    expect(tooSoon.body.error.code).toBe('INVITE_COOLDOWN')

    await prisma.passwordToken.updateMany({
      where: { userId },
      data: { createdAt: new Date(Date.now() - 61_000) },
    })

    const resent = await request(app)
      .post(`/api/customers/${companyId}/users/${userId}/invitation`)
      .set('Cookie', adminCookie)
    expect(resent.status).toBe(200)

    const oldCheck = await request(app).get('/api/auth/password/token').query({ token })
    expect(oldCheck.body.data.valid).toBe(false)
  })

  it('menolak undangan untuk akun yang sudah aktif', async () => {
    const active = await prisma.user.findFirstOrThrow({
      where: { customerId: companyId, passwordHash: { not: null } },
    })
    const response = await request(app)
      .post(`/api/customers/${companyId}/users/${active.id}/invitation`)
      .set('Cookie', adminCookie)
    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('ACCOUNT_ALREADY_ACTIVE')
  })

  it('menolak reset untuk akun yang belum aktif', async () => {
    const { userId } = await createPending('belum@alpha.test')
    const response = await request(app)
      .post(`/api/customers/${companyId}/users/${userId}/password-reset`)
      .set('Cookie', adminCookie)
    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('ACCOUNT_NOT_ACTIVE')
  })

  it('mengirim tautan reset untuk akun aktif', async () => {
    const active = await prisma.user.findFirstOrThrow({
      where: { customerId: companyId, passwordHash: { not: null } },
    })
    const response = await request(app)
      .post(`/api/customers/${companyId}/users/${active.id}/password-reset`)
      .set('Cookie', adminCookie)
    expect(response.status).toBe(200)
    expect(getSentMails().at(-1)?.subject).toContain('Atur ulang')
  })
})
