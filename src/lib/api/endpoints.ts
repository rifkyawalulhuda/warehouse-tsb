import {
  api,
  deleteData,
  getData,
  patchData,
  postData,
  putData,
} from './client'
import type {
  AccountProfile,
  ActivityItem,
  DashboardLayout,
  DashboardSurface,
  ActivityType,
  MapAnnotation,
  ApprovalMode,
  ApprovalStatus,
  AvailabilitySlot,
  Booking,
  CheckerScanResult,
  Customer,
  CustomerDetail,
  CustomerAccount,
  PasswordTokenCheck,
  CustomerReportResponse,
  CustomerSummaryResponse,
  Dock,
  DockInput,
  DockWithBooking,
  GateHistoryResponse,
  InfoBoard,
  InfoItem,
  InfoItemInput,
  ManagedUser,
  PublicTicket,
  QueueResponse,
  ReportResponse,
  ScanResult,
  SessionUser,
  Settings,
  TicketDesign,
  TruckType,
  TruckTypeInput,
  ProcessType,
  ProcessTypeInput,
  Warehouse,
  WarehouseMap,
  WarehouseMapEditor,
  OpsMap,
  CustomerMap,
} from './types'

/* -------------------------------- auth ------------------------------- */

export function login(email: string, password: string) {
  return postData<SessionUser>('/auth/login', { email, password })
}

export function logout() {
  return postData<{ ok: boolean }>('/auth/logout')
}

export function fetchMe() {
  return getData<SessionUser>('/auth/me')
}

/* ------------------------------ account ------------------------------ */

export function fetchAccount() {
  return getData<AccountProfile>('/account')
}

/** Susunan kartu milik akun ini. Daftar kosong = belum pernah menyimpan. */
export function fetchDashboardLayouts() {
  return getData<DashboardLayout[]>('/account/layouts')
}

/** `cardOrder` harus lengkap, termasuk kartu yang disembunyikan. */
export function saveDashboardLayout(
  surface: DashboardSurface,
  body: { cardOrder: string[]; hidden: string[] }
) {
  return putData<DashboardLayout>(`/account/layouts/${surface}`, body)
}

export function updateProfile(payload: { name?: string; phone?: string }) {
  return patchData<AccountProfile>('/account/profile', payload)
}

/**
 * Simpan atau hapus foto profil.
 *
 * Berkasnya diunggah lebih dulu lewat `uploadAvatar`, lalu URL-nya dikirim ke
 * sini — sama seperti logo dan denah. `null` menghapus foto.
 */
export function updateAccountAvatar(payload: { avatarUrl: string | null }) {
  return patchData<AccountProfile>('/account/avatar', payload)
}

export function updateAccountEmail(payload: {
  email: string
  currentPassword: string
}) {
  return patchData<AccountProfile>('/account/email', payload)
}

export function updateAccountPassword(payload: {
  currentPassword: string
  newPassword: string
}) {
  return patchData<{ revoked: number; activeSessions: number }>(
    '/account/password',
    payload
  )
}

export function revokeOtherSessions() {
  return postData<{ revoked: number; activeSessions: number }>(
    '/account/sessions/revoke-others'
  )
}

/* ------------------------------ settings ----------------------------- */

export function fetchSettings() {
  return getData<Settings>('/settings')
}

/** Judul aplikasi untuk halaman sebelum masuk; tidak butuh sesi. */
export type Branding = Pick<
  Settings,
  | 'appName'
  | 'appTagline'
  | 'appShortName'
  | 'appLogoUrl'
  | 'loginDescription'
  | 'loginCoverUrl'
  | 'loginBrandColor'
  | 'footerCompany'
  | 'footerLocation'
  | 'footerShowLocation'
  | 'ticketDesign'
>

export async function fetchBranding(): Promise<Branding | null> {
  // Server mengirim `null` bila pengaturan belum pernah dibuat.
  return getData<Branding | null>('/branding')
}

