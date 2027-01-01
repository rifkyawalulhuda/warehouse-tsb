/**
 * Tab Peta: editor denah gudang.
 *
 * Komponen ini presentasional — gambar, peringatan, dan daftar dock yang belum
 * ditempatkan semuanya datang lewat prop. Yang memegang query dan mutasi adalah
 * container tab di `index.tsx`, supaya komponen ini bisa diuji tanpa query
 * client.
 */
import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Loader2,
  MapPin,
  Save,
  TriangleAlert,
  Upload,
  Warehouse,
} from 'lucide-react'
import type { WarehouseMapEditor } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import {
  MAX_ANNOTATIONS,
  type MapAnnotation,
  type MapColor,
  type ZoneKind,
} from '@/lib/map-annotations'
import { pinFontSize } from '@/lib/map-pin'
import { placePoint, type MapPoint } from '@/lib/map-points'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ErrorBlock, LoadingBlock } from '@/components/query-state'
import { MapScene } from '@/features/live-map/map-scene'
import {
  AnnotationHitLayer,
  MapProperties,
  MapToolbar,
} from './annotation-editor'
import {
  addLabel,
  addZone,
  commit,
  initHistory,
  isDirty,
  moveAnnotation,
  moveLayer,
  redo,
  removeAnnotation,
  setAnnotationHidden,
  setLabelScale,
  setZoneBox,
  setZoneColor,
  setZoneKind as applyZoneKind,
  undo,
  updateLabelText,
  type History,
} from './annotation-editor-model'
import {
  centerOn,
  clampPan,
  pointInImage,
  zoomAt,
  zoomAtPoint,
  zoomIn,
  zoomOut,
  type EditorTool,
  type Pan,
} from './annotation-editor-view'

/**
 * Apakah peristiwa papan ketik berasal dari kolom yang sedang menerima
 * ketikan. Dipakai penangan Delete: menghapus elemen saat Admin mengetik di
 * kolom teks akan membuang pekerjaan yang justru sedang ia sunting.
 */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  )
}

/**
 * Jeda autosave. Cukup lama untuk tidak mengirim satu permintaan per piksel
 * seretan, cukup pendek untuk tidak terasa seperti pekerjaan yang menggantung.
 */
const AUTOSAVE_DELAY = 900

