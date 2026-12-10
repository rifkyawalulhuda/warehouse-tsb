import type { MapAnnotation } from '@/lib/map-annotations'

export type Role = 'ADMIN' | 'CUSTOMER' | 'GATE_OFFICER' | 'CHECKER'

export type { MapAnnotation }

export type ActivityType = 'LOADING' | 'UNLOADING'

export type BookingStatus =
  | 'BOOKED_INCOMPLETE'
  | 'BOOKED_READY'
  | 'CHECKED_IN_ON_TIME'
  | 'LATE_WAITING_LIST'
  | 'DOCK_ASSIGNED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CHECKED_OUT'
  | 'CANCELLED'
  | 'NO_SHOW'

export type DockActivity = 'LOADING' | 'UNLOADING' | 'BOTH'
export type DockStatus = 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE'

/** Kebijakan persetujuan booking di tingkat gudang. */
export type ApprovalMode = 'AUTO' | 'MANUAL'

/**
 * Sumbu persetujuan, ortogonal terhadap `BookingStatus`.
 * NOT_REQUIRED = booking tidak pernah masuk antrean (mode AUTO / whitelist / data lama).
 */
export type ApprovalStatus =
  'NOT_REQUIRED' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED'

/**
 * Tata letak kartu tiket supir. Satu nilai global yang dipilih Admin; setiap
 * desain membawa isi yang sama, hanya komposisinya yang berbeda.
 */
export type TicketDesign =
  | 'CLASSIC'
  | 'MINIMAL'
  | 'NAVY'
  | 'THERMAL'
  | 'LARGE_CODE'
  | 'NIGHT'
  | 'TEAROFF'
  | 'BRAND'

/** Profil lengkap untuk layar Pengaturan Akun (endpoint /api/account). */
export type AccountProfile = {
  id: string
  name: string
  email: string
  phone: string | null
  /** Foto profil (`/api/uploads/avatar-...`); null berarti tampilkan inisial. */
  avatarUrl: string | null
  role: Role
  customerName: string | null
  canApproveBooking: boolean
  /** Tanggal akun dibuat, ISO. */
  createdAt: string
  /** Jumlah sesi yang masih hidup, termasuk sesi yang sedang dipakai. */
  activeSessions: number
}

export type SessionUser = {
  id: string
  name: string
  email: string
  /** Nomor HP dari profil; null bila belum diisi. */
  phone: string | null
  /** Foto profil; null berarti sidebar menampilkan inisial huruf nama. */
  avatarUrl: string | null
  role: Role
  customerId: string | null
  /** Nama perusahaan pemilik akun; hanya terisi untuk role CUSTOMER. */
  customerName: string | null
  canApproveBooking: boolean
}

export type TruckType = {
  id: number
  truckName: string
  durationMinutes: number
  blocksRequired: number
  isActive: boolean
  sortOrder: number
}

/**
 * Input membuat/mengedit jenis truk. `blocksRequired` sengaja tidak ikut:
 * server menurunkannya dari `durationMinutes`, sehingga angka yang dipakai
 * mesin kuota mustahil berbeda dari yang dikirim klien.
 */
export type TruckTypeInput = {
  truckName: string
  durationMinutes: number
  sortOrder?: number
  isActive?: boolean
}

/**
 * "Jenis Proses": cara penanganan barang di dock yang dipilih customer saat
 * membuat booking, mis. Curah 30 menit atau Palletize 15 menit.
 *
 * `durationMinutes` di sini MENAMBAH durasi jenis truk, tidak menggantinya.
 * Tidak ada `blocksRequired`: jumlah blok bergantung pada pasangan truk +
 * proses, jadi server menghitungnya dan menyalinnya ke booking.
 */
export type ProcessType = {
  id: number
  name: string
  durationMinutes: number
  isActive: boolean
  sortOrder: number
}

/** Input membuat/mengedit jenis proses. Blok tidak ikut, sama seperti jenis truk. */
export type ProcessTypeInput = {
  name: string
  durationMinutes: number
  sortOrder?: number
  isActive?: boolean
}