export function saveSettings(payload: {
  warehouseName?: string
  appName?: string
  appTagline?: string
  appShortName?: string | null
  appLogoUrl?: string | null
  loginDescription?: string | null
  loginCoverUrl?: string | null
  loginBrandColor?: string | null
  ticketDesign?: TicketDesign
  operatingStartMinute?: number
  operatingEndMinute?: number
  slotUnitMinutes?: number
  gracePeriodMinutes?: number
  earlyArrivalLimitMinutes?: number
  bookingWindowDays?: number
  approvalMode?: ApprovalMode
  approvalLeadMinutes?: number
  approvalMinDecisionMinutes?: number
  approvalUrgentBufferMinutes?: number
}) {
  return putData<Settings>('/settings', payload)
}

/* ------------------------------- master ------------------------------ */

/**
 * Unggahan gambar dikirim sebagai badan biner mentah, bukan multipart: hanya
 * satu berkas, jadi pembungkus multipart hanya menambah parsing tanpa manfaat.
 * `api` memakai `withCredentials`, dan itu penting di sini karena rute hanya
 * terbuka untuk Admin yang sedang masuk.
 */
export async function uploadLoginCover(file: Blob) {
  return uploadImage('/uploads/login-cover', file)
}

/** Logo aplikasi. Batas dan aturan tipenya sama dengan gambar panel. */
export async function uploadAppLogo(file: Blob) {
  return uploadImage('/uploads/logo', file)
}

/** Foto profil. Satu-satunya unggahan yang boleh dilakukan semua peran. */
export async function uploadAvatar(file: Blob) {
  return uploadImage('/uploads/avatar', file)
}

/** Gambar langkah panduan. Hanya Admin; awalan `info-` pada nama berkas. */
export async function uploadInfoImage(file: Blob) {
  return uploadImage('/uploads/info', file)
}

async function uploadImage(path: string, file: Blob) {
  const response = await api.put<{ data: { url: string } }>(path, file, {
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
  })
  return response.data.data.url
}

export function fetchDocks() {
  return getData<{ docks: Dock[]; capacities: Record<ActivityType, number> }>(
    '/master/docks'
  )
}

export function createDock(payload: DockInput) {
  return postData<Dock>('/master/docks', payload)
}

export function updateDock(id: number, payload: Partial<DockInput>) {
  return patchData<Dock>(`/master/docks/${id}`, payload)
}

export function fetchWarehouses() {
  return getData<Warehouse[]>('/master/warehouses')
}

export function createWarehouse(payload: { name: string }) {
  return postData<Warehouse>('/master/warehouses', payload)
}

export function updateWarehouse(
  id: number,
  payload: Partial<Pick<Warehouse, 'name' | 'isActive'>>
) {
  return patchData<Warehouse>(`/master/warehouses/${id}`, payload)
}

/* ------------------------------ Denah gudang ------------------------------ */

/** Denah + semua dock gudang, untuk editor Admin. */
export function fetchWarehouseMapEditor(warehouseId: number) {
  return getData<WarehouseMapEditor>(`/master/warehouses/${warehouseId}/map`)
}

/** Pasang, ganti, atau hapus gambar denah. `null` menghapusnya. */
export function saveWarehouseMapImage(
  warehouseId: number,
  mapImageUrl: string | null
) {
  return patchData<{ mapImageUrl: string | null; mapPointsStale: boolean }>(
    `/master/warehouses/${warehouseId}/map`,
    { mapImageUrl }
  )
}

/** Admin menyatakan titik dock sudah benar untuk gambar yang sekarang. */
export function confirmMapPoints(warehouseId: number) {
  return patchData<{ mapPointsStale: boolean }>(
    `/master/warehouses/${warehouseId}/map-verified`,
    {}
  )
}

