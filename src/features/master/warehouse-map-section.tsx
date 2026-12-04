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
  Loader2,
  MapPin,
  Save,
  TriangleAlert,
  Upload,
  Warehouse,
} from 'lucide-react'
import type { WarehouseMapEditor } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import type { MapAnnotation, MapColor, ZoneKind } from '@/lib/map-annotations'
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
  redo,
  removeAnnotation,
  setLabelScale,
  setZoneColor,
  setZoneKind as applyZoneKind,
  undo,
  updateLabelText,
  type History,
} from './annotation-editor-model'
import {
  clampPan,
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

  const saved = map?.annotations ?? []
  const [history, setHistory] = useState<History>(() => initHistory(saved))
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<
    string | null
  >(null)
  const [tool, setTool] = useState<EditorTool>('select')
  const [zoneKind, setZoneKind] = useState<ZoneKind>('LOADING')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<Pan>({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; pan: Pan } | null>(null)
  const frameRef = useRef<HTMLDivElement | null>(null)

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
    // `saved` sengaja tidak masuk dependensi: ia berubah setiap refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey])

  const annotations = history.present
  const dirty = isDirty(history, saved)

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

  /** Titik klik dalam koordinat gambar, memperhitungkan zoom dan geseran. */
  function pointFromEvent(event: React.MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    const localX = (event.clientX - rect.left) / rect.width
    const localY = (event.clientY - rect.top) / rect.height
    return placePoint((localX - pan.x) / zoom, (localY - pan.y) / zoom)
  }

  function handleCanvasClick(event: React.MouseEvent<HTMLDivElement>) {
    const point = pointFromEvent(event)
    if (!point) return

    if (tool === 'zone') {
      const next = addZone(annotations, zoneKind, point)
      if (next.length === annotations.length) return
      apply(next)
      setSelectedAnnotationId(next[next.length - 1]?.id ?? null)
      setSelectedDockId(null)
      return
    }

    if (tool === 'text') {
      const next = addLabel(annotations, t('master.mapEditor.newText'), point)
      if (next.length === annotations.length) return
      apply(next)
      setSelectedAnnotationId(next[next.length - 1]?.id ?? null)
      setSelectedDockId(null)
      return
    }

    // Hanya alat Pin yang boleh memindahkan dock. Sebelumnya klik kosong
    // memindahkan dock yang sedang terpilih, sehingga Admin yang bermaksud
    // membatalkan pilihan diam-diam merelokasi dock.
    if (tool === 'pin' && selectedDock && onPlace) {
      onPlace(selectedDock.id, point)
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
   * Tombol Delete menghapus elemen yang sedang dipilih.
   *
   * Pendengar dipasang di `window`, bukan di kanvas atau elemen anotasi:
   * `begin()` memanggil `preventDefault()` supaya seret tidak memilih teks,
   * sehingga elemen yang diklik TIDAK menerima fokus dan `onKeyDown` di sana
   * tidak akan pernah berjalan. Selama ada elemen terpilih, Admin cukup
   * menekan Delete tanpa memedulikan di mana fokus berada.
   *
   * Kolom teks dikecualikan: saat Admin menyunting label, Delete dan Backspace
   * harus menghapus huruf, bukan menghapus elemen yang sedang disunting.
   * Backspace ikut ditangani karena papan ketik tanpa tombol Delete
   * (umumnya di laptop) mengirim Backspace.
   */
  useEffect(() => {
    if (!selectedAnnotationId) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      if (isEditableTarget(event.target)) return
      // Tanpa ini, Backspace di sebagian peramban menavigasi ke halaman
      // sebelumnya dan pekerjaan yang belum disimpan hilang.
      event.preventDefault()
      deleteSelectedAnnotation()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // `deleteSelectedAnnotation` memakai `selectedAnnotationId` dari render
    // yang sama; mendaftarkannya ulang hanya perlu saat pilihan berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAnnotationId])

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
            onValueChange={(value) => onPickWarehouse?.(Number(value))}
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

          {/* Simpan dijauhkan dari alat lain dan selalu di ujung kanan: dengan
              tata letak tiga panel, tombol ini yang paling sering dicari. */}
          <div className='ml-auto flex items-center gap-2'>
            {dirty ? (
              <span className='text-xs text-muted-foreground'>
                {t('master.mapEditor.unsaved')}
              </span>
            ) : null}
            <Button
              type='button'
              disabled={!dirty || savingAnnotations}
              onClick={() => onSaveAnnotations?.(annotations)}
            >
              {savingAnnotations ? (
                <Loader2 className='animate-spin' />
              ) : (
                <Save />
              )}
              {t('master.mapEditor.save')}
            </Button>
          </div>
        </div>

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
          <div className='grid gap-4 lg:grid-cols-[13rem_minmax(0,1fr)_15rem]'>
            <div className='space-y-3'>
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

              {/* Daftar dock ada di panel alat, bukan di bawah kanvas: dengan
                  kanvas yang memenuhi lebar, daftar di bawahnya berada di luar
                  pandangan setiap kali Admin perlu memilih dock. */}
              <div className='space-y-1 rounded-lg border bg-card p-3'>
                <p className='text-xs font-medium text-muted-foreground'>
                  {t('master.mapEditor.tool.pin')}
                </p>
                {unplaced.length > 0 ? (
                  <Badge variant='secondary' className='mb-1'>
                    {t('master.mapUnplaced', { count: unplaced.length })}
                  </Badge>
                ) : null}
                {tool !== 'pin' ? (
                  <p className='text-xs text-muted-foreground'>
                    {t('master.mapEditor.pinHint')}
                  </p>
                ) : null}
                <div className='flex flex-wrap gap-1'>
                  {docks.map((dock) => (
                    <Button
                      key={dock.id}
                      type='button'
                      data-testid={`dock-option-${dock.id}`}
                      size='sm'
                      variant={
                        dock.id === selectedDockId ? 'default' : 'outline'
                      }
                      onClick={() => {
                        setSelectedDockId(dock.id)
                        setSelectedAnnotationId(null)
                      }}
                    >
                      <MapPin />
                      {dock.dockCode}
                    </Button>
                  ))}
                </div>
              </div>
            </div>

            <div
              ref={frameRef}
              data-testid='map-canvas'
              data-map-frame
              data-zoom={zoom}
              className={`relative w-full overflow-hidden rounded-lg border bg-muted/30 ${
                tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
              }`}
              style={{ touchAction: zoom > 1 ? 'none' : undefined }}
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
                        ? 'absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary px-2 py-0.5 font-medium text-primary-foreground ring-2 ring-offset-1'
                        : 'absolute -translate-x-1/2 -translate-y-1/2 rounded-full border bg-background/90 px-2 py-0.5 font-medium'
                    }
                    style={{
                      left: `${dock.mapX * 100}%`,
                      top: `${dock.mapY * 100}%`,
                      // Pratinjau ukuran pin yang sama dengan tiket supir dan
                      // Denah Langsung — Admin melihat yang akan dilihat supir.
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
            </div>

            <MapProperties
              annotations={annotations}
              selectedId={selectedAnnotationId}
              selectedDock={selectedDock}
              pinScale={map?.mapPinScale ?? 100}
              savingPinScale={savingPinScale}
              onChangePinScale={onChangePinScale}
              onDelete={deleteSelectedAnnotation}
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
