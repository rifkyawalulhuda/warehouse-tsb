import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { PrismaClient } from '@prisma/client'
import request from 'supertest'
import { createApp } from '../src/app'
import { loginCookie, resetDatabase, seedBase } from './helpers'

const prisma = new PrismaClient()
const app = createApp()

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

describe('tata letak dashboard', () => {
  it('mengembalikan daftar kosong sebelum akun pernah menyimpan', async () => {
    const cookie = await loginCookie(app, 'customer1@test.local')
    const response = await request(app).get('/api/account/layouts').set('Cookie', cookie)
    expect(response.status).toBe(200)
    expect(response.body.data).toEqual([])
  })

  it('menyimpan lalu mengembalikan nilai yang sama, dan menimpa bukan menambah', async () => {
    const cookie = await loginCookie(app, 'customer1@test.local')
    const body = { cardOrder: ['info', 'onsite', 'metrics'], hidden: ['metrics'] }

    const saved = await request(app)
      .put('/api/account/layouts/CUSTOMER_HOME')
      .set('Cookie', cookie)
      .send(body)
    expect(saved.status).toBe(200)
    expect(saved.body.data).toMatchObject(body)

    await request(app)
      .put('/api/account/layouts/CUSTOMER_HOME')
      .set('Cookie', cookie)
      .send({ cardOrder: ['trend', 'info'], hidden: [] })

    const list = await request(app).get('/api/account/layouts').set('Cookie', cookie)
    expect(list.body.data).toHaveLength(1)
    expect(list.body.data[0].cardOrder).toEqual(['trend', 'info'])
    expect(await prisma.userDashboardLayout.count()).toBe(1)
  })

  it('menolak hidden yang tidak ada di cardOrder, duplikat, dan kunci berkarakter aneh', async () => {
    const cookie = await loginCookie(app, 'customer1@test.local')
    const cases = [
      { cardOrder: ['info'], hidden: ['onsite'] },
      { cardOrder: ['info', 'info'], hidden: [] },
      { cardOrder: ['Info'], hidden: [] },
      { cardOrder: [], hidden: [] },
      { cardOrder: Array.from({ length: 41 }, (_, i) => `k${i}`), hidden: [] },
    ]
    for (const body of cases) {
      const response = await request(app)
        .put('/api/account/layouts/CUSTOMER_HOME')
        .set('Cookie', cookie)
        .send(body)
      expect(response.status, JSON.stringify(body)).toBe(400)
    }
    expect(await prisma.userDashboardLayout.count()).toBe(0)
  })

  it('menolak dashboard yang bukan milik peran pemanggil', async () => {
    const customer = await loginCookie(app, 'customer1@test.local')
    const admin = await loginCookie(app, 'admin@test.local')

    expect(
      (
        await request(app)
          .put('/api/account/layouts/STAFF_DASHBOARD')
          .set('Cookie', customer)
          .send({ cardOrder: ['kpi'], hidden: [] })
      ).status
    ).toBe(403)
    expect(
      (
        await request(app)
          .put('/api/account/layouts/CUSTOMER_HOME')
          .set('Cookie', admin)
          .send({ cardOrder: ['info'], hidden: [] })
      ).status
    ).toBe(403)
    expect(
      (
        await request(app)
          .put('/api/account/layouts/UNKNOWN')
          .set('Cookie', admin)
          .send({ cardOrder: ['kpi'], hidden: [] })
      ).status
    ).toBe(400)
  })

  it('peran tanpa dashboard mendapat daftar kosong dan tidak bisa menyimpan', async () => {
    const gate = await loginCookie(app, 'gate@test.local')
    const list = await request(app).get('/api/account/layouts').set('Cookie', gate)
    expect(list.status).toBe(200)
    expect(list.body.data).toEqual([])
    expect(
      (
        await request(app)
          .put('/api/account/layouts/CUSTOMER_HOME')
          .set('Cookie', gate)
          .send({ cardOrder: ['info'], hidden: [] })
      ).status
    ).toBe(403)
  })

  it('hanya membaca dan menulis milik akun sendiri', async () => {
    const one = await loginCookie(app, 'customer1@test.local')
    const two = await loginCookie(app, 'customer2@test.local')

    await request(app)
      .put('/api/account/layouts/CUSTOMER_HOME')
      .set('Cookie', one)
      .send({ cardOrder: ['info', 'trend'], hidden: [] })

    const other = await request(app).get('/api/account/layouts').set('Cookie', two)
    expect(other.body.data).toEqual([])

    await request(app)
      .put('/api/account/layouts/CUSTOMER_HOME')
      .set('Cookie', two)
      .send({ cardOrder: ['metrics'], hidden: [] })
    const mine = await request(app).get('/api/account/layouts').set('Cookie', one)
    expect(mine.body.data[0].cardOrder).toEqual(['info', 'trend'])
    expect(await prisma.userDashboardLayout.count()).toBe(2)
  })

  it('menolak permintaan tanpa sesi', async () => {
    expect((await request(app).get('/api/account/layouts')).status).toBe(401)
  })

  it('menghapus baris susunan saat akunnya dihapus', async () => {
    const cookie = await loginCookie(app, 'customer1@test.local')
    await request(app)
      .put('/api/account/layouts/CUSTOMER_HOME')
      .set('Cookie', cookie)
      .send({ cardOrder: ['info'], hidden: [] })
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'customer1@test.local' } })

    await prisma.user.delete({ where: { id: user.id } })

    expect(await prisma.userDashboardLayout.count()).toBe(0)
  })
})
