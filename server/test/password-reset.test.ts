import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app'
import { prisma } from '../src/lib/prisma'
import { clearMailOutbox, getSentMails } from '../src/lib/mailer'
import { createPasswordToken } from '../src/lib/password-tokens'
import { resetDatabase, seedBase, loginCookie } from './helpers'

const app = createApp()

describe('endpoint kata sandi publik', () => {
  let customerEmail: string
  beforeEach(async () => {
    await resetDatabase(prisma)
    clearMailOutbox()
    const seed = await seedBase(prisma)
    customerEmail = seed.customer.email
  })

  it('memeriksa token tanpa memakainya, lalu memakainya sekali', async () => {
    const { token } = await createPasswordToken(
      (await prisma.user.findUniqueOrThrow({ where: { email: customerEmail } })).id,
      'RESET'
    )

    for (let i = 0; i < 2; i++) {
      const check = await request(app)
        .get('/api/auth/password/token')
        .query({ token })
      expect(check.status).toBe(200)
      expect(check.body.data.valid).toBe(true)
    }

    const first = await request(app)
      .post('/api/auth/password/set')
      .send({ token, password: 'Rahasia123!' })
    expect(first.status).toBe(200)
    const second = await request(app)
      .post('/api/auth/password/set')
      .send({ token, password: 'Rahasia123!' })
    expect(second.status).toBe(400)
    expect(second.body.error.code).toBe('PASSWORD_TOKEN_INVALID')
  })

  it('menolak token kedaluwarsa', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: customerEmail } })
    const { token } = await createPasswordToken(user.id, 'RESET')
    await prisma.passwordToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    const check = await request(app).get('/api/auth/password/token').query({ token })
    expect(check.body.data.valid).toBe(false)
  })

  it('menolak token milik akun nonaktif', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: customerEmail } })
    const { token } = await createPasswordToken(user.id, 'RESET')
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } })
    const check = await request(app).get('/api/auth/password/token').query({ token })
    expect(check.body.data.valid).toBe(false)
  })

  it('akun pending tidak bisa login dengan pesan yang sama', async () => {
    await prisma.user.update({
      where: { email: customerEmail },
      data: { passwordHash: null },
    })
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: customerEmail, password: 'Rahasia123!' })
    expect(login.status).toBe(401)
    expect(login.body.error.code).toBe('INVALID_CREDENTIALS')
  })

  it('lupa sandi selalu generik', async () => {
    for (const email of ['tidak-ada@test.local', 'gate@test.local']) {
      const response = await request(app)
        .post('/api/auth/password/forgot')
        .send({ email })
      expect(response.status).toBe(200)
      expect(response.body.data.ok).toBe(true)
    }
    expect(getSentMails()).toHaveLength(0)
  })

  it('mengirim undangan untuk akun pending dan reset untuk akun aktif', async () => {
    await request(app).post('/api/auth/password/forgot').send({ email: customerEmail })
    expect(getSentMails()[0]?.subject).toContain('Atur ulang')

    await prisma.user.update({
      where: { email: customerEmail },
      data: { passwordHash: null },
    })
    await request(app).post('/api/auth/password/forgot').send({ email: customerEmail })
    expect(getSentMails()[1]?.subject).toContain('Buat kata sandi')
  })

  it('mencabut sesi setelah kata sandi dibuat', async () => {
    const cookie = await loginCookie(app, customerEmail)
    const user = await prisma.user.findUniqueOrThrow({ where: { email: customerEmail } })
    const { token } = await createPasswordToken(user.id, 'RESET')
    await request(app)
      .post('/api/auth/password/set')
      .send({ token, password: 'KataBaru123!' })
    const refresh = await request(app).post('/api/auth/refresh').set('Cookie', cookie)
    expect(refresh.status).toBe(401)
  })

  it('membatasi permintaan lupa sandi menjadi 5 per 15 menit per email', async () => {
    for (let i = 0; i < 5; i++) {
      const response = await request(app)
        .post('/api/auth/password/forgot')
        .send({ email: 'spam@test.local' })
      expect(response.status).toBe(200)
    }
    const blocked = await request(app)
      .post('/api/auth/password/forgot')
      .send({ email: 'spam@test.local' })
    expect(blocked.status).toBe(429)
    expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS')
  })
})
