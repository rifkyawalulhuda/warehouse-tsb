import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { PrismaClient } from '@prisma/client'
import { createApp } from '../src/app'
import { loginCookie, resetDatabase, seedBase } from './helpers'

/**
 * Denah hidup: bentuk data baca untuk Admin dan Customer.
 *
 * Yang paling penting diuji di sini bukan jalur bahagianya, melainkan dua
 * hal yang membuat peta berbohong atau membocorkan data:
 *
 * 1. Status dock harus datang dari booking, bukan dari cache
 *    `docks.current_status` yang dipelihara manual di empat tempat.
 * 2. Payload customer tidak boleh membawa identitas truk customer lain.
 */
const prisma = new PrismaClient()
const app = createApp()

let warehouseId: number
let dockAId: number
let customerAId: string
let customerBId: string
let createdById: string
let truckTypeId: number
let adminCookie: string
let checkerCookie: string
let customerACookie: string

beforeEach(async () => {
  await resetDatabase(prisma)
  const seeded = await seedBase(prisma, {
    warehouses: ['Gudang Timur'],
    docks: [
      { dockCode: 'A1', allowedActivity: 'BOTH' },
      { dockCode: 'A2', allowedActivity: 'BOTH' },
      { dockCode: 'B1', allowedActivity: 'BOTH', warehouseName: 'Gudang Timur' },
    ],
  })

  warehouseId = seeded.warehouses[0]!.id
  dockAId = seeded.docks[0]!.id
  customerAId = seeded.customerA.id
  customerBId = seeded.customerB.id
  createdById = seeded.customer.id
  truckTypeId = seeded.truckTypes[0]!.id

  adminCookie = await loginCookie(app, 'admin@test.local')
  checkerCookie = await loginCookie(app, 'checker@test.local')
  customerACookie = await loginCookie(app, 'customer1@test.local')

  await prisma.warehouse.update({
    where: { id: warehouseId },
    data: {
      mapImageUrl: '/api/uploads/warehouse-map-test.png',
      mapPointsStale: false,
    },
  })

  await prisma.dock.update({
    where: { id: dockAId },
    data: { mapX: 0.25, mapY: 0.4, areaName: 'Area Utara' },
  })
})

function createBooking(options: {
  qrToken: string
  customerId: string
  assignedDockId: number | null
  status?: 'DOCK_ASSIGNED' | 'IN_PROGRESS' | 'CHECKED_IN_ON_TIME'
}) {
  const start = new Date('2026-12-01T01:00:00.000Z')
  return prisma.booking.create({
    data: {
      bookingCode: `PETA-${options.qrToken.slice(-4).toUpperCase()}`,
      qrToken: options.qrToken,
      customerId: options.customerId,
      createdById,
      activityType: 'LOADING',
      truckTypeId,
      bookingDate: new Date('2026-12-01T00:00:00.000Z'),
      startTime: start,
      endTime: new Date(start.getTime() + 60 * 60 * 1000),
      referenceDocNo: 'DO-PETA',
      licensePlate: 'B 1 PETA',
      driverName: 'Supir Peta',
      driverPhone: '081200000001',
      blocksLocked: 2,
      blockStarts: [540, 570],
      status: options.status ?? (options.assignedDockId ? 'DOCK_ASSIGNED' : 'CHECKED_IN_ON_TIME'),
      approvalStatus: 'NOT_REQUIRED',
      assignedDockId: options.assignedDockId,
    },
  })
}

afterAll(async () => {
  await prisma.$disconnect()
})

describe('GET /api/map/ops/:warehouseId', () => {
  it('gives Admin the truck detail for an occupied dock', async () => {
    const booking = await createBooking({
      qrToken: 'tok-ops-admin-01',
      customerId: customerAId,
      assignedDockId: dockAId,
    })

    const response = await request(app)
      .get(`/api/map/ops/${warehouseId}`)
      .set('Cookie', adminCookie)

    expect(response.status).toBe(200)
    const dock = response.body.data.docks.find((item: { dockCode: string }) => item.dockCode === 'A1')
    expect(dock.state).toBe('OCCUPIED')
    expect(dock.booking).toMatchObject({
      licensePlate: 'B 1 PETA',
      driverName: 'Supir Peta',
      customerName: 'PT Alpha Logistik',
      activityType: 'LOADING',
      status: 'DOCK_ASSIGNED',
    })
    expect(dock.booking.bookingCode).toBe(booking.bookingCode)
  })

  it('derives OCCUPIED from the booking even when the dock cache says AVAILABLE', async () => {
    // Cache `docks.current_status` sengaja dibuat basi: inilah keadaan yang
    // dulu membuat peta menunjuk dock kosong padahal truknya masih di sana.
    await prisma.dock.update({ where: { id: dockAId }, data: { currentStatus: 'AVAILABLE' } })
    await createBooking({
      qrToken: 'tok-ops-stale-01',
      customerId: customerAId,
      assignedDockId: dockAId,
      status: 'IN_PROGRESS',
    })

    const response = await request(app)
      .get(`/api/map/ops/${warehouseId}`)
      .set('Cookie', adminCookie)

    const dock = response.body.data.docks.find((item: { dockCode: string }) => item.dockCode === 'A1')
    expect(dock.state).toBe('OCCUPIED')
  })

  it('keeps maintenance visible on a dock that is still serving a truck', async () => {
    await prisma.dock.update({ where: { id: dockAId }, data: { currentStatus: 'MAINTENANCE' } })
    await createBooking({ qrToken: 'tok-ops-maint-01', customerId: customerAId, assignedDockId: dockAId })

    const response = await request(app)
      .get(`/api/map/ops/${warehouseId}`)
      .set('Cookie', adminCookie)

    const dock = response.body.data.docks.find((item: { dockCode: string }) => item.dockCode === 'A1')
    expect(dock.state).toBe('OCCUPIED')
    expect(dock.maintenance).toBe(true)
  })

  it('reports docks without a point as null coordinates, not zero', async () => {
    const response = await request(app)
      .get(`/api/map/ops/${warehouseId}`)
      .set('Cookie', adminCookie)

    const dock = response.body.data.docks.find((item: { dockCode: string }) => item.dockCode === 'A2')
    expect(dock.x).toBeNull()
    expect(dock.y).toBeNull()
  })

  it('lets Checker read the ops map', async () => {
    const response = await request(app)
      .get(`/api/map/ops/${warehouseId}`)
      .set('Cookie', checkerCookie)

    expect(response.status).toBe(200)
  })

  it('refuses Customer on the ops map', async () => {
    const response = await request(app)
      .get(`/api/map/ops/${warehouseId}`)
      .set('Cookie', customerACookie)

    expect(response.status).toBe(403)
  })
})

