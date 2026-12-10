import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { PrismaClient } from '@prisma/client'
import { createApp } from '../src/app'
import { clearMailOutbox, getSentMails } from '../src/lib/mailer'
import { loginCookie, resetDatabase, seedBase, TEST_PASSWORD } from './helpers'

const prisma = new PrismaClient()
const app = createApp()

function tokenFromText(text: string): string {
  const url = text.match(/https?:\/\/\S+/)![0]
  return new URL(url).searchParams.get('token')!
}

let adminCookie: string

beforeEach(async () => {
  await resetDatabase(prisma)
  clearMailOutbox()
  await seedBase(prisma)
  adminCookie = await loginCookie(app, 'admin@test.local')
})

afterAll(async () => {
  await prisma.$disconnect()
})

function profile(overrides: Record<string, unknown> = {}) {
  return {
    name: 'PT Contoh Baru',
    address: 'Jl. Industri 1',
    city: 'Cikarang',
    picName: 'Pak Andi',
    phone: '081200000009',
    email: 'ops@contoh.co.id',
    taxId: '01.234.567.8-901.000',
    note: 'Termin 30 hari',
    ...overrides,
  }
}

describe('Master Data Customer', () => {
  it('membuat customer dengan kode otomatis berurutan', async () => {
    const first = await request(app)
      .post('/api/customers')
      .set('Cookie', adminCookie)
      .send(profile({ name: 'PT Satu' }))
    expect(first.status).toBe(201)
    expect(first.body.data.code).toMatch(/^CUST-\d{3}$/)

    const second = await request(app)
      .post('/api/customers')
      .set('Cookie', adminCookie)
      .send(profile({ name: 'PT Dua' }))
    expect(second.status).toBe(201)

    const firstNumber = Number(first.body.data.code.split('-')[1])
    const secondNumber = Number(second.body.data.code.split('-')[1])
    expect(secondNumber).toBe(firstNumber + 1)
  })

  it('menolak nama perusahaan duplikat tanpa memandang huruf besar/kecil', async () => {
    await request(app)
      .post('/api/customers')
      .set('Cookie', adminCookie)
      .send(profile({ name: 'PT Sinar Jaya Logistik' }))

    // Sudah ada dari seed dengan ejaan sama; coba ejaan berbeda kapital.
    const dup = await request(app)
      .post('/api/customers')
      .set('Cookie', adminCookie)
      .send(profile({ name: 'pt sinar jaya logistik' }))

    expect(dup.status).toBe(409)
    expect(dup.body.error.code).toBe('CUSTOMER_NAME_TAKEN')
  })

  it('mengubah profil dan mencatat audit', async () => {
    const created = await request(app)
      .post('/api/customers')
      .set('Cookie', adminCookie)
      .send(profile())

    const updated = await request(app)
      .patch(`/api/customers/${created.body.data.id}`)
      .set('Cookie', adminCookie)
      .send({ city: 'Bekasi' })

    expect(updated.status).toBe(200)
    expect(updated.body.data.city).toBe('Bekasi')

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'CUSTOMER_UPDATED' },
      orderBy: { createdAt: 'desc' },
    })
    expect(audit).not.toBeNull()
  })

  it('mencatat audit terpisah saat whitelist approval diubah', async () => {
    const created = await request(app)
      .post('/api/customers')
      .set('Cookie', adminCookie)
      .send(profile())

    await request(app)
      .patch(`/api/customers/${created.body.data.id}`)
      .set('Cookie', adminCookie)
      .send({ autoApproveBooking: true })

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'CUSTOMER_APPROVAL_FLAG_CHANGED' },
    })
    expect(audit).not.toBeNull()
  })

  it('menonaktifkan customer membuat akunnya gagal booking', async () => {
    const customer = await prisma.customer.findUniqueOrThrow({
      where: { name: 'PT Alpha Logistik' },
    })
    const cookie = await loginCookie(app, 'customer1@test.local')

    const deactivated = await request(app)
      .patch(`/api/customers/${customer.id}`)
      .set('Cookie', adminCookie)
      .send({ isActive: false })
    expect(deactivated.status).toBe(200)

    const truckType = await prisma.truckType.findFirstOrThrow()
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
    const booking = await request(app)
      .post('/api/bookings')
      .set('Cookie', cookie)
      .send({
        bookingDate: tomorrow,
        activityType: 'UNLOADING',
        truckTypeId: truckType.id,
        startMinute: 9 * 60,
        referenceDocNo: 'DO-INACTIVE',
        licensePlate: 'B 1234 XX',
        driverName: 'Supir',
      })

    expect(booking.status).toBe(409)
    expect(booking.body.error.code).toBe('CUSTOMER_INACTIVE')
  })

  it('menghapus customer yang kosong', async () => {
    const created = await request(app)
      .post('/api/customers')
      .set('Cookie', adminCookie)
      .send(profile())

    const deleted = await request(app)
      .delete(`/api/customers/${created.body.data.id}`)
      .set('Cookie', adminCookie)

    expect(deleted.status).toBe(200)
    const still = await prisma.customer.findUnique({ where: { id: created.body.data.id } })
    expect(still).toBeNull()
  })

  it('menolak menghapus customer yang masih punya akun', async () => {
    const customer = await prisma.customer.findUniqueOrThrow({
      where: { name: 'PT Alpha Logistik' },
    })

    const deleted = await request(app)
      .delete(`/api/customers/${customer.id}`)
      .set('Cookie', adminCookie)

    expect(deleted.status).toBe(409)
    expect(deleted.body.error.code).toBe('CUSTOMER_IN_USE')
  })
})

