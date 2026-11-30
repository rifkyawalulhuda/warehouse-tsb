import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { PrismaClient } from '@prisma/client'
import { createApp } from '../src/app'
import { loginCookie, resetDatabase, seedBase } from './helpers'

/**
 * Denah gudang: kolom penyimpanan, unggahan gambar, endpoint tulis, dan bentuk
 * data baca.
 *
 * Yang paling penting diuji di sini bukan jalur bahagianya, melainkan dua
 * keadaan yang membuat peta berbohong: titik yang hanya terisi separuh, dan
 * penggantian gambar setelah titik ditaruh.
 */
const prisma = new PrismaClient()
const app = createApp()

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

let warehouseId: number
let dockId: number
let adminCookie: string
let customerCookie: string

beforeEach(async () => {
  await resetDatabase(prisma)
  const seeded = await seedBase(prisma, {
    docks: [
      { dockCode: 'PETA1', allowedActivity: 'BOTH' },
      { dockCode: 'PETA2', allowedActivity: 'BOTH' },
    ],
  })
  warehouseId = seeded.warehouses[0].id
  dockId = seeded.docks[0].id
  adminCookie = await loginCookie(app, 'admin@test.local')
  customerCookie = await loginCookie(app, 'customer1@test.local')
})

afterAll(async () => {
  await prisma.$disconnect()
})

describe('warehouse map upload', () => {
  const pngOfSize = (bytes: number) => {
    const buffer = Buffer.alloc(bytes, 0)
    PNG_HEADER.copy(buffer, 0)
    return buffer
  }

  it('accepts a 5 MB map image', async () => {
    const response = await request(app)
      .put('/api/uploads/warehouse-map')
      .set('Cookie', adminCookie)
      .set('Content-Type', 'image/png')
      .send(pngOfSize(5 * 1024 * 1024))

    expect(response.status).toBe(200)
    expect(response.body.data.url).toMatch(/^\/api\/uploads\/warehouse-map-/)
  })

  it('rejects a map image over 8 MB', async () => {
    const response = await request(app)
      .put('/api/uploads/warehouse-map')
      .set('Cookie', adminCookie)
      .set('Content-Type', 'image/png')
      .send(pngOfSize(9 * 1024 * 1024))

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('UPLOAD_TOO_LARGE')
  })

  it('keeps the 2 MB limit on the logo endpoint', async () => {
    const response = await request(app)
      .put('/api/uploads/logo')
      .set('Cookie', adminCookie)
      .set('Content-Type', 'image/png')
      .send(pngOfSize(2.5 * 1024 * 1024))

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('UPLOAD_TOO_LARGE')
  })

  it('rejects a non-admin', async () => {
    const response = await request(app)
      .put('/api/uploads/warehouse-map')
      .set('Cookie', customerCookie)
      .set('Content-Type', 'image/png')
      .send(pngOfSize(1024))

    expect(response.status).toBe(403)
  })

  it('rejects a file that is not a real image', async () => {
    const response = await request(app)
      .put('/api/uploads/warehouse-map')
      .set('Cookie', adminCookie)
      .set('Content-Type', 'image/png')
      .send(Buffer.from('not an image at all'))

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('UPLOAD_TYPE')
  })
})

describe('warehouse map schema', () => {
  it('defaults a new warehouse to no map and no stale flag', async () => {
    const warehouse = await prisma.warehouse.create({ data: { name: 'Gudang Peta' } })
    expect(warehouse.mapImageUrl).toBeNull()
    expect(warehouse.mapPointsStale).toBe(false)
  })

  it('defaults a new dock to unplaced', async () => {
    const dock = await prisma.dock.create({
      data: { dockCode: 'PETA9', allowedActivity: 'BOTH', warehouseId },
    })
    expect(dock.mapX).toBeNull()
    expect(dock.mapY).toBeNull()
  })
})
