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
let customerId: string
let createdById: string
let truckTypeId: number

beforeEach(async () => {
  await resetDatabase(prisma)
  const seeded = await seedBase(prisma, {
    docks: [
      { dockCode: 'PETA1', allowedActivity: 'BOTH' },
      { dockCode: 'PETA2', allowedActivity: 'BOTH' },
    ],
  })
  warehouseId = seeded.warehouses[0]!.id
  dockId = seeded.docks[0]!.id
  customerId = seeded.customerA.id
  createdById = seeded.customer.id
  truckTypeId = seeded.truckTypes[0]!.id
  adminCookie = await loginCookie(app, 'admin@test.local')
  customerCookie = await loginCookie(app, 'customer1@test.local')
})

/**
 * Booking langsung di database, bukan lewat API: yang diuji di sini adalah
 * bentuk data baca denah, bukan alur pemesanan (sudah ditutup flow-e2e).
 */
function createBooking(options: { qrToken: string; assignedDockId: number | null }) {
  const start = new Date('2026-12-01T01:00:00.000Z')
  return prisma.booking.create({
    data: {
      bookingCode: `PETA-${options.qrToken.slice(-4).toUpperCase()}`,
      qrToken: options.qrToken,
      customerId,
      createdById,
      activityType: 'LOADING',
      truckTypeId,
      bookingDate: new Date('2026-12-01T00:00:00.000Z'),
      startTime: start,
      endTime: new Date(start.getTime() + 60 * 60 * 1000),
      referenceDocNo: 'DO-PETA',
      licensePlate: 'B 1 PETA',
      driverName: 'Supir Peta',
      blocksLocked: 2,
      blockStarts: [540, 570],
      status: options.assignedDockId ? 'DOCK_ASSIGNED' : 'CHECKED_IN_ON_TIME',
      approvalStatus: 'NOT_REQUIRED',
      assignedDockId: options.assignedDockId,
    },
  })
}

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

describe('PATCH /master/warehouses/:id/map', () => {
  const placePoint = (id: number, x: number, y: number) =>
    request(app)
      .patch(`/api/master/docks/${id}/map-point`)
      .set('Cookie', adminCookie)
      .send({ x, y })

  it('stores the image and leaves the stale flag down when no point exists', async () => {
    const res = await request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: '/api/uploads/warehouse-map-1-aaaa.png' })
    expect(res.status).toBe(200)
    expect(res.body.data.mapImageUrl).toBe('/api/uploads/warehouse-map-1-aaaa.png')
    expect(res.body.data.mapPointsStale).toBe(false)
  })

  it('raises the stale flag when replacing an image that already has points', async () => {
    await request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: '/api/uploads/warehouse-map-1-aaaa.png' })
    await placePoint(dockId, 0.5, 0.5)

    const res = await request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: '/api/uploads/warehouse-map-2-bbbb.png' })
    expect(res.body.data.mapPointsStale).toBe(true)
  })

  it('does not raise the flag when the same URL is sent again', async () => {
    await request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: '/api/uploads/warehouse-map-1-aaaa.png' })
    await placePoint(dockId, 0.5, 0.5)

    const res = await request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: '/api/uploads/warehouse-map-1-aaaa.png' })
    expect(res.body.data.mapPointsStale).toBe(false)
  })

  it('rejects a URL that is not one of our uploads', async () => {
    const res = await request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: 'https://evil.example/x.png' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_IMAGE_INVALID')
  })

  it('clears the image and the stale flag when set to null', async () => {
    const res = await request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: null })
    expect(res.status).toBe(200)
    expect(res.body.data.mapImageUrl).toBeNull()
    expect(res.body.data.mapPointsStale).toBe(false)
  })

  it('404s on a warehouse that does not exist', async () => {
    const res = await request(app)
      .patch('/api/master/warehouses/99999/map')
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: null })
    expect(res.status).toBe(404)
  })
})

