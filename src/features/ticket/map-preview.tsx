/**
 * Pratinjau besar denah gudang.
 *
 * Denah di tiket selebar kartu ponsel, dan kode dock sering hanya beberapa
 * piksel. Pratinjau ini memperbesar denah sampai seluruh layar supaya supir bisa
 * membaca tiap dock tanpa mencubit halaman tiket — mencubit halaman akan
 * memperbesar tombol dan teks lain juga, lalu harus dikembalikan.
 *
 * Zoom berpusat di jari/kursor, bukan di tengah: orang memperbesar tepat pada
 * bagian yang ingin ia baca, dan bagian itu harus tetap di bawah jarinya.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import type { WarehouseMap } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import { pinFontSize } from '@/lib/map-pin'
import {
  PREVIEW_MAX_ZOOM,
  PREVIEW_MIN_ZOOM,
  clampPan,
  clampZoom,
  fitSize,
  zoomAt,
  zoomIn,
  zoomOut,
  type ZoomPoint,
} from '@/lib/map-zoom'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { MapScene } from '@/features/live-map/map-scene'

/** Jarak dua jari di bawah ini dianggap bukan cubitan. */
const PINCH_MIN_DISTANCE = 12

type Size = { w: number; h: number }

export function WarehouseMapPreview({
  map,
  open,
  onOpenChange,
}: {
  map: WarehouseMap
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useT()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Tinggi dialog dipatok ke layar dan isinya dibuat tiga baris, supaya
          denah selalu mendapat sisa ruang tanpa membuat seluruh dialog bisa
          digulir — denah yang bisa digulir bersama tombolnya membuat seret
          pada denah ikut menggulir halaman. `sm:max-w-4xl` menimpa lebar
          bawaan DialogContent (32rem), yang terlalu sempit untuk denah. */}
      <DialogContent className='h-[92dvh] grid-rows-[auto_minmax(0,1fr)_auto] gap-3 p-4 sm:max-w-4xl sm:p-6'>
        <DialogHeader className='text-start'>
          <DialogTitle>{t('ticket.warehouseMap')}</DialogTitle>
          <DialogDescription className='text-xs sm:text-sm'>
            {t('ticket.warehouseMapZoomHint')}
          </DialogDescription>
        </DialogHeader>
        {/* Konten hanya ada saat dialog terbuka, jadi zoom selalu mulai dari
            ukuran awal setiap kali dibuka. */}
        <MapZoomViewport map={map} />
      </DialogContent>
    </Dialog>
  )
}