describe('akun login di dalam customer', () => {
  it('membuat akun CUSTOMER yang otomatis tertaut ke perusahaannya', async () => {
    const customer = await prisma.customer.findUniqueOrThrow({
      where: { name: 'PT Alpha Logistik' },
    })

    const created = await request(app)
      .post(`/api/customers/${customer.id}/users`)
      .set('Cookie', adminCookie)
      .send({
        name: 'Staf Baru',
        email: 'staf.baru@alpha.test',
      })

    expect(created.status).toBe(201)
    expect(created.body.data.hasPassword).toBe(false)

    const stored = await prisma.user.findUniqueOrThrow({
      where: { email: 'staf.baru@alpha.test' },
      select: { role: true, customerId: true, passwordHash: true },
    })
    expect(stored.role).toBe('CUSTOMER')
    expect(stored.customerId).toBe(customer.id)
    expect(stored.passwordHash).toBeNull()

    // Akun baru belum punya kata sandi; ia harus membuatnya lewat tautan
    // undangan, lalu bisa masuk dengan kata sandi buatannya sendiri.
    const token = tokenFromText(getSentMails()[0]!.text)
    const set = await request(app)
      .post('/api/auth/password/set')
      .send({ token, password: 'Rahasia123!' })
    expect(set.status).toBe(200)

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staf.baru@alpha.test', password: 'Rahasia123!' })
    expect(login.status).toBe(200)
    const cookies = login.headers['set-cookie']
    const cookie = (Array.isArray(cookies) ? cookies : [cookies])
      .filter(Boolean)
      .map((value) => value!.split(';')[0])
      .join('; ')

    const me = await request(app).get('/api/auth/me').set('Cookie', cookie)
    expect(me.status).toBe(200)
    expect(me.body.data.customerId).toBe(customer.id)
  })

  it('sesi membawa nama perusahaan akun customer, dan null untuk staf', async () => {
    const customerCookie = await loginCookie(app, 'customer1@test.local')
    const me = await request(app).get('/api/auth/me').set('Cookie', customerCookie)
    expect(me.status).toBe(200)
    expect(me.body.data.customerName).toBe('PT Alpha Logistik')

    // Staf tidak punya perusahaan; frontend memakai null ini untuk tidak
    // menampilkan baris perusahaan di halaman mereka.
    const adminMe = await request(app).get('/api/auth/me').set('Cookie', adminCookie)
    expect(adminMe.status).toBe(200)
    expect(adminMe.body.data.customerName).toBeNull()
  })

  it('menolak menambah akun ke customer yang nonaktif', async () => {
    const customer = await prisma.customer.findUniqueOrThrow({
      where: { name: 'PT Alpha Logistik' },
    })
    await prisma.customer.update({ where: { id: customer.id }, data: { isActive: false } })

    const created = await request(app)
      .post(`/api/customers/${customer.id}/users`)
      .set('Cookie', adminCookie)
      .send({ name: 'Staf Baru', email: 'staf2@alpha.test' })

    expect(created.status).toBe(409)
    expect(created.body.error.code).toBe('CUSTOMER_INACTIVE')
  })

  it('tidak bisa mengubah akun milik customer lain lewat jalur ini', async () => {
    const alpha = await prisma.customer.findUniqueOrThrow({
      where: { name: 'PT Alpha Logistik' },
    })
    const betaUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'customer2@test.local' },
    })

    const response = await request(app)
      .patch(`/api/customers/${alpha.id}/users/${betaUser.id}`)
      .set('Cookie', adminCookie)
      .send({ name: 'Coba Serobot' })

    expect(response.status).toBe(404)
  })

  it('mengubah nama, email, dan No. HP akun customer', async () => {
    const alpha = await prisma.customer.findUniqueOrThrow({
      where: { name: 'PT Alpha Logistik' },
    })
    const account = await prisma.user.findUniqueOrThrow({
      where: { email: 'customer1@test.local' },
    })

    const response = await request(app)
      .patch(`/api/customers/${alpha.id}/users/${account.id}`)
      .set('Cookie', adminCookie)
      .send({
        name: 'Staf Alpha Baru',
        email: '  STAF.BARU@ALPHA.TEST ',
        phone: '081299998888',
      })

    expect(response.status).toBe(200)
    expect(response.body.data).toMatchObject({
      name: 'Staf Alpha Baru',
      email: 'staf.baru@alpha.test',
      phone: '081299998888',
    })

    // Identitas login ikut pindah: email baru harus bisa dipakai masuk.
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staf.baru@alpha.test', password: TEST_PASSWORD })
    expect(login.status).toBe(200)
  })

  it('menolak email akun customer yang sudah dipakai akun lain', async () => {
    const alpha = await prisma.customer.findUniqueOrThrow({
      where: { name: 'PT Alpha Logistik' },
    })
    const account = await prisma.user.findUniqueOrThrow({
      where: { email: 'customer1@test.local' },
    })

    const taken = await request(app)
      .patch(`/api/customers/${alpha.id}/users/${account.id}`)
      .set('Cookie', adminCookie)
      .send({ email: 'customer2@test.local' })
    expect(taken.status).toBe(409)
    expect(taken.body.error.code).toBe('EMAIL_TAKEN')

    // Email yang tidak berubah harus lolos: layar mengirim seluruh isian.
    const same = await request(app)
      .patch(`/api/customers/${alpha.id}/users/${account.id}`)
      .set('Cookie', adminCookie)
      .send({ email: 'customer1@test.local', name: 'Staf Alpha Diperbarui' })
    expect(same.status).toBe(200)
    expect(same.body.data.name).toBe('Staf Alpha Diperbarui')
  })

  it('menolak email akun customer yang formatnya tidak valid', async () => {
    const alpha = await prisma.customer.findUniqueOrThrow({
      where: { name: 'PT Alpha Logistik' },
    })
    const account = await prisma.user.findUniqueOrThrow({
      where: { email: 'customer1@test.local' },
    })

    const response = await request(app)
      .patch(`/api/customers/${alpha.id}/users/${account.id}`)
      .set('Cookie', adminCookie)
      .send({ email: 'bukan-email' })

    expect(response.status).toBe(400)
  })

  // Hak approve membuka antrean semua customer, jadi editor akun customer
  // tidak boleh menuliskannya. Permintaannya ditolak dengan pesan jelas dan
  // kolomnya tidak berubah — bukan diam-diam diabaikan.
  it('menolak memberi hak approve pada akun customer', async () => {
    const alpha = await prisma.customer.findUniqueOrThrow({
      where: { name: 'PT Alpha Logistik' },
    })
    const account = await prisma.user.findUniqueOrThrow({
      where: { email: 'customer1@test.local' },
    })

    // Nilai `false` pun ditolak: kolom ini tidak berlaku bagi akun customer,
    // jadi mengirimkannya sama-sama salah paham tentang kontraknya.
    for (const flag of [true, false]) {
      const response = await request(app)
        .patch(`/api/customers/${alpha.id}/users/${account.id}`)
        .set('Cookie', adminCookie)
        .send({ canApproveBooking: flag })

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('FLAG_NOT_APPLICABLE')
    }

    // Isian lain dalam permintaan yang sama tidak boleh ikut tersimpan:
    // penolakan terjadi sebelum penulisan, bukan di tengah transaksi.
    const mixed = await request(app)
      .patch(`/api/customers/${alpha.id}/users/${account.id}`)
      .set('Cookie', adminCookie)
      .send({ name: 'Nama Yang Tidak Boleh Tersimpan', canApproveBooking: true })
    expect(mixed.status).toBe(400)

    const after = await prisma.user.findUniqueOrThrow({ where: { id: account.id } })
    expect(after.canApproveBooking).toBe(false)
    expect(after.name).toBe(account.name)
  })

  // Baris lama yang terlanjur ber-flag harus tetap bisa diubah isian lain, dan
  // flag-nya tidak boleh tersentuh oleh jalur ini.
  it('tidak menyentuh flag pada baris customer yang terlanjur ber-flag', async () => {
    const alpha = await prisma.customer.findUniqueOrThrow({
      where: { name: 'PT Alpha Logistik' },
    })
    const account = await prisma.user.findUniqueOrThrow({
      where: { email: 'customer1@test.local' },
    })
    await prisma.user.update({
      where: { id: account.id },
      data: { canApproveBooking: true },
    })

    const response = await request(app)
      .patch(`/api/customers/${alpha.id}/users/${account.id}`)
      .set('Cookie', adminCookie)
      .send({ name: 'Staf Alpha Tanpa Flag' })

    expect(response.status).toBe(200)

    const after = await prisma.user.findUniqueOrThrow({ where: { id: account.id } })
    expect(after.name).toBe('Staf Alpha Tanpa Flag')
    expect(after.canApproveBooking).toBe(true)
  })

})