export type Dock = {
  id: number
  dockCode: string
  allowedActivity: DockActivity
  currentStatus: DockStatus
  /// Nama area di dalam gudang; null kalau belum diisi.
  areaName: string | null
  warehouse: { id: number; name: string }
}

/**
 * Input membuat/mengedit dock. `warehouse` tidak ikut: kirim `warehouseId`
 * saja, karena yang tersimpan di baris dock hanyalah rujukannya.
 */
export type DockInput = {
  dockCode: string
  allowedActivity: DockActivity
  currentStatus?: DockStatus
  areaName?: string | null
  warehouseId?: number
}

export type Warehouse = {
  id: number
  name: string
  isActive: boolean
  /// Jumlah dock yang menunjuk ke gudang ini; tidak selalu ikut dikirim.
  _count?: { docks: number }
}

export type TimeLog = {
  vehicleCompletedAt: string | null
  gateInAt: string | null
  dockAssignedAt: string | null
  processStartedAt: string | null
  processCompletedAt: string | null
  gateOutAt: string | null
}

export type Booking = {
  id: string
  bookingCode: string
  qrToken: string
  activityType: ActivityType
  bookingDate: string
  startTime: string
  endTime: string
  referenceDocNo: string
  licensePlate: string | null
  driverName: string | null
  driverPhone: string | null
  status: BookingStatus
  lateMinutes: number
  /// Snapshot blok 30 menit yang dikunci saat booking dibuat.
  blocksLocked: number
  approvalStatus: ApprovalStatus
  approvalDeadline: string | null
  approvedAt: string | null
  rejectionReason: string | null
  createdAt: string
  customer: {
    id: string
    name: string
    code: string
    /**
     * Gudang tempat customer ini boleh diberi dock; kosong = semua gudang.
     * Dikirim layar Antrean dan Scan Checker, tidak di endpoint publik.
     */
    warehouseIds?: number[]
  }
  /// Akun yang menekan tombol booking. Jejak, bukan pemilik.
  createdBy: {
    id: string
    name: string
  }
  truckType: {
    id: number
    truckName: string
    durationMinutes: number
    blocksRequired: number
  }
  /**
   * Jenis proses yang dipilih customer. `processName` dan `processExtraMinutes`
   * adalah SALINAN saat booking dibuat, bukan pembacaan ulang master — jadi
   * tiket lama tetap menampilkan angka yang berlaku saat itu.
   * Null untuk booking sebelum fitur ini ada.
   */
  processTypeId: number | null
  processName: string | null
  processExtraMinutes: number
  assignedDock: {
    id: number
    dockCode: string
    allowedActivity: DockActivity
    /// Nama area di dalam gudang; null kalau belum diisi.
    areaName: string | null
  } | null
  timeLog: TimeLog | null
}

export type SlotStatus = 'AVAILABLE' | 'FULL'
/**
 * Sebab slot penuh, dikirim server sebagai kode agar bisa diterjemahkan.
 * `blockLabel` hanya ada pada `BLOCK_FULL` — jam blok yang kuotanya habis.
 */
export type SlotLimit =
  | { code: 'PAST_START' }
  | { code: 'NO_DOCK' }
  | { code: 'CLOSING_SOON' }
  | { code: 'BLOCK_FULL'; blockLabel: string }

export type AvailabilitySlot = {
  startMinute: number
  startLabel: string
  endMinute: number
  endLabel: string
  remaining: number
  status: SlotStatus
  limit: SlotLimit | null
}