describe('PATCH /master/warehouses/:id/map-verified', () => {
  it('clears the stale flag', async () => {
    await prisma.warehouse.update({ where: { id: warehouseId }, data: { mapPointsStale: true } })
    const res = await request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map-verified`)
      .set('Cookie', adminCookie)
      .send({})
    expect(res.status).toBe(200)
    expect(res.body.data.mapPointsStale).toBe(false)
  })

  it('404s on a warehouse that does not exist', async () => {
    const res = await request(app)
      .patch('/api/master/warehouses/99999/map-verified')
      .set('Cookie', adminCookie)
      .send({})
    expect(res.status).toBe(404)
  })
})

describe('PATCH /master/docks/:id/map-point', () => {
  it('stores a normalized point', async () => {
    const res = await request(app)
      .patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie)
      .send({ x: 0.25, y: 0.75 })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ mapX: 0.25, mapY: 0.75 })
  })

  it('keeps a point exactly on the edge', async () => {
    const res = await request(app)
      .patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie)
      .send({ x: 0, y: 1 })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ mapX: 0, mapY: 1 })
  })

  it('clears the point with null', async () => {
    await request(app)
      .patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie)
      .send({ x: 0.5, y: 0.5 })
    const res = await request(app)
      .patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie)
      .send({ x: null, y: null })
    expect(res.body.data).toMatchObject({ mapX: null, mapY: null })
  })

  it('rejects a coordinate outside 0..1', async () => {
    const res = await request(app)
      .patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie)
      .send({ x: 1.5, y: 0.5 })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_POINT_INVALID')
  })

  it('rejects a half-specified point', async () => {
    const res = await request(app)
      .patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie)
      .send({ x: 0.5, y: null })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_POINT_INVALID')
  })

  it('rejects a non-admin', async () => {
    const res = await request(app)
      .patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', customerCookie)
      .send({ x: 0.5, y: 0.5 })
    expect(res.status).toBe(403)
  })
})

describe('GET /master/warehouses/:id/map', () => {
  const setMap = (url: string | null) =>
    request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: url })

  it('lists every dock of the warehouse with its point', async () => {
    await setMap('/api/uploads/warehouse-map-1-aaaa.png')
    await request(app)
      .patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie)
      .send({ x: 0.5, y: 0.5 })

    const res = await request(app)
      .get(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
    expect(res.status).toBe(200)
    expect(res.body.data.mapImageUrl).toBe('/api/uploads/warehouse-map-1-aaaa.png')
    const placed = res.body.data.docks.find((d: { id: number }) => d.id === dockId)
    expect(placed).toMatchObject({ mapX: 0.5, mapY: 0.5 })
  })

  it('includes docks that are not placed yet, with null coordinates', async () => {
    await setMap('/api/uploads/warehouse-map-1-aaaa.png')

    const res = await request(app)
      .get(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
    expect(res.body.data.docks).toHaveLength(2)
    expect(res.body.data.docks[0]).toMatchObject({ mapX: null, mapY: null })
  })

  it('404s on a warehouse that does not exist', async () => {
    const res = await request(app).get('/api/master/warehouses/99999/map').set('Cookie', adminCookie)
    expect(res.status).toBe(404)
  })
})

describe('ticket map payload', () => {
  const setMap = (url: string | null) =>
    request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: url })

  const placeDock = (id: number, x: number, y: number) =>
    request(app)
      .patch(`/api/master/docks/${id}/map-point`)
      .set('Cookie', adminCookie)
      .send({ x, y })

  it('includes the map and the assigned dock point once a dock is assigned', async () => {
    await setMap('/api/uploads/warehouse-map-1-aaaa.png')
    await placeDock(dockId, 0.5, 0.5)
    const booking = await createBooking({ qrToken: 'peta-token-assigned', assignedDockId: dockId })

    const res = await request(app).get(`/api/tickets/${booking.qrToken}`)
    expect(res.status).toBe(200)
    expect(res.body.data.warehouseMap).toMatchObject({
      mapImageUrl: '/api/uploads/warehouse-map-1-aaaa.png',
      dockMapPoint: { x: 0.5, y: 0.5 },
    })
    expect(res.body.data.warehouseMap.docks).toContainEqual({ dockCode: 'PETA1', x: 0.5, y: 0.5 })
  })

  it('sends null when the warehouse has no map', async () => {
    await placeDock(dockId, 0.5, 0.5)
    const booking = await createBooking({ qrToken: 'peta-token-nomap', assignedDockId: dockId })

    const res = await request(app).get(`/api/tickets/${booking.qrToken}`)
    expect(res.body.data.warehouseMap).toBeNull()
  })

  it('sends null when the assigned dock has no point', async () => {
    await setMap('/api/uploads/warehouse-map-1-aaaa.png')
    const booking = await createBooking({ qrToken: 'peta-token-nopoint', assignedDockId: dockId })

    const res = await request(app).get(`/api/tickets/${booking.qrToken}`)
    expect(res.body.data.warehouseMap).toBeNull()
  })

  it('sends null when no dock is assigned yet', async () => {
    await setMap('/api/uploads/warehouse-map-1-aaaa.png')
    await placeDock(dockId, 0.5, 0.5)
    const booking = await createBooking({ qrToken: 'peta-token-nodock', assignedDockId: null })

    const res = await request(app).get(`/api/tickets/${booking.qrToken}`)
    expect(res.body.data.warehouseMap).toBeNull()
  })
})

describe('GET /bookings/:id/map', () => {
  const setMap = (url: string | null) =>
    request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: url })

  it('returns the map for the owning customer', async () => {
    await setMap('/api/uploads/warehouse-map-1-aaaa.png')
    await request(app)
      .patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie)
      .send({ x: 0.25, y: 0.75 })
    const booking = await createBooking({ qrToken: 'peta-token-owner', assignedDockId: dockId })

    const res = await request(app)
      .get(`/api/bookings/${booking.id}/map`)
      .set('Cookie', customerCookie)
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ dockMapPoint: { x: 0.25, y: 0.75 } })
  })

  it('hides another customer booking behind a 404', async () => {
    await setMap('/api/uploads/warehouse-map-1-aaaa.png')
    const booking = await createBooking({ qrToken: 'peta-token-other', assignedDockId: dockId })

    const otherCookie = await loginCookie(app, 'customer2@test.local')
    const res = await request(app)
      .get(`/api/bookings/${booking.id}/map`)
      .set('Cookie', otherCookie)
    expect(res.status).toBe(404)
  })

  it('returns null before a dock is assigned', async () => {
    await setMap('/api/uploads/warehouse-map-1-aaaa.png')
    const booking = await createBooking({ qrToken: 'peta-token-unassigned', assignedDockId: null })

    const res = await request(app)
      .get(`/api/bookings/${booking.id}/map`)
      .set('Cookie', customerCookie)
    expect(res.status).toBe(200)
    expect(res.body.data).toBeNull()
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
