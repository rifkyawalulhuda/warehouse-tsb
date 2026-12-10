import type { Express } from 'express'
import request from 'supertest'
import bcrypt from 'bcryptjs'
import type { PrismaClient, ActivityType, Role } from '@prisma/client'
export const TEST_PASSWORD = 'Rahasia123!'

let cachedHash: string | null = null

export async function passwordHash(): Promise<string> {
  cachedHash ??= await bcrypt.hash(TEST_PASSWORD, 4)
  return cachedHash
}

/**
 * Membersihkan seluruh tabel. RESTART IDENTITY membuat id dock/jenis truk
 * deterministik antar tes, dan CASCADE menangani foreign key.
 */
export async function resetDatabase(prisma: PrismaClient) {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      user_dashboard_layouts,
      info_reads,
      info_steps,
      info_items,
      password_tokens,
      refresh_sessions,
      audit_logs,
      scan_attempts,
      booking_time_logs,
      bookings,
      slot_allocations,
      booking_day_sequences,
      docks,
      warehouses,
      truck_types,
      process_types,
      users,
      customers,
      warehouse_settings
    RESTART IDENTITY CASCADE
  `)
}

export type SeedOptions = {
  docks?: {
    dockCode: string
    allowedActivity: 'LOADING' | 'UNLOADING' | 'BOTH'
    areaName?: string | null
    /** Nama gudang tujuan dock; harus ada di `warehouses`. Bawaan: gudang utama. */
    warehouseName?: string
  }[]
  /**
   * Gudang tambahan selain gudang utama. Diperlukan tes yang membatasi area
   * customer: dua dock harus benar-benar berada di gudang berbeda.
   */
  warehouses?: string[]
  truckTypes?: { truckName: string; durationMinutes: number; blocksRequired: number }[]
  /** Master "Jenis Proses"; kosong berarti gudang belum punya jenis proses. */
  processTypes?: { name: string; durationMinutes: number; isActive?: boolean }[]
  operatingStartMinute?: number
  operatingEndMinute?: number
  slotUnitMinutes?: number
  gracePeriodMinutes?: number
  earlyArrivalLimitMinutes?: number
  bookingWindowDays?: number
}

export type SeededUser = {
  id: string
  email: string
  role: Role
  customerId: string | null
}

export type SeededCustomer = { id: string; name: string; code: string }

/**
 * Data minimum untuk menguji alur booking: satu setelan gudang, jenis truk,
 * dock, dan akun untuk tiap peran.
 *
 * Dua customer dengan perusahaan BERBEDA sengaja dibuat, karena kepemilikan
 * booking kini per-perusahaan — tes yang butuh "customer lain" harus benar-benar
 * berada di perusahaan lain.
 */
export async function seedBase(prisma: PrismaClient, options: SeedOptions = {}) {
  await prisma.warehouseSetting.create({
    data: {
      id: 1,
      warehouseName: 'Gudang Tes',
      operatingStartMinute: options.operatingStartMinute ?? 480,
      operatingEndMinute: options.operatingEndMinute ?? 1020,
      slotUnitMinutes: options.slotUnitMinutes ?? 30,
      gracePeriodMinutes: options.gracePeriodMinutes ?? 15,
      earlyArrivalLimitMinutes: options.earlyArrivalLimitMinutes ?? 60,
      bookingWindowDays: options.bookingWindowDays ?? 7,
    },
  })

  // Satu gudang, sama seperti pengaturan — dock selalu menunjuk ke sesuatu.
  const warehouse = await prisma.warehouse.create({
    data: { name: 'Gudang Tes' },
  })

  // Gudang tambahan untuk tes area dock; `warehouseId` dicari lewat nama.
  const extraWarehouses = await Promise.all(
    (options.warehouses ?? []).map((name) =>
      prisma.warehouse.create({ data: { name } })
    )
  )
  const warehouseIdByName = new Map<string, number>([
    [warehouse.name, warehouse.id],
    ...extraWarehouses.map((row) => [row.name, row.id] as [string, number]),
  ])

  const truckTypes = await Promise.all(
    (
      options.truckTypes ?? [
        { truckName: 'CDD Long', durationMinutes: 60, blocksRequired: 2 },
        { truckName: 'Tronton', durationMinutes: 90, blocksRequired: 3 },
      ]
    ).map((data) => prisma.truckType.create({ data }))
  )

  const processTypes = await Promise.all(
    (options.processTypes ?? []).map((data) =>
      prisma.processType.create({ data })
    )
  )

  const docks = await Promise.all(
    (options.docks ?? [{ dockCode: 'D1', allowedActivity: 'UNLOADING' as const }]).map(
      ({ warehouseName, ...data }) =>
        prisma.dock.create({
          data: {
            ...data,
            warehouseId:
              warehouseIdByName.get(warehouseName ?? warehouse.name) ??
              warehouse.id,
          },
        })
    )
  )

  const [customerA, customerB] = await Promise.all([
    prisma.customer.create({
      data: { code: 'CUST-001', name: 'PT Alpha Logistik' },
    }),
    prisma.customer.create({
      data: { code: 'CUST-002', name: 'CV Beta Niaga' },
    }),
  ])

  const hash = await passwordHash()
  const account = (name: string, email: string, role: Role, customerId: string | null) =>
    prisma.user.create({ data: { name, email, role, customerId, passwordHash: hash } })

  const [admin, customer, customer2, gate, checker] = await Promise.all([
    account('Admin Tes', 'admin@test.local', 'ADMIN', null),
    account('Customer Satu', 'customer1@test.local', 'CUSTOMER', customerA.id),
    account('Customer Dua', 'customer2@test.local', 'CUSTOMER', customerB.id),
    account('Gate Tes', 'gate@test.local', 'GATE_OFFICER', null),
    account('Checker Tes', 'checker@test.local', 'CHECKER', null),
  ])

  return {
    truckTypes,
    processTypes,
    docks,
    warehouses: [warehouse, ...extraWarehouses],
    customers: { a: customerA, b: customerB },
    customerA,
    customerB,
    admin,
    customer,
    customer2,
    gate,
    checker,
  }
}

/** Login lewat API dan kembalikan header Cookie yang bisa dipakai supertest. */
export async function loginCookie(app: Express, email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD })

  if (response.status !== 200) {
    throw new Error(`Login ${email} gagal: ${response.status} ${JSON.stringify(response.body)}`)
  }

  const cookies = response.headers['set-cookie']
  const list = Array.isArray(cookies) ? cookies : cookies ? [cookies] : []
  if (list.length === 0) throw new Error(`Login ${email} tidak mengembalikan cookie`)

  return list.map((cookie) => cookie.split(';')[0]).join('; ')
}

export function activityDocks(count: number, activity: ActivityType) {
  return Array.from({ length: count }, (_, index) => ({
    dockCode: `${activity === 'LOADING' ? 'L' : 'D'}${index + 1}`,
    allowedActivity: activity,
  }))
}