export function WarehouseMapSection({
  warehouses,
  map,
  warehouseId,
  onPickWarehouse,
  onUpload,
  uploading = false,
  onConfirm,
  onPlace,
  onRemovePoint,
  onSaveAnnotations,
  savingAnnotations = false,
  onChangePinScale,
  savingPinScale = false,
  error,
}: {
  warehouses: { id: number; name: string }[]
  map: WarehouseMapEditor | undefined
  warehouseId?: number | null
  onPickWarehouse?: (warehouseId: number) => void
  onUpload?: (file: File) => void
  uploading?: boolean
  onConfirm?: () => void
  onPlace?: (dockId: number, point: MapPoint) => void
  onRemovePoint?: (dockId: number) => void
  onSaveAnnotations?: (annotations: MapAnnotation[]) => void
  savingAnnotations?: boolean
  onChangePinScale?: (scale: number) => void
  savingPinScale?: boolean
  error?: unknown
}) {
  const t = useT()
  const [selectedDockId, setSelectedDockId] = useState<number | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)

  const saved = map?.annotations ?? []
  const [history, setHistory] = useState<History>(() => initHistory(saved))
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<
    string | null
  >(null)
  const [tool, setTool] = useState<EditorTool>('select')
  const [zoneKind, setZoneKind] = useState<ZoneKind>('LOADING')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<Pan>({ x: 0, y: 0 })
  const [notice, setNotice] = useState<'limit' | 'selectDockFirst' | null>(null)
  const drag = useRef<{ x: number; y: number; pan: Pan } | null>(null)
  const frameRef = useRef<HTMLDivElement | null>(null)
  // Isi denah yang terakhir dikirim ke server. Dipakai autosave: selama isi
  // sekarang sama dengan yang sudah dikirim, tidak ada yang perlu dikirim ulang.
  const lastSent = useRef<string>('')

  // Riwayat direset hanya saat gudang atau gambarnya berganti — bukan pada
  // setiap refetch. Kalau direset pada setiap refetch, Admin yang sedang
  // menggambar akan kehilangan pekerjaannya ketika query lain di halaman ini
  // selesai memuat.
  const resetKey = `${warehouseId ?? ''}:${map?.mapImageUrl ?? ''}`
  const lastResetKey = useRef(resetKey)
  useEffect(() => {
    if (lastResetKey.current === resetKey) return
    lastResetKey.current = resetKey
    setHistory(initHistory(saved))
    setSelectedAnnotationId(null)
    setSelectedDockId(null)
    setTool('select')
    setZoom(1)
    setPan({ x: 0, y: 0 })
    setNotice(null)
    // Apa pun yang dikirim untuk gudang sebelumnya tidak berlaku di sini.
    lastSent.current = JSON.stringify(saved)
    // `saved` sengaja tidak masuk dependensi: ia berubah setiap refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey])

  const annotations = history.present
  const dirty = isDirty(history, saved)
  const payload = JSON.stringify(annotations)

  /**
   * Autosave.
   *
   * Menunda sebentar supaya menyeret zona tidak mengirim satu PATCH per piksel,
   * dan tidak mengirim ulang isi yang sudah terkirim (`lastSent`). Sebelumnya
   * anotasi hanya tersimpan saat Admin menekan "Simpan denah", sementara titik
   * dock dan ukuran pin tersimpan seketika — dua model simpan di satu layar,
   * sehingga Admin tidak bisa menebak mana yang sudah aman.
   */
  useEffect(() => {
    if (!dirty) {
      lastSent.current = payload
      return
    }
    if (payload === lastSent.current) return
    if (!onSaveAnnotations) return
    const timer = setTimeout(() => {
      lastSent.current = payload
      onSaveAnnotations(annotations)
    }, AUTOSAVE_DELAY)
    return () => clearTimeout(timer)
  }, [payload, dirty, annotations, onSaveAnnotations])

  /**
   * Muat ulang atau menutup tab saat masih ada perubahan yang belum terkirim
   * akan membuangnya tanpa jejak. Peramban hanya bisa menampilkan dialog
   * bawaannya sendiri; isi pesan tidak bisa diatur.
   */
  useEffect(() => {
    if (!dirty) return
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  function apply(next: MapAnnotation[]) {
    setHistory((current) => commit(current, next))
  }

  function deleteSelectedAnnotation() {
    if (!selectedAnnotationId) return
    setHistory((current) =>
      commit(current, removeAnnotation(current.present, selectedAnnotationId))
    )
    setSelectedAnnotationId(null)
  }

  const docks = map?.docks ?? []
  const unplaced = docks.filter(
    (dock) => dock.mapX === null || dock.mapY === null
  )
  const placed = docks.filter(
    (dock): dock is typeof dock & { mapX: number; mapY: number } =>
      dock.mapX !== null && dock.mapY !== null
  )
  const selectedDock = docks.find((dock) => dock.id === selectedDockId) ?? null

  /**
   * Titik klik dalam koordinat gambar.
   *
   * Diukur dari kotak GAMBAR, bukan kotak kanvas: kanvas lebih tinggi daripada
   * gambar (baris grid diregangkan panel sebelah), sehingga versi lama
   * menyimpan titik puluhan persen lebih tinggi daripada tempat Admin menunjuk.
   * Kotak gambar sudah ikut zoom dan geseran, jadi tidak perlu membagi dengan
   * zoom maupun menggeser dengan pan.
   */
  function pointFromEvent(event: React.MouseEvent<HTMLDivElement>) {
    const image = imageRef.current
    if (!image) return null
    const rect = image.getBoundingClientRect()
    return pointInImage(event.clientX, event.clientY, {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    })
  }

  function handleCanvasClick(event: React.MouseEvent<HTMLDivElement>) {
    const point = pointFromEvent(event)

    // Klik di luar gambar hanya membatalkan pilihan. Menaruh dock di sana akan
    // menghasilkan titik yang tidak menunjuk ruang apa pun di denah.
    if (!point) {
      setSelectedAnnotationId(null)
      return
    }

    if (tool === 'zone') {
      if (annotations.length >= MAX_ANNOTATIONS) {
        setNotice('limit')
        return
      }
      const next = addZone(annotations, zoneKind, point)
      if (next.length === annotations.length) return
      apply(next)
      setSelectedAnnotationId(next[next.length - 1]?.id ?? null)
      setSelectedDockId(null)
      setNotice(null)
      return
    }

    if (tool === 'text') {
      if (annotations.length >= MAX_ANNOTATIONS) {
        setNotice('limit')
        return
      }
      const next = addLabel(annotations, t('master.mapEditor.newText'), point)
      if (next.length === annotations.length) return
      apply(next)
      setSelectedAnnotationId(next[next.length - 1]?.id ?? null)
      setSelectedDockId(null)
      setNotice(null)
      return
    }

    // Hanya alat Pin yang boleh memindahkan dock. Sebelumnya klik kosong
    // memindahkan dock yang sedang terpilih, sehingga Admin yang bermaksud
    // membatalkan pilihan diam-diam merelokasi dock.
    if (tool === 'pin') {
      if (!selectedDock || !onPlace) {
        // Tanpa pesan, klik ini tampak rusak: tidak ada yang terjadi sama sekali.
        setNotice('selectDockFirst')
        return
      }
      onPlace(selectedDock.id, point)
      setNotice(null)
      return
    }

    setSelectedAnnotationId(null)
  }

  function changeZoom(next: number) {
    setPan((current) => zoomAt(current, zoom, next))
    setZoom(next)
  }

  /**
   * Zoom dengan roda mouse.
   *
   * Roda mouse langsung memperbesar/memperkecil di titik yang ditunjuk, seperti
   * peta pada umumnya. `passive: false` wajib supaya `preventDefault` benar-benar
   * menghentikan gulir halaman; pendengar dipasang manual karena React
   * mendaftarkan `wheel` sebagai pendengar pasif, sehingga `preventDefault`
   * diabaikan dan halaman ikut tergulir.
   *
   * Gulir hanya ditahan bila zoom BENAR-BENAR berubah. Di batas atas dan bawah
   * gulir diteruskan ke halaman — kalau tidak, Admin yang ingin melewati denah
   * terjebak di atasnya tanpa tanda apa pun.
   */
  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return

    function onWheel(event: WheelEvent) {
      const rect = frame!.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return

      // Menggulir ke bawah (deltaY positif) memperkecil, seperti peta lain.
      const next = event.deltaY < 0 ? zoomIn(zoom) : zoomOut(zoom)
      if (next === zoom) return

      event.preventDefault()
      const px = (event.clientX - rect.left) / rect.width
      const py = (event.clientY - rect.top) / rect.height
      setPan((current) => zoomAtPoint(current, zoom, next, px, py))
      setZoom(next)
    }

    frame.addEventListener('wheel', onWheel, { passive: false })
    return () => frame.removeEventListener('wheel', onWheel)
    // `mapImageUrl` ikut jadi dependensi karena kanvas baru ada SETELAH denah
    // termuat; tanpa itu effect pertama berjalan saat ref masih null dan roda
    // mouse tidak pernah terpasang.
  }, [zoom, map?.mapImageUrl])

  /**
   * Pintasan papan ketik editor.
   *
   * Pendengar dipasang di `window`, bukan di kanvas atau elemen anotasi:
   * `begin()` memanggil `preventDefault()` supaya seret tidak memilih teks,
   * sehingga elemen yang diklik TIDAK menerima fokus dan `onKeyDown` di sana
   * tidak akan pernah berjalan. Akibatnya, sebelum ini, menekan panah setelah
   * mengklik zona tidak menggeser apa pun — pendengar panah hanya ada di
   * elemen yang tidak pernah mendapat fokus.
   *
   * Kolom teks dikecualikan: saat Admin menyunting label, Delete, Backspace,
   * dan Ctrl+Z harus berlaku pada teks, bukan pada elemen denah.
   */
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) return
      const mod = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()

      if (mod && key === 'z') {
        event.preventDefault()
        setHistory((current) => (event.shiftKey ? redo(current) : undo(current)))
        return
      }
      if (mod && key === 'y') {
        event.preventDefault()
        setHistory((current) => redo(current))
        return
      }
      if (mod && key === 's') {
        event.preventDefault()
        if (dirty && onSaveAnnotations) {
          lastSent.current = payload
          onSaveAnnotations(annotations)
        }
        return
      }
      if (event.key === 'Escape') {
        setSelectedAnnotationId(null)
        setSelectedDockId(null)
        setTool('select')
        return
      }

      // Panah ditangani elemen anotasi saat ia fokus lewat Tab; di sini hanya
      // untuk elemen terpilih yang tidak menerima fokus karena diklik.
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('[data-annotation]')
      ) {
        return
      }

      if (!selectedAnnotationId) return

      if (event.key === 'Delete' || event.key === 'Backspace') {
        // Tanpa ini, Backspace di sebagian peramban menavigasi ke halaman
        // sebelumnya dan pekerjaan yang belum tersimpan hilang.
        event.preventDefault()
        deleteSelectedAnnotation()
        return
      }

      const step = event.shiftKey ? 0.02 : 0.005
      const deltas: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      }
      const delta = deltas[event.key]
      if (!delta) return
      event.preventDefault()
      apply(moveAnnotation(annotations, selectedAnnotationId, delta[0], delta[1]))
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // `deleteSelectedAnnotation` dan `apply` memakai nilai dari render ini;
    // mendaftarkan ulang pendengar hanya perlu saat nilai itu berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAnnotationId, annotations, dirty, payload, onSaveAnnotations])

  function beginPan(event: React.PointerEvent<HTMLDivElement>) {
    // Geser pandangan hanya saat diperbesar, dan hanya dengan tombol tengah
    // atau tombol kiri pada latar kosong — kalau tidak, setiap seret untuk
    // memilih elemen ikut menggeser denah.
    if (zoom <= 1) return
    if (event.button !== 0 && event.button !== 1) return
    if (event.button === 0 && tool !== 'select') return
    drag.current = { x: event.clientX, y: event.clientY, pan }
  }

  function movePan(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current
    if (!state) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    setPan(
      clampPan(
        {
          x: state.pan.x + (event.clientX - state.x) / rect.width,
          y: state.pan.y + (event.clientY - state.y) / rect.height,
        },
        zoom
      )
    )
  }

  function endPan() {
    drag.current = null
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('master.mapTitle')}</CardTitle>
        <CardDescription>{t('master.mapDescription')}</CardDescription>
      </CardHeader>
      <CardContent className='space-y-4'>
        <div className='flex flex-wrap items-center gap-2'>
          <Select
            value={warehouseId ? String(warehouseId) : undefined}
            onValueChange={(value) => {
              // Pindah gudang me-reset riwayat editor, jadi perubahan yang
              // belum terkirim harus dikirim dulu — kalau tidak, pekerjaan
              // Admin hilang tanpa satu pun peringatan.
              if (dirty && onSaveAnnotations) {
                lastSent.current = payload
                onSaveAnnotations(annotations)
              }
              onPickWarehouse?.(Number(value))
            }}
          >
            <SelectTrigger className='w-64'>
              <SelectValue placeholder={t('master.mapPickWarehouse')} />
            </SelectTrigger>
            <SelectContent>
              {warehouses.map((warehouse) => (
                <SelectItem key={warehouse.id} value={String(warehouse.id)}>
                  {warehouse.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <input
            ref={fileInput}
            type='file'
            accept='image/png,image/jpeg'
            className='hidden'
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) onUpload?.(file)
              event.target.value = ''
            }}
          />
          <Button
            type='button'
            variant='outline'
            disabled={!warehouseId || uploading}
            onClick={() => fileInput.current?.click()}
          >
            {uploading ? <Loader2 className='animate-spin' /> : <Upload />}
            {map?.mapImageUrl ? t('master.mapReplace') : t('master.mapUpload')}
          </Button>

          {/* Status autosave, bukan tombol simpan: satu-satunya cara menyimpan
              adalah otomatis, jadi yang perlu dilihat Admin adalah "sudah
              aman atau belum". */}
          <div
            className='ml-auto flex items-center gap-1.5 text-xs text-muted-foreground'
            role='status'
            aria-live='polite'
            data-map-save-status
          >
            {savingAnnotations ? (
              <>
                <Loader2 className='size-3.5 animate-spin' aria-hidden />
                {t('master.mapEditor.saving')}
              </>
            ) : dirty ? (
              <>
                <Save className='size-3.5' aria-hidden />
                {t('master.mapEditor.pending')}
              </>
            ) : (
              <>
                <Check className='size-3.5' aria-hidden />
                {t('master.mapEditor.autoSaved')}
              </>
            )}
          </div>
        </div>

        {notice ? (
          <p role='alert' className='text-xs font-medium text-warning'>
            {notice === 'limit'
              ? t('master.mapEditor.limit', { count: MAX_ANNOTATIONS })
              : t('master.mapEditor.selectDockFirst')}
          </p>
        ) : null}

        {error ? <ErrorBlock error={error} /> : null}

        {map?.mapPointsStale ? (
          <Alert className='border-warning/50'>
            <TriangleAlert />
            <AlertTitle>{t('master.mapStaleTitle')}</AlertTitle>
            <AlertDescription className='space-y-2'>
              <p>{t('master.mapStaleBody')}</p>
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={() => onConfirm?.()}
              >
                {t('master.mapStaleConfirm')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        {warehouseId && !map ? <LoadingBlock /> : null}

        {map && !map.mapImageUrl ? (
          <div className='grid place-items-center gap-2 rounded-lg border border-dashed p-10 text-center'>
            <Warehouse className='size-8 text-muted-foreground' aria-hidden />
            <p className='text-sm text-muted-foreground'>
              {t('master.mapNoImage')}
            </p>
          </div>
        ) : null}

        {map?.mapImageUrl ? (
          /* Kanvas lebih dulu, alat di atasnya, daftar dock di bawahnya.
             Di layar sempit tata letak tiga kolom lama menaruh kanvas 866 px
             dari atas — di luar pandangan setiap kali Admin perlu memilih alat. */
          <div className='grid gap-3 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start'>
            <div className='space-y-2'>
              <MapToolbar
                tool={tool}
                onToolChange={setTool}
                zoneKind={zoneKind}
                onZoneKindChange={setZoneKind}
                zoom={zoom}
                onZoomIn={() => changeZoom(zoomIn(zoom))}
                onZoomOut={() => changeZoom(zoomOut(zoom))}
                onZoomReset={() => {
                  setZoom(1)
                  setPan({ x: 0, y: 0 })
                }}
                onUndo={() => setHistory((h) => undo(h))}
                onRedo={() => setHistory((h) => redo(h))}
                canUndo={history.past.length > 0}
                canRedo={history.future.length > 0}
              />

              <div className='relative'>
                <div
                  ref={frameRef}
                  data-testid='map-canvas'
                  data-map-frame
                  data-zoom={zoom}
                  /*
                   * `items-start` pada grid membuat bingkai ini setinggi
                   * GAMBARNYA, bukan setinggi panel sebelah. Tanpa itu, bingkai
                   * lebih tinggi daripada gambar: bagian bawahnya latar kosong
                   * yang tetap dianggap bagian denah, dan semua hitungan
                   * koordinat menjadi meleset.
                   *
                   * `[container-type:inline-size]` membuat ukuran pin mengikuti
                   * LEBAR DENAH, sama seperti di tiket supir — sebelumnya `cqw`
                   * milik pin jatuh ke lebar jendela peramban, sehingga pin di
                   * editor bisa jauh lebih besar daripada yang dilihat supir.
                   *
                   * `touch-none` selalu, bukan hanya saat diperbesar: tanpa itu
                   * peramban mengambil alih usapan jari untuk menggulir halaman
                   * dan seret elemen tidak pernah terjadi.
                   */
                  className={`relative w-full touch-none overflow-hidden rounded-lg border bg-muted/30 [container-type:inline-size] ${
                    tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
                  }`}
                  onClick={handleCanvasClick}
                  onPointerDown={beginPan}
                  onPointerMove={movePan}
                  onPointerUp={endPan}
                  onPointerCancel={endPan}
                >
                  {/* Wadah bergeser dan berskala; penanda dock dan anotasi ikut
                      di dalamnya supaya posisinya tetap sejajar dengan gambar. */}
                  <div
                    className='relative origin-top-left'
                    style={{
                      transform: `translate(${pan.x * 100}%, ${pan.y * 100}%) scale(${zoom})`,
                      width: '100%',
                    }}
                  >
                    <img
                      ref={imageRef}
                      data-map-image
                      src={map.mapImageUrl}
                      alt={t('master.mapAlt')}
                      className='block w-full select-none'
                      draggable={false}
                    />
                    <MapScene annotations={annotations} />
                    <AnnotationHitLayer
                      annotations={annotations}
                      selectedId={selectedAnnotationId}
                      onSelect={(id) => {
                        setSelectedAnnotationId(id)
                        if (id) setSelectedDockId(null)
                      }}
                      onPreview={(next) =>
                        setHistory((h) => ({ ...h, present: next }))
                      }
                      onCommit={apply}
                    />
                    {placed.map((dock) => (
                      <button
                        key={dock.id}
                        type='button'
                        aria-label={dock.dockCode}
                        aria-pressed={dock.id === selectedDockId}
                        className={
                          dock.id === selectedDockId
                            ? 'absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary px-2 py-0.5 font-medium text-primary-foreground ring-2 ring-offset-1 before:absolute before:-inset-1.5 before:content-[""]'
                            : 'absolute -translate-x-1/2 -translate-y-1/2 rounded-full border bg-background/90 px-2 py-0.5 font-medium shadow-sm before:absolute before:-inset-1.5 before:content-[""]'
                        }
                        style={{
                          left: `${dock.mapX * 100}%`,
                          top: `${dock.mapY * 100}%`,
                          // Pratinjau ukuran pin yang sama dengan tiket supir
                          // dan Denah Langsung — Admin melihat yang dilihat supir.
                          fontSize: pinFontSize(map.mapPinScale),
                        }}
                        onClick={(event) => {
                          event.stopPropagation()
                          setSelectedDockId(dock.id)
                          setSelectedAnnotationId(null)
                        }}
                      >
                        {dock.dockCode}
                      </button>
                    ))}
                  </div>

                  {/*
                   * Peta navigasi kecil saat diperbesar: tanpa ini Admin
                   * kehilangan arah — 200% menampilkan seperempat denah, dan
                   * tidak ada petunjuk bagian mana yang sedang dilihat.
                   */}
                  {zoom > 1 ? (
                    <div
                      aria-hidden
                      data-map-minimap
                      className='pointer-events-none absolute right-2 bottom-2 w-32 overflow-hidden rounded border bg-background/95 shadow-sm'
                    >
                      <img
                        src={map.mapImageUrl}
                        alt=''
                        className='block w-full opacity-80'
                      />
                      <div
                        className='absolute border-2 border-primary/70 bg-primary/10'
                        style={{
                          left: `${(-pan.x / zoom) * 100}%`,
                          top: `${(-pan.y / zoom) * 100}%`,
                          width: `${(1 / zoom) * 100}%`,
                          height: `${(1 / zoom) * 100}%`,
                        }}
                      />
                    </div>
                  ) : null}
                </div>
              </div>

              <div className='space-y-1 rounded-lg border bg-card p-2'>
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <p className='text-xs font-medium text-muted-foreground'>
                    {t('master.mapEditor.tool.pin')}
                  </p>
                  {unplaced.length > 0 ? (
                    <Badge variant='secondary'>
                      {t('master.mapUnplaced', { count: unplaced.length })}
                    </Badge>
                  ) : null}
                </div>
                <div className='flex flex-wrap gap-1'>
                  {docks.map((dock) => {
                    const hasPoint = dock.mapX !== null && dock.mapY !== null
                    const selected = dock.id === selectedDockId
                    return (
                      <Button
                        key={dock.id}
                        type='button'
                        data-testid={`dock-option-${dock.id}`}
                        data-placed={hasPoint ? 'true' : 'false'}
                        size='sm'
                        variant={selected ? 'default' : 'outline'}
                        /*
                         * Chip yang sudah punya titik diberi tanda centang dan
                         * chip yang belum tampil redup: sebelumnya keenam chip
                         * terlihat sama, sehingga Admin harus menghitung sendiri
                         * mana yang belum ditempatkan.
                         */
                        className={
                          hasPoint
                            ? undefined
                            : 'border-dashed text-muted-foreground'
                        }
                        aria-label={
                          hasPoint
                            ? dock.dockCode
                            : t('master.mapEditor.dockUnplaced', {
                                code: dock.dockCode,
                              })
                        }
                        onClick={() => {
                          setSelectedDockId(dock.id)
                          setSelectedAnnotationId(null)
                          // Dock yang dipilih bisa berada di luar pandangan saat
                          // denah diperbesar; tanpa memusatkan pandangan,
                          // tombolnya tampak tidak melakukan apa pun.
                          if (hasPoint && zoom > 1) {
                            setPan(
                              centerOn({ x: dock.mapX!, y: dock.mapY! }, zoom)
                            )
                          }
                        }}
                      >
                        <MapPin />
                        {dock.dockCode}
                        {hasPoint ? (
                          <Check className='size-3 opacity-70' aria-hidden />
                        ) : null}
                      </Button>
                    )
                  })}
                </div>
                {tool !== 'pin' ? (
                  <p className='text-xs text-muted-foreground'>
                    {t('master.mapEditor.pinHint')}
                  </p>
                ) : null}
              </div>
            </div>

            <MapProperties
              annotations={annotations}
              selectedId={selectedAnnotationId}
              selectedDock={selectedDock}
              pinScale={map?.mapPinScale ?? 100}
              savingPinScale={savingPinScale}
              onChangePinScale={onChangePinScale}
              onSelect={(id) => {
                setSelectedAnnotationId(id)
                if (id) setSelectedDockId(null)
              }}
              onDelete={deleteSelectedAnnotation}
              onToggleHidden={(id, hidden) =>
                apply(setAnnotationHidden(annotations, id, hidden))
              }
              onMoveLayer={(id, direction) =>
                apply(moveLayer(annotations, id, direction))
              }
              onChangeZoneBox={(box) => {
                if (!selectedAnnotationId) return
                apply(setZoneBox(annotations, selectedAnnotationId, box))
              }}
              onChangeText={(text: string) => {
                if (!selectedAnnotationId) return
                apply(updateLabelText(annotations, selectedAnnotationId, text))
              }}
              onChangeTextScale={(scale: number) => {
                if (!selectedAnnotationId) return
                apply(setLabelScale(annotations, selectedAnnotationId, scale))
              }}
              onChangeKind={(kind: ZoneKind) => {
                if (!selectedAnnotationId) return
                apply(applyZoneKind(annotations, selectedAnnotationId, kind))
              }}
              onChangeColor={(color: MapColor) => {
                if (!selectedAnnotationId) return
                apply(setZoneColor(annotations, selectedAnnotationId, color))
              }}
              onPlace={(dockId, point) =>
                onPlace?.(dockId, placePoint(point.x, point.y))
              }
              onRemovePoint={(dockId) => {
                onRemovePoint?.(dockId)
                setSelectedDockId(null)
              }}
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