describe('POST /api/users tidak lagi membuat akun customer', () => {
  it('menolak role CUSTOMER dengan pesan yang menunjuk Master Data', async () => {
    const response = await request(app)
      .post('/api/users')
      .set('Cookie', adminCookie)
      .send({
        name: 'Customer Baru',
        email: 'customer.baru@test.local',
        role: 'CUSTOMER',
        password: TEST_PASSWORD,
      })

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('CUSTOMER_VIA_MASTER')
  })

  it('daftar pengguna tidak memuat akun customer', async () => {
    const response = await request(app).get('/api/users').set('Cookie', adminCookie)
    expect(response.status).toBe(200)

    const roles = response.body.data.map((user: { role: string }) => user.role)
    expect(roles).not.toContain('CUSTOMER')
  })

  it('tetap bisa membuat akun non-customer', async () => {
    const response = await request(app)
      .post('/api/users')
      .set('Cookie', adminCookie)
      .send({
        name: 'Checker Baru',
        email: 'checker.baru@test.local',
        role: 'CHECKER',
        password: TEST_PASSWORD,
      })

    expect(response.status).toBe(201)
    expect(response.body.data.role).toBe('CHECKER')
  })
})

/**
 * `/options` adalah feed dropdown filter laporan. Isinya direktori semua
 * perusahaan beserta kode internalnya, jadi hanya peran yang membuka layar
 * laporan (ADMIN, CHECKER) yang berhak — bukan setiap sesi yang sah.
 */
