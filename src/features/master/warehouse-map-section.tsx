/**
 * Tab Peta: editor denah gudang.
 *
 * Komponen ini presentasional — gambar, peringatan, dan daftar dock yang belum
 * ditempatkan semuanya datang lewat prop. Yang memegang query dan mutasi adalah
 * container tab di `index.tsx`, supaya komponen ini bisa diuji tanpa query
 * client.
 */
import { useRef, useState } from 'react'
import { Loader2, MapPin, TriangleAlert, Upload } from 'lucide-react'
import type { WarehouseMapEditor } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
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
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ErrorBlock, LoadingBlock } from '@/components/query-state'

/** Nilai kolom angka: persen dengan satu desimal, kosong bila titik belum ada. */
function percentOf(value: number | null) {
  return value === null ? '' : Number((value * 100).toFixed(1))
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
  error?: unknown
}) {
  const t = useT()
  const [selectedDockId, setSelectedDockId] = useState<number | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const docks = map?.docks ?? []
  const unplaced = docks.filter(
    (dock) => dock.mapX === null || dock.mapY === null
  )
  const placed = docks.filter(
    (dock): dock is typeof dock & { mapX: number; mapY: number } =>
      dock.mapX !== null && dock.mapY !== null
  )
  const selectedDock = docks.find((dock) => dock.id === selectedDockId) ?? null

  function handleCanvasClick(event: React.MouseEvent<HTMLDivElement>) {
    if (!selectedDock || !onPlace) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    onPlace(
      selectedDock.id,
      placePoint(
        (event.clientX - rect.left) / rect.width,
        (event.clientY - rect.top) / rect.height
      )
    )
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
          <p className='text-sm text-muted-foreground'>
            {t('master.mapNoImage')}
          </p>
        ) : null}

        {map?.mapImageUrl ? (
          <>
            {unplaced.length > 0 ? (
              <div className='flex flex-wrap items-center gap-2'>
                <Badge variant='secondary'>
                  {t('master.mapUnplaced', { count: unplaced.length })}
                </Badge>
                {unplaced.map((dock) => (
                  <Badge key={dock.id} variant='outline'>
                    {dock.dockCode}
                  </Badge>
                ))}
              </div>
            ) : null}

            <p className='text-sm text-muted-foreground'>
              {selectedDock
                ? t('master.mapPlaceHint', { dock: selectedDock.dockCode })
                : t('master.mapSelectHint')}
            </p>

            {/* Klik di gambar adalah jalan pintas; kotak angka di bawah adalah
                jalan yang sama untuk keyboard dan penempatan presisi. */}
            <div
              data-testid='map-canvas'
              className='relative w-full cursor-crosshair overflow-hidden rounded-lg border'
              onClick={handleCanvasClick}
            >
              <img
                src={map.mapImageUrl}
                alt={t('master.mapAlt')}
                className='block w-full select-none'
                draggable={false}
              />
              {placed.map((dock) => (
                <button
                  key={dock.id}
                  type='button'
                  aria-label={dock.dockCode}
                  aria-pressed={dock.id === selectedDockId}
                  className={
                    dock.id === selectedDockId
                      ? 'absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground ring-2 ring-offset-1'
                      : 'absolute -translate-x-1/2 -translate-y-1/2 rounded-full border bg-background/90 px-2 py-0.5 text-xs font-medium'
                  }
                  style={{
                    left: `${dock.mapX * 100}%`,
                    top: `${dock.mapY * 100}%`,
                  }}
                  onClick={(event) => {
                    event.stopPropagation()
                    setSelectedDockId(dock.id)
                  }}
                >
                  {dock.dockCode}
                </button>
              ))}
            </div>

            {selectedDock ? (
              <div className='flex flex-wrap items-end gap-2'>
                <label className='grid gap-1 text-xs text-muted-foreground'>
                  {t('master.mapAxisX')}
                  <Input
                    type='number'
                    min={0}
                    max={100}
                    step={0.1}
                    className='w-24'
                    value={percentOf(selectedDock.mapX)}
                    onChange={(event) =>
                      onPlace?.(
                        selectedDock.id,
                        placePoint(
                          Number(event.target.value) / 100,
                          selectedDock.mapY ?? 0.5
                        )
                      )
                    }
                  />
                </label>
                <label className='grid gap-1 text-xs text-muted-foreground'>
                  {t('master.mapAxisY')}
                  <Input
                    type='number'
                    min={0}
                    max={100}
                    step={0.1}
                    className='w-24'
                    value={percentOf(selectedDock.mapY)}
                    onChange={(event) =>
                      onPlace?.(
                        selectedDock.id,
                        placePoint(
                          selectedDock.mapX ?? 0.5,
                          Number(event.target.value) / 100
                        )
                      )
                    }
                  />
                </label>
              </div>
            ) : null}

            <div className='flex flex-wrap items-center gap-2'>
              {docks.map((dock) => (
                <Button
                  key={dock.id}
                  type='button'
                  size='sm'
                  variant={dock.id === selectedDockId ? 'default' : 'outline'}
                  onClick={() => setSelectedDockId(dock.id)}
                >
                  <MapPin />
                  {dock.dockCode}
                </Button>
              ))}
              {selectedDock && selectedDock.mapX !== null ? (
                <Button
                  type='button'
                  size='sm'
                  variant='ghost'
                  onClick={() => {
                    onRemovePoint?.(selectedDock.id)
                    setSelectedDockId(null)
                  }}
                >
                  {t('master.mapRemovePoint')}
                </Button>
              ) : null}
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  )
}