/**
 * Ukuran pin dock di denah, 50..250 persen dari ukuran dasar.
 *
 * Satu angka per gudang, dipakai editor Admin, tiket supir, dan denah
 * langsung — kalau ukurannya hanya berlaku di editor, pratinjau akan berbeda
 * dari yang dilihat supir.
 */
export function saveMapPinScale(warehouseId: number, scale: number) {
  return patchData<{ mapPinScale: number }>(
    `/master/warehouses/${warehouseId}/map-pin-scale`,
    { scale }
  )
}

/** Simpan anotasi denah (zona dan teks). Mengganti seluruh daftar. */
export function saveMapAnnotations(
  warehouseId: number,
  annotations: MapAnnotation[]
) {
  return patchData<{ mapAnnotations: MapAnnotation[] }>(
    `/master/warehouses/${warehouseId}/map-annotations`,
    { annotations }
  )
}

/** Taruh titik dock, atau hapus dengan `null`. */
export function saveDockMapPoint(
  dockId: number,
  point: { x: number; y: number } | null
) {
  return patchData<{ id: number; mapX: number | null; mapY: number | null }>(
    `/master/docks/${dockId}/map-point`,
    point ?? { x: null, y: null }
  )
}

/** Unggah gambar denah (sudah diperkecil di peramban). Batas server 8 MB. */
export function uploadWarehouseMap(file: Blob) {
  return uploadImage('/uploads/warehouse-map', file)
}

/** Denah untuk satu booking; `null` bila dock belum ditugaskan atau belum ditempatkan. */
export function fetchBookingMap(bookingId: string) {
  return getData<WarehouseMap | null>(`/bookings/${bookingId}/map`)
}

/* ---------------------------- Denah interaktif ---------------------------- */

/** Denah + status hidup semua dock, untuk Admin dan Checker. */
export function fetchOpsMap(warehouseId: number) {
  return getData<OpsMap>(`/map/ops/${warehouseId}`)
}

/** Denah untuk customer: dock lain hanya membawa status, tanpa identitas siapa pun. */
export function fetchCustomerMap(warehouseId: number) {
  return getData<CustomerMap>(`/map/${warehouseId}`)
}

/**
 * Gudang yang boleh dilihat customer ini, untuk pemilih di halaman peta.
 * Disaring server: mengirim semua gudang lalu menyembunyikan sebagian hanya
 * memindahkan kebocoran ke payload.
 */
export function fetchCustomerMapWarehouses() {
  return getData<{ id: number; name: string; hasMap: boolean }[]>('/map')
}

export function fetchTruckTypes() {
  return getData<TruckType[]>('/master/truck-types')
}

export function createTruckType(payload: TruckTypeInput) {
  return postData<TruckType>('/master/truck-types', payload)
}

export function updateTruckType(id: number, payload: Partial<TruckTypeInput>) {
  return patchData<TruckType>(`/master/truck-types/${id}`, payload)
}

export function fetchProcessTypes() {
  return getData<ProcessType[]>('/master/process-types')
}

export function createProcessType(payload: ProcessTypeInput) {
  return postData<ProcessType>('/master/process-types', payload)
}

export function updateProcessType(
  id: number,
  payload: Partial<ProcessTypeInput>
) {
  return patchData<ProcessType>(`/master/process-types/${id}`, payload)
}

/* ------------------------------- slots ------------------------------- */

export type AvailabilityResponse = {
  date: string
  activity: ActivityType
  truckType: TruckType
  /**
   * Jumlah blok yang akan dikunci bila booking dibuat dengan pilihan ini —
   * sudah termasuk tambahan durasi jenis proses. Dihitung server supaya angka
   * yang dilihat customer sama dengan yang disimpan.
   */
  blocksRequired: number
  slots: AvailabilitySlot[]
}

export function fetchAvailability(params: {
  date: string
  activity: ActivityType
  truckTypeId: number
  /** Bila kosong, tambahan durasi dianggap 0. */
  processTypeId?: number
}) {
  return getData<AvailabilityResponse>('/bookings/slots/availability', {
    params,
  })
}