describe('GET /api/customers/options', () => {
  it('menolak akun customer yang mencoba membaca direktori perusahaan', async () => {
    for (const email of ['customer1@test.local', 'customer2@test.local']) {
      const cookie = await loginCookie(app, email)

      const response = await request(app).get('/api/customers/options').set('Cookie', cookie)

      expect(response.status).toBe(403)
      const body = JSON.stringify(response.body)
      expect(body).not.toContain('PT Alpha Logistik')
      expect(body).not.toContain('CV Beta Niaga')
      expect(body).not.toContain('CUST-001')
    }
  })

  // Petugas gerbang punya sesi staf, tetapi tidak punya layar laporan:
  // direktori perusahaan bukan bahan yang dibutuhkan posnya.
  it('menolak petugas gerbang', async () => {
    const cookie = await loginCookie(app, 'gate@test.local')

    const response = await request(app).get('/api/customers/options').set('Cookie', cookie)

    expect(response.status).toBe(403)
    expect(JSON.stringify(response.body)).not.toContain('PT Alpha Logistik')
  })

  it('menolak permintaan tanpa sesi', async () => {
    const response = await request(app).get('/api/customers/options')

    expect(response.status).toBe(401)
  })

  it('tetap memberi Admin dan Checker daftar lengkap untuk filter laporan', async () => {
    for (const email of ['admin@test.local', 'checker@test.local']) {
      const cookie = await loginCookie(app, email)

      const response = await request(app).get('/api/customers/options').set('Cookie', cookie)

      expect(response.status).toBe(200)
      expect(response.body.data).toHaveLength(2)
      expect(response.body.data.map((row: { name: string }) => row.name)).toEqual([
        'CV Beta Niaga',
        'PT Alpha Logistik',
      ])
      expect(response.body.data[0]).toEqual({
        id: expect.any(String),
        code: 'CUST-002',
        name: 'CV Beta Niaga',
      })
    }
  })
})
