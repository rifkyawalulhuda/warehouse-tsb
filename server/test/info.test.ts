import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { unlink, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import request from 'supertest'
import { PrismaClient } from '@prisma/client'
import { createApp } from '../src/app'
import { UPLOAD_PATH, uploadsDir } from '../src/modules/settings/uploads'
import { pruneOrphanUploads } from '../src/jobs/uploads'
import { loginCookie, resetDatabase, seedBase } from './helpers'

/**
 * Papan Informasi: bentuk data yang dilihat customer di Beranda.
 *
 * Berkas ini mulai dari skema: kolom, bawaan produksi, dan kaskade. Perilaku
 * tampil (penyaringan, urutan, tanda baca) diuji di tes modul server yang
 * menumpang tabel yang sama.
 */
const prisma = new PrismaClient()
const app = createApp()

let warehouseAId: number
let warehouseBId: number
let adminId: string
let customerAId: string
let adminCookie: string
let customerACookie: string
let customerBCookie: string

beforeEach(async () => {
  await resetDatabase(prisma)
  const seeded = await seedBase(prisma, { warehouses: ['Gudang B'] })

  // Gudang utama ("Gudang Tes") dipakai sebagai gudang A.
  warehouseAId = seeded.warehouses[0]!.id
  warehouseBId = seeded.warehouses[1]!.id
  adminId = seeded.admin.id
  customerAId = seeded.customerA.id

  adminCookie = await loginCookie(app, 'admin@test.local')
  customerACookie = await loginCookie(app, 'customer1@test.local')
  customerBCookie = await loginCookie(app, 'customer2@test.local')
})

/**
 * Berkas unggahan yang dibuat tes ini di folder disk, dihapus sesudah tiap tes
 * supaya suite meninggalkan folder unggahan seperti sedia kala. Rute unggahan
 * dan job pembersih bekerja pada disk yang sama, bukan di database.
 */
const createdFiles: string[] = []

async function writeOldUpload(name: string): Promise<string> {
  const path = join(uploadsDir(), name)
  await writeFile(path, Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  const when = new Date(Date.now() - 72 * 60 * 60 * 1000)
  await utimes(path, when, when)
  createdFiles.push(path)
  return path
}

afterEach(async () => {
  for (const path of createdFiles.splice(0)) {
    await unlink(path).catch(() => undefined)
  }
})

afterAll(async () => {
  await prisma.$disconnect()
})

it('creates an announcement with production defaults', async () => {
  const item = await prisma.infoItem.create({
    data: { kind: 'ANNOUNCEMENT', title: 'Dock 3 perbaikan', body: 'Gunakan dock 2.' },
  })
  expect(item.isActive).toBe(true)
  expect(item.isPinned).toBe(false)
  expect(item.warehouseId).toBeNull()
})

it('has the thirteen columns the customer card reads', async () => {
  const columns = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'info_items'
    ORDER BY ordinal_position
  `
  expect(columns.map((row) => row.column_name)).toEqual([
    'id',
    'kind',
    'title',
    'body',
    'warehouse_id',
    'sort_order',
    'is_pinned',
    'is_active',
    'published_at',
    'expires_at',
    'created_by_id',
    'created_at',
    'updated_at',
  ])
})

it('removes the steps of a deleted guide', async () => {
  const item = await prisma.infoItem.create({
    data: {
      kind: 'GUIDE',
      title: 'Cara mengisi tiket',
      steps: {
        create: [
          { sortOrder: 1, title: 'Buka aplikasi' },
          { sortOrder: 2, title: 'Pilih jadwal' },
        ],
      },
    },
  })
  expect(await prisma.infoStep.count({ where: { itemId: item.id } })).toBe(2)

  await prisma.infoItem.delete({ where: { id: item.id } })

  expect(await prisma.infoStep.count({ where: { itemId: item.id } })).toBe(0)
})

/*
 * Modul. Tiga hal yang menentukan layar ini benar atau tidak:
 * 1. Item terjadwal, kedaluwarsa, atau untuk gudang lain tidak terlihat.
 * 2. "Sudah dibaca" milik satu akun, bukan semua orang.
 * 3. Hanya admin yang menulis, dan langkah panduan diganti utuh.
 */

function createInfo(overrides: {
  kind?: 'ANNOUNCEMENT' | 'HOURS' | 'GUIDE'
  title: string
  body?: string
  warehouseId?: number | null
  sortOrder?: number
  isPinned?: boolean
  isActive?: boolean
  publishedAt?: Date
  expiresAt?: Date | null
  steps?: { title?: string; body?: string; imageUrl?: string; videoUrl?: string }[]
}) {
  const { steps, ...data } = overrides
  return prisma.infoItem.create({
    data: {
      kind: 'ANNOUNCEMENT',
      body: 'Isi pengumuman.',
      ...data,
      ...(steps
        ? { steps: { create: steps.map((step, index) => ({ sortOrder: index + 1, ...step })) } }
        : {}),
    },
  })
}

/** Judul item yang terlihat customer, sesuai urutan yang dikirim server. */
async function visibleTitles(cookie: string): Promise<string[]> {
  const response = await request(app).get('/api/info').set('Cookie', cookie)
  expect(response.status).toBe(200)
  return response.body.data.items.map((item: { title: string }) => item.title)
}

describe('GET /api/info', () => {
  it('hides an item scheduled for the future and one already expired', async () => {
    const now = Date.now()
    await createInfo({ title: 'Dock 3 perbaikan', publishedAt: new Date(now - 60_000) })
    await createInfo({
      title: 'Jadwal baru minggu depan',
      publishedAt: new Date(now + 24 * 60 * 60 * 1000),
    })
    await createInfo({
      title: 'Libur kemarin',
      publishedAt: new Date(now - 3 * 24 * 60 * 60 * 1000),
      expiresAt: new Date(now - 60_000),
    })
    await createInfo({ title: 'Dinonaktifkan', isActive: false })

    expect(await visibleTitles(customerACookie)).toEqual(['Dock 3 perbaikan'])
  })

  it('shows only global items and items of the customer warehouses', async () => {
    await prisma.customerWarehouse.create({
      data: { customerId: customerAId, warehouseId: warehouseAId },
    })
    await createInfo({ title: 'Gudang B', warehouseId: warehouseBId })
    await createInfo({ title: 'Global' })
    await createInfo({ title: 'Gudang A', warehouseId: warehouseAId })

    expect((await visibleTitles(customerACookie)).sort()).toEqual(['Global', 'Gudang A'])
  })

  it('lets an unrestricted customer see warehouse-scoped items', async () => {
    await createInfo({ title: 'Gudang B', warehouseId: warehouseBId })
    await createInfo({ title: 'Global' })
    await createInfo({ title: 'Gudang A', warehouseId: warehouseAId })

    expect((await visibleTitles(customerACookie)).sort()).toEqual([
      'Global',
      'Gudang A',
      'Gudang B',
    ])
  })

  it('orders pinned first, then by kind, then sort order', async () => {
    await createInfo({ kind: 'GUIDE', title: 'Panduan', sortOrder: 1 })
    await createInfo({ kind: 'HOURS', title: 'Jam kantor', sortOrder: 1 })
    await createInfo({ title: 'Pengumuman biasa', sortOrder: 1 })
    await createInfo({ title: 'Pengumuman disematkan', sortOrder: 9, isPinned: true })
    await createInfo({ kind: 'HOURS', title: 'Jam shift', sortOrder: 2 })

    expect(await visibleTitles(customerACookie)).toEqual([
      'Pengumuman disematkan',
      'Pengumuman biasa',
      'Jam kantor',
      'Jam shift',
      'Panduan',
    ])
  })

  it('sends operating hours and the step bodies the card needs', async () => {
    await createInfo({
      kind: 'GUIDE',
      title: 'Cara mengisi tiket',
      body: '',
      warehouseId: warehouseAId,
      steps: [
        { title: 'Buka aplikasi', imageUrl: '/api/uploads/info-1a2b3c.png' },
        { body: 'Pilih jadwal dan tekan simpan.' },
      ],
    })

    const response = await request(app).get('/api/info').set('Cookie', customerACookie)

    expect(response.status).toBe(200)
    expect(response.body.data.operatingHours).toEqual({ open: '08:00', close: '17:00' })
    const item = response.body.data.items[0]
    expect(item.read).toBe(false)
    expect(item.warehouseName).toBe('Gudang Tes')
    expect(item.steps).toEqual([
      {
        id: expect.any(String),
        title: 'Buka aplikasi',
        body: null,
        imageUrl: '/api/uploads/info-1a2b3c.png',
        videoUrl: null,
      },
      {
        id: expect.any(String),
        title: null,
        body: 'Pilih jadwal dan tekan simpan.',
        imageUrl: null,
        videoUrl: null,
      },
    ])
  })

  it('refuses staff on the customer board', async () => {
    const response = await request(app).get('/api/info').set('Cookie', adminCookie)

    expect(response.status).toBe(403)
  })
})

describe('POST /api/info/:id/read', () => {
  it('marks read per customer and stays idempotent', async () => {
    const item = await createInfo({ title: 'Dock 3 perbaikan' })

    await request(app)
      .post(`/api/info/${item.id}/read`)
      .set('Cookie', customerACookie)
      .expect(204)

    const a = await request(app).get('/api/info').set('Cookie', customerACookie)
    const b = await request(app).get('/api/info').set('Cookie', customerBCookie)
    expect(a.body.data.items[0].read).toBe(true)
    expect(b.body.data.items[0].read).toBe(false)

    await request(app)
      .post(`/api/info/${item.id}/read`)
      .set('Cookie', customerACookie)
      .expect(204)
    expect(await prisma.infoRead.count({ where: { itemId: item.id } })).toBe(1)
  })

  it('returns 404 when marking an item the customer cannot see', async () => {
    await prisma.customerWarehouse.create({
      data: { customerId: customerAId, warehouseId: warehouseAId },
    })
    const hidden = await createInfo({ title: 'Gudang B', warehouseId: warehouseBId })

    const response = await request(app)
      .post(`/api/info/${hidden.id}/read`)
      .set('Cookie', customerACookie)

    expect(response.status).toBe(404)
    expect(await prisma.infoRead.count()).toBe(0)
  })

  it('returns 404 for an item id that does not exist', async () => {
    const response = await request(app)
      .post(`/api/info/${crypto.randomUUID()}/read`)
      .set('Cookie', customerACookie)

    expect(response.status).toBe(404)
  })

  it('refuses staff on the customer read route', async () => {
    const item = await createInfo({ title: 'Dock 3 perbaikan' })

    const response = await request(app)
      .post(`/api/info/${item.id}/read`)
      .set('Cookie', adminCookie)

    expect(response.status).toBe(403)
  })
})

describe('admin /api/info/items', () => {
  it('lists every item with steps and warehouse name', async () => {
    await createInfo({
      kind: 'GUIDE',
      title: 'Cara mengisi tiket',
      warehouseId: warehouseAId,
      steps: [{ title: 'Kedua' }, { title: 'Pertama' }],
    })

    const response = await request(app).get('/api/info/items').set('Cookie', adminCookie)

    expect(response.status).toBe(200)
    const item = response.body.data[0]
    expect(item.title).toBe('Cara mengisi tiket')
    expect(item.warehouseName).toBe('Gudang Tes')
    expect(item.steps.map((step: { title: string }) => step.title)).toEqual(['Kedua', 'Pertama'])
  })

  it('rejects a customer writing an item', async () => {
    const response = await request(app)
      .post('/api/info/items')
      .set('Cookie', customerACookie)
      .send({ kind: 'ANNOUNCEMENT', title: 'x', body: 'y' })

    expect(response.status).toBe(403)
    expect(await prisma.infoItem.count()).toBe(0)
  })

  it('creates an announcement and records the author from the session', async () => {
    const response = await request(app)
      .post('/api/info/items')
      .set('Cookie', adminCookie)
      .send({
        kind: 'ANNOUNCEMENT',
        title: 'Dock 3 perbaikan',
        body: 'Gunakan dock 2.',
        warehouseId: warehouseAId,
        isPinned: true,
      })

    expect(response.status).toBe(201)
    const item = await prisma.infoItem.findUniqueOrThrow({ where: { id: response.body.data.id } })
    expect(item).toMatchObject({
      kind: 'ANNOUNCEMENT',
      title: 'Dock 3 perbaikan',
      warehouseId: warehouseAId,
      isPinned: true,
      createdById: adminId,
    })
  })

  it('rejects an http video link', async () => {
    const response = await request(app)
      .post('/api/info/items')
      .set('Cookie', adminCookie)
      .send({
        kind: 'GUIDE',
        title: 'Cara pakai',
        body: '',
        steps: [{ body: 'Langkah', videoUrl: 'http://x' }],
      })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('INFO_VIDEO_INVALID')
    expect(await prisma.infoItem.count()).toBe(0)
  })

  it('rejects an image that was not uploaded through the info upload', async () => {
    const response = await request(app)
      .post('/api/info/items')
      .set('Cookie', adminCookie)
      .send({
        kind: 'GUIDE',
        title: 'Cara pakai',
        steps: [{ body: 'Langkah', imageUrl: '/api/uploads/app-logo-1a2b3c.png' }],
      })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('INFO_IMAGE_INVALID')
  })

  it('requires a body on an announcement and no steps on a non-guide', async () => {
    const emptyBody = await request(app)
      .post('/api/info/items')
      .set('Cookie', adminCookie)
      .send({ kind: 'ANNOUNCEMENT', title: 'Judul saja', body: '   ' })

    const withSteps = await request(app)
      .post('/api/info/items')
      .set('Cookie', adminCookie)
      .send({ kind: 'HOURS', title: 'Jam kantor', body: 'Senin-Jumat', steps: [{ body: 'x' }] })

    expect(emptyBody.status).toBe(400)
    expect(emptyBody.body.error.code).toBe('VALIDATION_ERROR')
    expect(withSteps.status).toBe(400)
    expect(withSteps.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('requires either a body or a step on a guide, and a real step', async () => {
    const blankGuide = await request(app)
      .post('/api/info/items')
      .set('Cookie', adminCookie)
      .send({ kind: 'GUIDE', title: 'Panduan kosong', body: '' })

    const blankStep = await request(app)
      .post('/api/info/items')
      .set('Cookie', adminCookie)
      .send({ kind: 'GUIDE', title: 'Panduan', body: '', steps: [{ title: '  ' }] })

    expect(blankGuide.status).toBe(400)
    expect(blankStep.status).toBe(400)
  })

  it('rejects an expiry before publication and an unknown warehouse', async () => {
    const expired = await request(app)
      .post('/api/info/items')
      .set('Cookie', adminCookie)
      .send({
        kind: 'ANNOUNCEMENT',
        title: 'Terbalik',
        body: 'Isi',
        publishedAt: '2026-12-10T00:00:00.000Z',
        expiresAt: '2026-12-09T00:00:00.000Z',
      })

    const unknownWarehouse = await request(app)
      .post('/api/info/items')
      .set('Cookie', adminCookie)
      .send({ kind: 'ANNOUNCEMENT', title: 'Gudang hantu', body: 'Isi', warehouseId: 9999 })

    expect(expired.status).toBe(400)
    expect(unknownWarehouse.status).toBe(404)
  })

  it('replaces steps wholesale on update', async () => {
    const created = await request(app)
      .post('/api/info/items')
      .set('Cookie', adminCookie)
      .send({
        kind: 'GUIDE',
        title: 'Cara mengisi tiket',
        steps: [{ title: 'Buka aplikasi' }, { title: 'Pilih jadwal' }],
      })
    expect(created.status).toBe(201)

    const updated = await request(app)
      .patch(`/api/info/items/${created.body.data.id}`)
      .set('Cookie', adminCookie)
      .send({ steps: [{ title: 'Satu langkah baru' }] })

    expect(updated.status).toBe(200)
    const steps = await prisma.infoStep.findMany({
      where: { itemId: created.body.data.id },
      orderBy: { sortOrder: 'asc' },
    })
    expect(steps.map((step) => step.title)).toEqual(['Satu langkah baru'])
    expect(updated.body.data.steps).toHaveLength(1)
  })

  it('returns 404 on update and delete of a missing item, then deletes', async () => {
    const missing = await request(app)
      .patch('/api/info/items/00000000-0000-4000-8000-000000000000')
      .set('Cookie', adminCookie)
      .send({ title: 'Tidak ada' })
    expect(missing.status).toBe(404)

    const item = await createInfo({ title: 'Hapus aku' })
    await request(app)
      .delete(`/api/info/items/${item.id}`)
      .set('Cookie', adminCookie)
      .expect(204)
    expect(await prisma.infoItem.count()).toBe(0)

    await request(app)
      .delete(`/api/info/items/${item.id}`)
      .set('Cookie', adminCookie)
      .expect(404)
  })
})

/*
 * Gambar langkah panduan diunggah lewat rute sendiri, lalu dirujuk dari
 * `info_steps.image_url`. Rute dan job pembersih harus sepakat: folder yang
 * sama tidak boleh menganggap gambar panduan sebagai berkas yatim.
 */

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00])

/** URL unggahan yang dikembalikan rute, disimpan supaya berkasnya dibersihkan. */
function rememberUrl(url: string): string {
  const name = url.slice(`${UPLOAD_PATH}/`.length)
  createdFiles.push(join(uploadsDir(), name))
  return url
}

describe('PUT /api/uploads/info', () => {
  it('stores a PNG for an admin and returns a URL the validator accepts', async () => {
    const response = await request(app)
      .put('/api/uploads/info')
      .set('Cookie', adminCookie)
      .set('Content-Type', 'application/octet-stream')
      .send(PNG)

    expect(response.status).toBe(200)
    const url = response.body.data.url as string
    expect(url).toMatch(/^\/api\/uploads\/info-[A-Za-z0-9-]+\.png$/)
    expect(existsSync(join(uploadsDir(), url.slice(`${UPLOAD_PATH}/`.length)))).toBe(true)

    // URL hasil rute ini lolos validasi simpan: buktinya bisa dirujuk dari langkah.
    const saved = await request(app)
      .post('/api/info/items')
      .set('Cookie', adminCookie)
      .send({
        kind: 'GUIDE',
        title: 'Cara mengisi tiket',
        steps: [{ title: 'Buka aplikasi', imageUrl: rememberUrl(url) }],
      })
    expect(saved.status).toBe(201)
  })

  it('refuses a customer and a file that is not PNG or JPEG', async () => {
    const asCustomer = await request(app)
      .put('/api/uploads/info')
      .set('Cookie', customerACookie)
      .set('Content-Type', 'application/octet-stream')
      .send(PNG)

    const text = await request(app)
      .put('/api/uploads/info')
      .set('Cookie', adminCookie)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('bukan gambar'))

    expect(asCustomer.status).toBe(403)
    expect(text.status).toBe(400)
    expect(text.body.error.code).toBe('UPLOAD_TYPE')
  })
})

describe('pembersihan berkas gambar panduan', () => {
  it('keeps an info step image and removes an unreferenced one', async () => {
    const used = await writeOldUpload('info-dipakai.png')
    const orphan = await writeOldUpload('info-yatim.png')

    await createInfo({
      kind: 'GUIDE',
      title: 'Cara mengisi tiket',
      steps: [{ title: 'Buka aplikasi', imageUrl: `${UPLOAD_PATH}/info-dipakai.png` }],
    })

    const removed = await pruneOrphanUploads()

    // Tanpa `info_steps.image_url` di daftar rujukan, job harian akan
    // menghapus gambar panduan dalam 24 jam sementara URL-nya tetap disajikan.
    expect(removed).not.toContain('info-dipakai.png')
    expect(existsSync(used)).toBe(true)
    expect(removed).toContain('info-yatim.png')
    expect(existsSync(orphan)).toBe(false)
  })
})