/* ------------------------------ bookings ----------------------------- */

export type CreateBookingPayload = {
  bookingDate: string
  activityType: ActivityType
  truckTypeId: number
  /** Wajib selama Master Data berisi jenis proses aktif. */
  processTypeId?: number
  startMinute: number
  referenceDocNo: string
  licensePlate?: string
  driverName?: string
  driverPhone?: string
}

export function createBooking(payload: CreateBookingPayload) {
  return postData<Booking>('/bookings', payload)
}

export function fetchMyBookings(scope: 'active' | 'past' | 'all' = 'active') {
  return getData<Booking[]>('/bookings/my-list', { params: { scope } })
}

export function fetchBooking(id: string) {
  return getData<Booking>(`/bookings/${id}`)
}

export function updateVehicleInfo(
  id: string,
  payload: { licensePlate?: string; driverName?: string; driverPhone?: string }
) {
  return patchData<Booking>(`/bookings/${id}/vehicle-info`, payload)
}

export function cancelBooking(id: string) {
  return postData<{ id: string; status: string }>(`/bookings/${id}/cancel`)
}

/* ----------------------------- approvals ----------------------------- */

export type ApprovalQueue = {
  status: ApprovalStatus
  total: number
  bookings: Booking[]
}

export function fetchApprovals(params?: {
  status?: ApprovalStatus
  date?: string
}) {
  return getData<ApprovalQueue>('/approvals', { params })
}

/**
 * Jumlah booking yang menunggu persetujuan.
 *
 * Dipakai penanda menu sidebar. Sengaja terpisah dari `fetchApprovals` supaya
 * setiap halaman tidak perlu mengunduh seluruh antrean hanya untuk satu angka.
 */
export function fetchApprovalCount() {
  return getData<{ pending: number }>('/approvals/count')
}

export function approveBooking(id: string) {
  return postData<Booking>(`/approvals/${id}/approve`)
}

export function rejectBooking(id: string, reason: string) {
  return postData<Booking>(`/approvals/${id}/reject`, { reason })
}

export function batchApproveBookings(ids: string[]) {
  return postData<{
    approved: string[]
    skipped: { id: string; reason: string }[]
  }>('/approvals/batch-approve', { ids })
}

/* ---------------------------- tiket publik --------------------------- */

export function fetchPublicTicket(qrToken: string) {
  return getData<PublicTicket>(`/tickets/${qrToken}`)
}

export function completeVehicleByTicket(
  qrToken: string,
  payload: { licensePlate?: string; driverName?: string; driverPhone?: string }
) {
  return patchData<{ status: string; licensePlate: string | null }>(
    `/tickets/${qrToken}/vehicle-info`,
    payload
  )
}

/* --------------------------------- ops ------------------------------- */

export function scanQr(qrToken: string, options: { record?: boolean } = {}) {
  return getData<ScanResult>(`/ops/scan/${qrToken}`, {
    params: options.record ? { record: 1 } : undefined,
  })
}

export function fetchCheckerScan(qrToken: string) {
  return getData<CheckerScanResult>(`/ops/checker/scan/${qrToken}`)
}

export function gateIn(qrToken: string) {
  return postData<Booking>('/ops/gate-in', { qrToken })
}

export function gateOut(qrToken: string) {
  return postData<Booking>('/ops/gate-out', { qrToken })
}

export function assignDock(bookingId: string, dockId: number) {
  return postData<Booking>('/ops/assign-dock', { bookingId, dockId })
}

export function unassignDock(bookingId: string) {
  return postData<Booking>('/ops/unassign-dock', { bookingId })
}

export function startProcess(bookingId: string) {
  return postData<Booking>('/ops/start-process', { bookingId })
}

export function finishProcess(bookingId: string) {
  return postData<Booking>('/ops/finish-process', { bookingId })
}