function MapZoomViewport({ map }: { map: WarehouseMap }) {
  const t = useT()
  const assigned = map.dockMapPoint.dockCode
  const frameRef = useRef<HTMLDivElement>(null)

  const [frame, setFrame] = useState<Size>({ w: 0, h: 0 })
  const [natural, setNatural] = useState<Size>({ w: 0, h: 0 })
  const [zoom, setZoom] = useState(PREVIEW_MIN_ZOOM)
  const [rawPan, setPan] = useState<ZoomPoint>({ x: 0, y: 0 })
  const [failed, setFailed] = useState(false)

  /** Ukuran gambar sesudah dipaskan ke bingkai. */
  const content = useMemo(() => {
    const fitted = fitSize(natural, frame)
    // Sebelum gambar termuat ukurannya belum diketahui; memakai ukuran bingkai
    // membuat penanda tidak sempat menumpuk di satu titik.
    if (fitted.w === 0 || fitted.h === 0) {
      return { w: frame.w, h: frame.h }
    }
    return fitted
  }, [natural, frame])

  // Geseran dijepit saat DIBACA, bukan lewat effect: bingkai berubah (mis.
  // ponsel diputar) atau gambar baru termuat, dan geseran lama bisa tiba-tiba
  // berada di luar batas. Menjepit di effect berarti satu render dengan denah
  // yang sudah keluar bingkai sempat tampil, lalu melompat kembali.
  const pan = clampPan(rawPan, zoom, content, frame)

  useLayoutEffect(() => {
    const node = frameRef.current
    if (!node) return
    const measure = () => {
      const rect = node.getBoundingClientRect()
      setFrame({ w: rect.width, h: rect.height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const focusFrom = (client: ZoomPoint) => {
    const rect = frameRef.current?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0 }
    return { x: client.x - rect.left, y: client.y - rect.top }
  }

  function changeZoom(next: number, focus?: ZoomPoint) {
    if (next === zoom) return
    const point = focus ?? {
      x: frame.w / 2,
      y: frame.h / 2,
    }
    setPan(zoomAt(pan, zoom, next, point, content, frame))
    setZoom(next)
  }

  /**
   * Roda mouse memperbesar di titik yang ditunjuk. `passive: false` dan
   * pemasangan manual wajib: React mendaftarkan `wheel` sebagai pendengar
   * pasif, sehingga `preventDefault` diabaikan dan dialog ikut tergulir.
   */
  useEffect(() => {
    const node = frameRef.current
    if (!node) return

    function onWheel(event: WheelEvent) {
      const next = event.deltaY < 0 ? zoomIn(zoom) : zoomOut(zoom)
      if (next === zoom) return
      event.preventDefault()
      const rect = node!.getBoundingClientRect()
      const point = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      }
      setPan(zoomAt(pan, zoom, next, point, content, frame))
      setZoom(next)
    }

    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [pan, zoom, content, frame])

  /**
   * Satu jari menyeret pandangan, dua jari mencubit.
   *
   * Kedua gerakan ditangani sendiri lewat Pointer Events, bukan CSS
   * `overflow: scroll`: yang digeser adalah gambar ber-skala, dan menggulir
   * wadah akan memindahkan gambar tanpa mengubah zoom — dua perilaku berbeda
   * untuk gerakan yang sama membingungkan.
   */
  const pointers = useRef(new Map<number, ZoomPoint>())
  const gesture = useRef<
    | { kind: 'drag'; start: ZoomPoint; pan: ZoomPoint }
    | {
        kind: 'pinch'
        startDistance: number
        startZoom: number
        startPan: ZoomPoint
        startMid: ZoomPoint
      }
    | null
  >(null)

  const distance = (a: ZoomPoint, b: ZoomPoint) =>
    Math.hypot(a.x - b.x, a.y - b.y)

  const midpoint = (a: ZoomPoint, b: ZoomPoint) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  })

  function startGesture() {
    const points = [...pointers.current.values()]
    if (points.length === 1) {
      gesture.current = { kind: 'drag', start: points[0], pan }
      return
    }
    if (points.length === 2) {
      const [a, b] = points
      const startDistance = distance(a, b)
      if (startDistance < PINCH_MIN_DISTANCE) {
        gesture.current = null
        return
      }
      gesture.current = {
        kind: 'pinch',
        startDistance,
        startZoom: zoom,
        startPan: pan,
        // `midpoint` sudah dalam koordinat layar, sama seperti `focusFrom`
        // menerima; tidak perlu diubah dulu.
        startMid: focusFrom(midpoint(a, b)),
      }
    }
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    })
    startGesture()
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    })

    const current = gesture.current
    if (!current) return
    const points = [...pointers.current.values()]

    if (current.kind === 'drag') {
      if (points.length !== 1) return
      const point = points[0]
      setPan(
        clampPan(
          {
            x: current.pan.x + (point.x - current.start.x),
            y: current.pan.y + (point.y - current.start.y),
          },
          zoom,
          content,
          frame
        )
      )
      return
    }

    if (points.length !== 2) return
    const [a, b] = points
    const nextDistance = distance(a, b)
    if (nextDistance < PINCH_MIN_DISTANCE) return

    const nextZoom = clampZoom(
      (current.startZoom * nextDistance) / current.startDistance
    )
    const mid = midpoint(a, b)
    const nextMid = focusFrom(mid)
    // Titik yang semula di bawah jari tetap di bawah jari, lalu seluruh isi
    // ikut bergeser bila kedua jari berpindah tempat bersama-sama.
    const panned = zoomAt(
      current.startPan,
      current.startZoom,
      nextZoom,
      current.startMid,
      content,
      frame
    )
    setPan(
      clampPan(
        {
          x: panned.x + (nextMid.x - current.startMid.x),
          y: panned.y + (nextMid.y - current.startMid.y),
        },
        nextZoom,
        content,
        frame
      )
    )
    setZoom(nextZoom)
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId)
    // Sisa satu jari setelah cubitan berakhir: mulai seret dari posisi
    // terakhir, bukan melanjutkan angka cubitan yang sudah tidak berlaku.
    if (pointers.current.size === 0) gesture.current = null
    else startGesture()
  }

  /**
   * Panah menggeser pandangan saat diperbesar.
   *
   * Tombol zoom memperbesar tepat di tengah, jadi tanpa ini pengguna papan
   * ketik hanya bisa melihat bagian tengah denah pada zoom 4x dan tidak punya
   * cara mencapai tepinya.
   */
  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    // 15% dari sisi terpendek; lantai 40px menjaga langkah tetap terasa di
    // layar pendek (mis. ponsel mendatar) yang bingkainya hanya beberapa puluh
    // piksel tinggi.
    const step = Math.max(40, Math.min(frame.w, frame.h) * 0.15)
    const delta =
      event.key === 'ArrowLeft'
        ? { x: step, y: 0 }
        : event.key === 'ArrowRight'
          ? { x: -step, y: 0 }
          : event.key === 'ArrowUp'
            ? { x: 0, y: step }
            : event.key === 'ArrowDown'
              ? { x: 0, y: -step }
              : null
    if (!delta) return
    event.preventDefault()
    setPan(
      clampPan({ x: pan.x + delta.x, y: pan.y + delta.y }, zoom, content, frame)
    )
  }

  return (
    <>
      <div
        ref={frameRef}
        data-testid='map-preview-frame'
        role='group'
        aria-label={t('ticket.warehouseMap')}
        tabIndex={0}
        className={cn(
          'relative min-h-0 w-full touch-none overflow-hidden rounded-lg border bg-muted/30 outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50',
          zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        {/* Wadah seukuran gambar terpasang, dipusatkan lalu diskalakan dari
            titik tengah. Penanda dock berada di dalamnya supaya posisinya ikut
            bergerak dan membesar bersama gambar. */}
        <div
          className='[container-type:inline-size] absolute top-1/2 left-1/2 origin-center'
          style={{
            width: `${content.w}px`,
            height: `${content.h}px`,
            transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {failed ? (
            <p className='flex h-full w-full items-center justify-center px-6 text-center text-sm text-muted-foreground'>
              {t('ticket.warehouseMapUnavailable')}
            </p>
          ) : (
            <>
              <img
                src={map.mapImageUrl}
                alt={t('ticket.warehouseMapAlt')}
                className='block h-full w-full'
                draggable={false}
                onLoad={(event) =>
                  setNatural({
                    w: event.currentTarget.naturalWidth,
                    h: event.currentTarget.naturalHeight,
                  })
                }
                onError={() => setFailed(true)}
              />
              <MapScene annotations={map.annotations} />
              {map.docks.map((dock) => {
                const isAssigned = dock.dockCode === assigned
                return (
                  <span
                    key={dock.dockCode}
                    data-testid={
                      isAssigned ? 'preview-dock-assigned' : 'preview-dock'
                    }
                    aria-label={`Dock ${dock.dockCode}`}
                    className={cn(
                      'absolute -translate-x-1/2 -translate-y-1/2 rounded-full px-1.5 py-0.5 font-semibold',
                      isAssigned
                        ? 'bg-primary text-primary-foreground ring-2 ring-background'
                        : 'bg-foreground/60 text-background'
                    )}
                    style={{
                      left: `${dock.x * 100}%`,
                      top: `${dock.y * 100}%`,
                      fontSize: pinFontSize(map.pinScale),
                    }}
                  >
                    {dock.dockCode}
                  </span>
                )
              })}
            </>
          )}
        </div>
      </div>

      <div className='space-y-2'>
        {/* Kode dock tetap terbaca tanpa harus mencari warnanya di denah. */}
        <p className='truncate text-sm' data-testid='preview-dock-code'>
          {t('ticket.yourDock', { code: assigned })}
        </p>
        <div className='flex items-center justify-center gap-1'>
          <Button
            type='button'
            variant='outline'
            size='icon'
            className='size-11'
            aria-label={t('ticket.zoomOut')}
            disabled={zoom <= PREVIEW_MIN_ZOOM}
            onClick={() => changeZoom(zoomOut(zoom))}
          >
            <ZoomOut />
          </Button>
          <span
            aria-live='polite'
            className='w-14 text-center text-xs text-muted-foreground tabular-nums'
          >
            {t('ticket.zoomLevel', { percent: Math.round(zoom * 100) })}
          </span>
          <Button
            type='button'
            variant='outline'
            size='icon'
            className='size-11'
            aria-label={t('ticket.zoomIn')}
            disabled={zoom >= PREVIEW_MAX_ZOOM}
            onClick={() => changeZoom(zoomIn(zoom))}
          >
            <ZoomIn />
          </Button>
          <Button
            type='button'
            variant='outline'
            size='icon'
            className='size-11'
            aria-label={t('ticket.zoomReset')}
            disabled={zoom <= PREVIEW_MIN_ZOOM}
            onClick={() => {
              setZoom(PREVIEW_MIN_ZOOM)
              setPan({ x: 0, y: 0 })
            }}
          >
            <Maximize2 />
          </Button>
        </div>
      </div>
    </>
  )
}