export type Settings = {
  warehouseName: string
  appName: string
  appTagline: string
  appShortName: string | null
  /** Logo aplikasi; null = lencana huruf pertama dari appName. */
  appLogoUrl: string | null
  /** Paragraf sambutan halaman masuk; null = teks bawaan. */
  loginDescription: string | null
  /** Gambar sisi kanan halaman masuk; null = gradien bawaan. */
  loginCoverUrl: string | null
  /** Warna aksen halaman masuk (hex) pilihan Admin; null = warna bawaan. */
  loginBrandColor: string | null
  /** Baris pertama footer aplikasi; null = teks bawaan sesuai bahasa aktif. */
  footerCompany: string | null
  /** Baris kedua footer aplikasi; null = teks bawaan sesuai bahasa aktif. */
  footerLocation: string | null
  /** false = baris lokasi dan pemisahnya tidak dirender sama sekali. */
  footerShowLocation: boolean
  /** Tata letak kartu tiket supir yang dipakai semua tiket. */
  ticketDesign: TicketDesign
  /** Awalan kode booking (3 huruf/angka) untuk kode yang dibuat setelah ini. */
  bookingCodePrefix: string
  operatingStartMinute: number
  operatingEndMinute: number
  operatingStartLabel: string
  operatingEndLabel: string
  slotUnitMinutes: number
  gracePeriodMinutes: number
  earlyArrivalLimitMinutes: number
  bookingWindowDays: number
  approvalMode: ApprovalMode
  approvalLeadMinutes: number
  approvalMinDecisionMinutes: number
  approvalUrgentBufferMinutes: number
  /**
   * Kapasitas per aktivitas dan jumlah blok per hari hanya dikirim ke staf.
   * Customer tidak menerimanya — angka perencanaan gudang, bukan angka yang
   * ia butuhkan untuk memesan.
   */
  capacity?: Record<ActivityType, number>
  blocksPerDay?: number
  truckTypes: TruckType[]
  /**
   * Pilihan "Jenis Proses" untuk form booking customer. Dikirim bersama
   * pengaturan karena customer tidak boleh membuka Master Data; hanya yang
   * aktif yang dikirim server.
   */
  processTypes: ProcessType[]
}

export type QueueResponse = {
  date: string
  onTime: Booking[]
  late: Booking[]
  atDock: Booking[]
  upcoming: Booking[]
}

export type DockWithBooking = Dock & { currentBooking: Booking | null }

export type ScanResult = {
  booking: Booking
  canGateIn: boolean
  earlyArrival: {
    minutesTooEarly: number
    limitMinutes: number
    message: string
  } | null
  vehicleIncomplete: boolean
  approvalPending: boolean
  projectedStatus: 'CHECKED_IN_ON_TIME' | 'LATE_WAITING_LIST'
  lateMinutes: number
  gracePeriodMinutes: number
}

/** Hasil pindai di layar checker: apa yang bisa dikerjakan di dock. */
export type CheckerScanResult = {
  booking: Booking
  /** Urutan tunggu (1 = paling dulu masuk gate), null bila truk tidak menunggu. */
  waitingPosition: number | null
  waitingSince: string | null
  actions: {
    assignDock: boolean
    start: boolean
    finish: boolean
  }
  docks: Array<{
    id: number
    dockCode: string
    allowedActivity: ActivityType | 'BOTH'
    currentStatus: 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE'
    areaName: string | null
    warehouseId: number
    warehouse: { id: number; name: string }
    /**
     * Gudang dock ini termasuk area customer. `false` = dock bebas dan
     * melayani aktivitas, tetapi bukan hak customer ini.
     */
    allowedWarehouse: boolean
    /** Kosong, melayani aktivitas booking ini, dan di gudang yang boleh. */
    eligible: boolean
  }>
}

export type PublicTicket = {
  bookingCode: string
  qrToken: string
  status: BookingStatus
  approvalStatus: ApprovalStatus
  rejectionReason: string | null
  activityType: ActivityType
  bookingDate: string
  startTime: string
  endTime: string
  referenceDocNo: string
  licensePlate: string | null
  driverName: string | null
  customerName: string
  truckType: { truckName: string; durationMinutes: number }
  dockCode: string | null
  dockAreaName: string | null
  lateMinutes: number
  vehicleComplete: boolean
  warehouseName: string
  gracePeriodMinutes: number
  timeLog: TimeLog | null
  warehouseMap: WarehouseMap | null
}

/**
 * Denah gudang pada halaman baca (tiket supir, detail booking customer).
 *
 * `dockMapPoint` adalah dock yang ditugaskan pada booking itu — satu titik
 * yang disorot — sementara `docks` adalah semua dock lain yang sudah
 * ditempatkan, supaya supir bisa mencocokkan kode dock di peta.
 */
export type WarehouseMap = {
  mapImageUrl: string
  /** Ukuran pin dock di denah, 50..250 (persen dari ukuran dasar). */
  pinScale: number
  dockMapPoint: { dockCode: string; x: number; y: number }
  docks: { dockCode: string; x: number; y: number }[]
  annotations: MapAnnotation[]
}