export function markNoShow(bookingId: string) {
  return postData<Booking>('/ops/no-show', { bookingId })
}

export function fetchQueue(date?: string) {
  return getData<QueueResponse>('/ops/queue', { params: { date } })
}

export function fetchOpsDocks() {
  return getData<DockWithBooking[]>('/ops/docks')
}

export function fetchDockWorklist() {
  return getData<Booking[]>('/ops/dock-worklist')
}

export function fetchActivity(limit = 12) {
  return getData<ActivityItem[]>('/ops/activity', { params: { limit } })
}

export type GateHistoryQuery = { from: string; to: string; q?: string }

export function fetchGateHistory({ from, to, q }: GateHistoryQuery) {
  return getData<GateHistoryResponse>('/ops/gate-history', {
    params: { from, to, q: q?.trim() ? q.trim() : undefined },
  })
}

/* ------------------------------ reports ------------------------------ */

export function fetchKpi(from: string, to: string, customerId?: string) {
  return getData<ReportResponse>('/reports/kpi', {
    params: { from, to, customerId },
  })
}

export function reportExportUrl(
  from: string,
  to: string,
  customerId?: string,
  lang?: string
) {
  const params = new URLSearchParams({ from, to })
  if (customerId) params.set('customerId', customerId)
  if (lang) params.set('lang', lang)
  return `${api.defaults.baseURL}/reports/export.xlsx?${params.toString()}`
}

/* -------------------------- laporan customer -------------------------- */

/**
 * Tanpa parameter customer: server memakai `customerId` dari sesi. Endpoint
 * staf (`fetchKpi`/`reportExportUrl`) tetap terpisah agar tidak ada jalur
 * query yang bisa dipakai customer untuk memilih perusahaan lain.
 */
export function fetchMyReport(from: string, to: string) {
  return getData<CustomerReportResponse>('/reports/my', {
    params: { from, to },
  })
}

export function myReportExportUrl(from: string, to: string, lang?: string) {
  const params = new URLSearchParams({ from, to })
  if (lang) params.set('lang', lang)
  return `${api.defaults.baseURL}/reports/my/export.xlsx?${params.toString()}`
}

/**
 * Ringkasan dashboard customer. Rentang tidak dikirim: server memakai jendela
 * tetap (30 hari KPI, 14 hari tren) dan `customerId` dari sesi.
 */
export function fetchMySummary() {
  return getData<CustomerSummaryResponse>('/reports/my/summary')
}

/* --------------------------- papan informasi -------------------------- */

/**
 * Papan informasi customer: jam operasional dan item yang terlihat akun ini.
 * Server sudah menyaring (aktif, terbit, belum kedaluwarsa, gudang) dan
 * mengurutkan, jadi klien tidak menyortir ulang.
 */
export function fetchInfoBoard() {
  return getData<InfoBoard>('/info')
}

/**
 * Menandai satu item sudah dibaca akun ini. Server menjawab 204 tanpa badan,
 * jadi tidak ada `data.data` untuk dibaca — `postData` akan gagal di sini.
 * Rute ini khusus customer.
 */
export async function markInfoRead(id: string): Promise<void> {
  await api.post(`/info/${id}/read`)
}

/** Daftar seluruh item untuk layar Admin (tanpa filter atau penanda baca). */
export function fetchInfoItems() {
  return getData<InfoItem[]>('/info/items')
}

export function createInfoItem(payload: InfoItemInput) {
  return postData<InfoItem>('/info/items', payload)
}

/**
 * `PATCH` boleh mengirim sebagian kolom: server menggabungkannya dengan baris
 * lama sebelum validasi. `steps` yang dikirim mengganti seluruh langkah.
 */
export function updateInfoItem(id: string, payload: Partial<InfoItemInput>) {
  return patchData<InfoItem>(`/info/items/${id}`, payload)
}

