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

  /**
   * Denah + seluruh dock adalah payload editor Admin. Customer mengenal denah
   * lewat `/api/map/:warehouseId` yang memeriksa aturan gudangnya, jadi id di
   * path di sini tidak boleh menjadi cara membaca gudang lain.
   */
  it('menolak customer membaca denah dan dock sebuah gudang', async () => {
    await setMap('/api/uploads/warehouse-map-1-aaaa.png')

    const res = await request(app)
      .get(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', customerCookie)

    expect(res.status).toBe(403)
    expect(res.body.data).toBeUndefined()
    expect(JSON.stringify(res.body)).not.toContain('warehouse-map-1-aaaa.png')
  })

  it('menolak customer pada id gudang mana pun, bukan hanya gudang lain', async () => {
    for (const id of [warehouseId, 99999]) {
      const res = await request(app).get(`/api/master/warehouses/${id}/map`).set('Cookie', customerCookie)
      expect(res.status).toBe(403)
    }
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

describe('PATCH /master/warehouses/:id/map-annotations', () => {
  const save = (annotations: unknown) =>
    request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map-annotations`)
      .set('Cookie', adminCookie)
      .send({ annotations })

  const zone = {
    type: 'zone',
    id: 'z1',
    kind: 'UNLOADING',
    x: 0.1,
    y: 0.2,
    w: 0.3,
    h: 0.25,
  }
  const text = { type: 'text', id: 't1', x: 0.5, y: 0.5, text: 'Pintu Masuk', size: 'md' }

  it('stores zones and text, and returns them from the editor', async () => {
    const saved = await save([zone, text])
    expect(saved.status).toBe(200)
    expect(saved.body.data.mapAnnotations).toHaveLength(2)

    const res = await request(app)
      .get(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
    expect(res.body.data.mapAnnotations).toMatchObject([zone, text])
  })

  it('rejects an unknown zone kind', async () => {
    const res = await save([{ ...zone, kind: 'DOCK' }])
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_ANNOTATION_INVALID')
  })

  it('stores the palette color Admin picked for a zone', async () => {
    const colored = { ...zone, color: 'red' }
    const res = await save([colored])
    expect(res.status).toBe(200)
    expect(res.body.data.mapAnnotations).toMatchObject([colored])
  })

  it('rejects a color outside the palette', async () => {
    const res = await save([{ ...zone, color: '#ff0000' }])
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_ANNOTATION_INVALID')
  })

  it('rejects a coordinate outside the image', async () => {
    const res = await save([{ ...zone, x: 1.4 }])
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_ANNOTATION_INVALID')
  })

  it('rejects an empty text label', async () => {
    const res = await save([{ ...text, text: '   ' }])
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_ANNOTATION_INVALID')
  })

  it('keeps only the first element when ids repeat', async () => {
    const res = await save([zone, { ...text, id: 'z1' }])
    expect(res.status).toBe(200)
    expect(res.body.data.mapAnnotations).toHaveLength(1)
    expect(res.body.data.mapAnnotations[0].type).toBe('zone')
  })

  it('clamps a zone that hangs over the edge instead of rejecting it', async () => {
    const res = await save([{ ...zone, x: 0.99, y: 0.5, w: 0.5, h: 0.5 }])
    expect(res.status).toBe(200)
    const [saved] = res.body.data.mapAnnotations
    expect(saved.x).toBeCloseTo(0.98)
    expect(saved.w).toBeCloseTo(0.02)
    expect(saved.h).toBeCloseTo(0.5)
  })

  it('rejects more than 60 elements', async () => {
    const many = Array.from({ length: 61 }, (_, index) => ({ ...text, id: `t${index}` }))
    const res = await save(many)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_ANNOTATION_INVALID')
  })

  it('rejects a non-admin', async () => {
    const res = await request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map-annotations`)
      .set('Cookie', customerCookie)
      .send({ annotations: [zone] })
    expect(res.status).toBe(403)
  })

  it('404s on a warehouse that does not exist', async () => {
    const res = await request(app)
      .patch('/api/master/warehouses/9999/map-annotations')
      .set('Cookie', adminCookie)
      .send({ annotations: [] })
    expect(res.status).toBe(404)
  })

  it('rejects a body that is not a list', async () => {
    const res = await request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map-annotations`)
      .set('Cookie', adminCookie)
      .send({ annotations: { type: 'zone' } })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_ANNOTATION_INVALID')
  })

  it('carries the annotations to the ticket payload', async () => {
    await save([zone, text])
    await request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: '/api/uploads/warehouse-map-1-aaaa.png' })
    await request(app)
      .patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie)
      .send({ x: 0.5, y: 0.5 })

    const booking = await createBooking({ qrToken: 'peta-token-zones', assignedDockId: dockId })
    const res = await request(app).get(`/api/tickets/${booking.qrToken}`)
    expect(res.body.data.warehouseMap.annotations).toMatchObject([zone, text])
  })

  it('drops an element the reader cannot parse instead of failing the whole map', async () => {
    await prisma.warehouse.update({
      where: { id: warehouseId },
      data: { mapAnnotations: [zone, { type: 'zone', id: 'broken' }, text] },
    })

    const res = await request(app)
      .get(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
    expect(res.body.data.mapAnnotations).toMatchObject([zone, text])
  })
})

describe('warehouse map schema', () => {
  it('defaults a new warehouse to no map and no stale flag', async () => {
    const warehouse = await prisma.warehouse.create({ data: { name: 'Gudang Peta' } })
    expect(warehouse.mapImageUrl).toBeNull()
    expect(warehouse.mapPointsStale).toBe(false)
    expect(warehouse.mapAnnotations).toEqual([])
  })

  it('defaults a new dock to unplaced', async () => {
    const dock = await prisma.dock.create({
      data: { dockCode: 'PETA9', allowedActivity: 'BOTH', warehouseId },
    })
    expect(dock.mapX).toBeNull()
    expect(dock.mapY).toBeNull()
  })
})

/**
 * Ukuran pin dock.
 *
 * Satu angka per gudang, dipakai editor, tiket, dan denah langsung. Yang diuji:
 * nilai tersimpan apa adanya, ditolak bila di luar batas, dan benar-benar ikut
 * sampai ke payload pembaca — bukan hanya tersimpan di database.
 */
describe('dock pin scale', () => {
  // Fungsi, bukan konstanta: `warehouseId` baru diisi di `beforeAll`, dan
  // nilai yang dihitung saat describe dievaluasi akan berisi `undefined`.
  const pinScalePath = () => `/api/master/warehouses/${warehouseId}/map-pin-scale`

  beforeEach(async () => {
    await prisma.warehouse.update({ where: { id: warehouseId }, data: { mapPinScale: 100 } })
  })

  it('defaults a new warehouse to 100 percent', async () => {
    const warehouse = await prisma.warehouse.create({ data: { name: 'Gudang Skala' } })
    expect(warehouse.mapPinScale).toBe(100)
  })

  it('stores the scale and returns it from the editor payload', async () => {
    const saved = await request(app).patch(pinScalePath()).set('Cookie', adminCookie).send({ scale: 150 })
    expect(saved.status).toBe(200)
    expect(saved.body.data.mapPinScale).toBe(150)

    const read = await request(app)
      .get(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
    expect(read.body.data.mapPinScale).toBe(150)
  })

  it.each([49, 251, -10, 1000])('rejects %i as out of range', async (scale) => {
    const res = await request(app).patch(pinScalePath()).set('Cookie', adminCookie).send({ scale })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_PIN_SCALE_INVALID')

    const warehouse = await prisma.warehouse.findUnique({ where: { id: warehouseId } })
    expect(warehouse?.mapPinScale).toBe(100)
  })

  it('rejects a non-integer scale', async () => {
    const res = await request(app).patch(pinScalePath()).set('Cookie', adminCookie).send({ scale: 120.5 })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('MAP_PIN_SCALE_INVALID')
  })

  it('accepts both ends of the range', async () => {
    const low = await request(app).patch(pinScalePath()).set('Cookie', adminCookie).send({ scale: 50 })
    expect(low.status).toBe(200)
    const high = await request(app).patch(pinScalePath()).set('Cookie', adminCookie).send({ scale: 250 })
    expect(high.status).toBe(200)
    expect(high.body.data.mapPinScale).toBe(250)
  })

  it('refuses a customer', async () => {
    const res = await request(app).patch(pinScalePath()).set('Cookie', customerCookie).send({ scale: 150 })
    expect(res.status).toBe(403)
  })

  it('carries the scale to the ticket payload', async () => {
    await request(app).patch(pinScalePath()).set('Cookie', adminCookie).send({ scale: 175 })
    await request(app)
      .patch(`/api/master/warehouses/${warehouseId}/map`)
      .set('Cookie', adminCookie)
      .send({ mapImageUrl: '/api/uploads/warehouse-map-scale-1.png' })
    await request(app)
      .patch(`/api/master/docks/${dockId}/map-point`)
      .set('Cookie', adminCookie)
      .send({ x: 0.4, y: 0.6 })

    const booking = await createBooking({ qrToken: 'peta-token-scale', assignedDockId: dockId })
    const res = await request(app).get(`/api/tickets/${booking.qrToken}`)
    expect(res.body.data.warehouseMap.pinScale).toBe(175)
  })

  it('carries the scale to the live staff map', async () => {
    await request(app).patch(pinScalePath()).set('Cookie', adminCookie).send({ scale: 125 })

    const res = await request(app).get(`/api/map/ops/${warehouseId}`).set('Cookie', adminCookie)
    expect(res.body.data.pinScale).toBe(125)
  })
})