/** Denah + semua dock sebuah gudang, untuk editor Admin. */
export type WarehouseMapEditor = {
  mapImageUrl: string | null
  mapPointsStale: boolean
  mapPinScale: number
  annotations: MapAnnotation[]
  docks: {
    id: number
    dockCode: string
    areaName: string | null
    mapX: number | null
    mapY: number | null
  }[]
}

/**
 * Status hidup satu dock di peta.
 *
 * `state` dihitung server dari booking yang menempatinya, bukan dari cache
 * `docks.current_status` — cache itu dipelihara manual di empat tempat dan
 * peta yang menunjuk dock kosong lebih buruk daripada tidak ada peta.
 * `maintenance` berdiri sendiri karena operator bisa menandai perawatan pada
 * dock yang truknya masih dilayani; memilih salah satu akan menyembunyikan
 * fakta yang lain.
 */
export type MapDockState = 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE'

/** Denah untuk Admin dan Checker: semua detail truk yang sedang dilayani. */
export type OpsMapDock = {
  id: number
  dockCode: string
  areaName: string | null
  allowedActivity: DockActivity
  x: number | null
  y: number | null
  state: MapDockState
  maintenance: boolean
  booking: {
    id: string
    bookingCode: string
    licensePlate: string | null
    driverName: string | null
    driverPhone: string | null
    activityType: ActivityType
    status: BookingStatus
    customerName: string
    truckName: string
    startTime: string
    endTime: string
    dockAssignedAt: string | null
    processStartedAt: string | null
  } | null
}

export type OpsMap = {
  warehouse: { id: number; name: string }
  mapImageUrl: string | null
  mapPointsStale: boolean
  pinScale: number
  annotations: MapAnnotation[]
  docks: OpsMapDock[]
}

/**
 * Denah untuk Customer.
 *
 * Bentuknya sengaja dibangun terpisah dari `OpsMap`, bukan disaring darinya:
 * menyaring berarti satu field baru di payload staf otomatis bocor ke sini.
 * Dock milik customer lain hanya membawa status, tanpa plat, supir, atau
 * perusahaan — itu data pesaingnya, bukan informasi operasional.
 */
export type CustomerMapDock = {
  dockCode: string
  areaName: string | null
  x: number | null
  y: number | null
  state: MapDockState
  maintenance: boolean
  mine: boolean
  bookingCode: string | null
  activityType: ActivityType | null
  status: BookingStatus | null
}

export type CustomerMap = {
  warehouse: { id: number; name: string }
  mapImageUrl: string | null
  pinScale: number
  annotations: MapAnnotation[]
  docks: CustomerMapDock[]
}

export type ReportRow = {
  bookingCode: string
  bookingDate: string
  activityType: string
  customer: string
  truckType: string
  dockCode: string | null
  dockAreaName: string | null
  status: BookingStatus
  approvalStatus: ApprovalStatus
  scheduledStart: string
  gateInAt: string | null
  processStartedAt: string | null
  processCompletedAt: string | null
  gateOutAt: string | null
  waitingMinutes: number | null
  processingMinutes: number | null
  turnaroundMinutes: number | null
  lateMinutes: number
}

export type ReportKpi = {
  totalBookings: number
  completed: number
  cancelled: number
  noShow: number
  expiredPending: number
  onTimeRate: number
  averageWaitingMinutes: number
  averageProcessingMinutes: number
  averageTurnaroundMinutes: number
  averageLateMinutes: number
}

export type ReportDay = {
  date: string
  total: number
  completed: number
  late: number
  averageTurnaroundMinutes: number
  averageWaitingMinutes: number
}

export type ArrivalHour = {
  hour: number
  label: string
  arrivals: number
  capacity: number
}

export type DockReport = {
  dockCode: string
  areaName: string | null
  activity: string
  trucks: number
  usedHours: number
  averageProcessingMinutes: number
  utilization: number
}

export type ReportResponse = {
  from: string
  to: string
  kpi: ReportKpi
  rows: ReportRow[]
  byDay: ReportDay[]
  byActivity: { activity: ActivityType; total: number }[]
  byDock: DockReport[]
  arrivalsByHour: ArrivalHour[]
}