/**
 * Menghapus item. Server menjawab 204 tanpa badan, jadi hasilnya `undefined`;
 * pemanggil tidak boleh memakai nilai kembalian.
 */
export async function deleteInfoItem(id: string): Promise<void> {
  await api.delete(`/info/items/${id}`)
}

/* -------------------------------- users ------------------------------ */

export function fetchUsers(params?: { role?: string; q?: string }) {
  return getData<ManagedUser[]>('/users', { params })
}

export function createUser(payload: {
  name: string
  email: string
  role: ManagedUser['role']
  password: string
  phone?: string
}) {
  return postData<ManagedUser>('/users', payload)
}

export function updateUser(
  id: string,
  payload: Partial<
    Pick<
      ManagedUser,
      'name' | 'email' | 'role' | 'phone' | 'isActive' | 'canApproveBooking'
    >
  > & { password?: string }
) {
  return patchData<ManagedUser>(`/users/${id}`, payload)
}

/* ------------------------------ customers ---------------------------- */

export function fetchCustomers(params?: {
  q?: string
  isActive?: 'true' | 'false'
}) {
  return getData<Customer[]>('/customers', { params })
}

export function fetchCustomerOptions() {
  return getData<Pick<Customer, 'id' | 'code' | 'name'>[]>('/customers/options')
}

export function fetchCustomer(id: string) {
  return getData<CustomerDetail>(`/customers/${id}`)
}

export type CustomerProfileInput = {
  name: string
  address?: string | null
  city?: string | null
  picName?: string | null
  phone?: string | null
  email?: string | null
  taxId?: string | null
  note?: string | null
  isActive?: boolean
  autoApproveBooking?: boolean
  /** Daftar lengkap gudang yang diizinkan; kosong = semua gudang. */
  warehouseIds?: number[]
}

export function createCustomer(payload: CustomerProfileInput) {
  return postData<Customer>('/customers', payload)
}

export function updateCustomer(
  id: string,
  payload: Partial<CustomerProfileInput>
) {
  return patchData<Customer>(`/customers/${id}`, payload)
}

export function deleteCustomer(id: string) {
  return deleteData<{ id: string; deleted: boolean }>(`/customers/${id}`)
}

export function createCustomerAccount(
  customerId: string,
  payload: { name: string; email: string; phone?: string }
) {
  return postData<CustomerAccount & { invitationSent: boolean }>(
    `/customers/${customerId}/users`,
    payload
  )
}

export function updateCustomerAccount(
  customerId: string,
  userId: string,
  payload: Partial<{
    name: string
    email: string
    phone: string | null
    isActive: boolean
    canApproveBooking: boolean
  }>
) {
  return patchData<CustomerAccount>(
    `/customers/${customerId}/users/${userId}`,
    payload
  )
}

/** Mengirim ulang email undangan pembuatan kata sandi ke akun customer. */
export function resendCustomerInvitation(customerId: string, userId: string) {
  return postData<{ sent: boolean }>(
    `/customers/${customerId}/users/${userId}/invite`
  )
}

/** Mengirim tautan atur ulang kata sandi ke email akun customer. */
export function sendCustomerPasswordReset(customerId: string, userId: string) {
  return postData<{ sent: boolean }>(
    `/customers/${customerId}/users/${userId}/reset`
  )
}

/** Memeriksa apakah tautan undangan/reset masih bisa dipakai. */
export function checkPasswordToken(token: string) {
  return getData<PasswordTokenCheck>('/auth/password/token', { params: { token } })
}

/** Menyimpan kata sandi baru lewat tautan undangan/reset. */
export function setPasswordWithToken(token: string, password: string) {
  return postData<{ email: string }>('/auth/password/set', { token, password })
}

/** Meminta tautan atur ulang kata sandi (selalu dijawab generik). */
export function requestPasswordReset(email: string) {
  return postData<{ ok: true }>('/auth/password/forgot', { email })
}