describe('GET /api/map/:warehouseId', () => {
  it("marks the customer's own dock and keeps their booking code", async () => {
    const booking = await createBooking({
      qrToken: 'tok-cust-mine-01',
      customerId: customerAId,
      assignedDockId: dockAId,
    })

    const response = await request(app)
      .get(`/api/map/${warehouseId}`)
      .set('Cookie', customerACookie)

    expect(response.status).toBe(200)
    const dock = response.body.data.docks.find((item: { dockCode: string }) => item.dockCode === 'A1')
    expect(dock.mine).toBe(true)
    expect(dock.bookingCode).toBe(booking.bookingCode)
    expect(dock.state).toBe('OCCUPIED')
  })

  it("never leaks another customer's plate, driver, or company", async () => {
    await createBooking({ qrToken: 'tok-cust-other-1', customerId: customerBId, assignedDockId: dockAId })

    const response = await request(app)
      .get(`/api/map/${warehouseId}`)
      .set('Cookie', customerACookie)

    const dock = response.body.data.docks.find((item: { dockCode: string }) => item.dockCode === 'A1')
    expect(dock.mine).toBe(false)
    expect(dock.state).toBe('OCCUPIED')
    // Kode booking pun disembunyikan: itu penanda yang bisa dicocokkan dengan
    // tiket lain di layar gudang.
    expect(dock.bookingCode).toBeNull()
    expect(dock.status).toBeNull()
    expect(JSON.stringify(dock)).not.toContain('B 1 PETA')
    expect(JSON.stringify(dock)).not.toContain('Supir Peta')
    expect(JSON.stringify(dock)).not.toContain('CV Beta Niaga')
  })

  it('refuses a warehouse outside the customer rule', async () => {
    const seeded = await prisma.warehouse.findFirst({ where: { name: 'Gudang Timur' } })
    await prisma.customerWarehouse.create({
      data: { customerId: customerAId, warehouseId: warehouseId },
    })

    const response = await request(app)
      .get(`/api/map/${seeded!.id}`)
      .set('Cookie', customerACookie)

    expect(response.status).toBe(403)
  })

  it('allows every warehouse when the customer has no rule at all', async () => {
    const other = await prisma.warehouse.findFirst({ where: { name: 'Gudang Timur' } })

    const response = await request(app)
      .get(`/api/map/${other!.id}`)
      .set('Cookie', customerACookie)

    expect(response.status).toBe(200)
    expect(response.body.data.warehouse.name).toBe('Gudang Timur')
  })
})

describe('GET /api/map', () => {
  it('lists only the warehouses the customer may use', async () => {
    const other = await prisma.warehouse.findFirst({ where: { name: 'Gudang Timur' } })
    await prisma.customerWarehouse.create({
      data: { customerId: customerAId, warehouseId: warehouseId },
    })

    const response = await request(app).get('/api/map').set('Cookie', customerACookie)

    expect(response.status).toBe(200)
    const ids = response.body.data.map((item: { id: number }) => item.id)
    expect(ids).toEqual([warehouseId])
    expect(ids).not.toContain(other!.id)
  })

  it('lists every active warehouse when the customer has no rule', async () => {
    const response = await request(app).get('/api/map').set('Cookie', customerACookie)

    expect(response.status).toBe(200)
    expect(response.body.data.length).toBeGreaterThanOrEqual(2)
    expect(response.body.data[0]).toHaveProperty('hasMap')
  })

  it('refuses staff on the customer warehouse list', async () => {
    const response = await request(app).get('/api/map').set('Cookie', adminCookie)

    expect(response.status).toBe(403)
  })
})