/** Satu baris laporan milik customer. Durasi kosong bila peristiwanya belum terjadi. */
export type CustomerReportRow = {
  bookingCode: string
  bookingDate: string
  activityType: ActivityType
  truckType: string
  licensePlate: string | null
  driverName: string | null
  referenceDocNo: string
  dockCode: string | null
  dockAreaName: string | null
  status: BookingStatus
  approvalStatus: ApprovalStatus
  scheduledStart: string
  gateInAt: string | null
  processStartedAt: string | null
  processCompletedAt: string | null
  gateOutAt: string | null
  waitingMinutes: number | null
  processingMinutes: number | null
  turnaroundMinutes: number | null
  lateMinutes: number
  blocksLocked: number
  /** Blok yang customer kunci dikali menit per blok. */
  slotMinutes: number
  /** Pemakaian dock dibanding blok sendiri; di atas 100 berarti melewati blok. */
  slotUsedPercent: number | null
  slotOverrunMinutes: number | null
}

export type CustomerReportKpi = {
  totalBookings: number
  completed: number
  cancelled: number
  noShow: number
  expiredPending: number
  onTimeRate: number
  averageWaitingMinutes: number
  averageProcessingMinutes: number
  averageTurnaroundMinutes: number
  averageLateMinutes: number
  averageSlotUsedPercent: number
  overrunCount: number
}

export type CustomerReportDay = {
  date: string
  total: number
  completed: number
  late: number
  averageWaitingMinutes: number
  averageProcessingMinutes: number
  averageTurnaroundMinutes: number
  averageSlotUsedPercent: number
}

export type CustomerReportHour = {
  hour: number
  label: string
  arrivals: number
}

/**
 * Ringkasan dashboard customer.
 *
 * `range` adalah jendela KPI (30 hari) dan `trend` jendela grafik (14 hari);
 * keduanya ditentukan server, bukan klien. Kontrak ini sama-sama tidak memuat
 * angka internal gudang: tidak ada `capacity`, `utilization`, atau `byDock`.
 */
export type CustomerSummaryResponse = {
  customer: { code: string; name: string }
  range: { from: string; to: string }
  trend: { from: string; to: string; series: CustomerReportDay[] }
  kpi: CustomerReportKpi
}

/**
 * Laporan customer tidak memuat kapasitas gudang: `capacity`, `utilization`,
 * dan `byDock` sengaja tidak ada di kontrak ini.
 */
export type CustomerReportResponse = {
  from: string
  to: string
  customer: { code: string; name: string }
  kpi: CustomerReportKpi
  rows: CustomerReportRow[]
  byDay: CustomerReportDay[]
  byHour: CustomerReportHour[]
  byActivity: { activity: ActivityType; total: number }[]
}

export type ManagedUser = {
  id: string
  name: string
  email: string
  phone: string | null
  role: Role
  isActive: boolean
  customerId: string | null
  canApproveBooking: boolean
  createdAt: string
}

/** Perusahaan customer. Pemilik bisnis booking. */
export type Customer = {
  id: string
  code: string
  name: string
  address: string | null
  city: string | null
  picName: string | null
  phone: string | null
  email: string | null
  taxId: string | null
  note: string | null
  isActive: boolean
  autoApproveBooking: boolean
  /** Gudang yang boleh dipakai; array kosong = semua gudang. */
  warehouses?: Array<{ id: number; name: string }>
  createdAt: string
  updatedAt: string
  _count?: { users: number; bookings: number }
}

/** Akun login milik satu customer. */
export type CustomerAccount = {
  id: string
  name: string
  email: string
  phone: string | null
  isActive: boolean
  canApproveBooking: boolean
  createdAt: string
  /** false = akun belum pernah membuat kata sandi (masih menunggu undangan). */
  hasPassword: boolean
}

/** Hasil pemeriksaan tautan undangan/reset kata sandi. */
export type PasswordTokenCheck =
  | { valid: true; name: string; email: string; purpose: 'INVITE' | 'RESET' }
  | { valid: false }

export type CustomerDetail = Customer & {
  users: CustomerAccount[]
  _count: { bookings: number }
}

/** Satu baris audit log, dipakai feed aktivitas dashboard. */
export type ActivityItem = {
  id: string
  action: string
  userRole: Role
  userName: string
  createdAt: string
  bookingCode: string | null
  licensePlate: string | null
  driverName: string | null
  activityType: ActivityType | null
  dockCode: string | null
  customer: string | null
  meta: unknown
}

/* ----------------------------- riwayat gate ---------------------------- */

/** Jenis peristiwa di riwayat gate. Satu baris = satu peristiwa. */
export type GateHistoryEvent = 'GATE_IN' | 'GATE_OUT'

export type GateHistoryRow = {
  id: string
  event: GateHistoryEvent
  at: string
  bookingCode: string | null
  customer: string | null
  licensePlate: string | null
  driverName: string | null
  activityType: ActivityType | null
  dockCode: string | null
  dockAreaName: string | null
  gateInAt: string | null
  gateOutAt: string | null
  /** Lama truk di dalam gudang, dalam menit; null bila belum keluar. */
  minutesInside: number | null
  officerName: string | null
  officerRole: Role | null
}

export type GateHistoryResponse = {
  rows: GateHistoryRow[]
  /** true bila jumlah baris melebihi batas dan sebagian disembunyikan. */
  truncated: boolean
  from: string
  to: string
}

/* --------------------------- papan informasi --------------------------- */

export type InfoKind = 'ANNOUNCEMENT' | 'HOURS' | 'GUIDE'

export type InfoStep = {
  id: string
  /** Hanya di daftar Admin; papan customer tidak mengirimnya (sudah urut). */
  sortOrder?: number
  title: string | null
  body: string | null
  imageUrl: string | null
  videoUrl: string | null
}

/**
 * Satu item papan informasi.
 *
 * Dua bentuk server diwakili satu tipe: daftar Admin (`GET /info/items`)
 * membawa semua kolom seperti `InfoItem`; papan customer (`GET /info`) hanya
 * membawa sebagian kolom di atas, ditambah `read`. Kolom Admin tanpa padanan
 * di papan customer ditandai opsional supaya keduanya bisa memakai tipe ini —
 * daftar Admin selalu mengisinya.
 */
export type InfoItem = {
  id: string
  kind: InfoKind
  title: string
  body: string
  /** Hanya di daftar Admin. */
  warehouseId?: number | null
  warehouseName: string | null
  /** Hanya di daftar Admin. */
  sortOrder?: number
  isPinned: boolean
  /** Hanya di daftar Admin. */
  isActive?: boolean
  publishedAt: string
  expiresAt: string | null
  /** Hanya di daftar Admin. */
  createdAt?: string
  /** Hanya di daftar Admin. */
  updatedAt?: string
  steps: InfoStep[]
  /** Sudah dibaca akun ini; hanya ada di papan customer. */
  read?: boolean
}

export type InfoBoard = {
  operatingHours: { open: string; close: string }
  items: InfoItem[]
}

/** Dashboard yang punya kartu yang bisa diatur. */
export type DashboardSurface = 'CUSTOMER_HOME' | 'STAFF_DASHBOARD'

/**
 * Susunan kartu dashboard milik akun sendiri. `cardOrder` memuat SEMUA kartu
 * termasuk yang disembunyikan, supaya kartu yang dimunculkan lagi kembali ke
 * tempat semula. Tanpa baris = susunan bawaan.
 */
export type DashboardLayout = {
  surface: DashboardSurface
  cardOrder: string[]
  hidden: string[]
  updatedAt: string
}

/** Kiriman formulir Admin. Langkah diganti utuh di server, bukan per baris. */
export type InfoItemInput = {
  kind: InfoKind
  title: string
  body?: string | null
  warehouseId?: number | null
  sortOrder?: number
  isPinned?: boolean
  isActive?: boolean
  /** ISO 8601 dengan offset; null/kosong berarti terbit sekarang. */
  publishedAt?: string | null
  expiresAt?: string | null
  steps?: {
    title?: string | null
    body?: string | null
    imageUrl?: string | null
    videoUrl?: string | null
  }[]
}
