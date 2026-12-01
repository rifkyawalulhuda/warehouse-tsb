import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { AlertTriangle, ExternalLink, Truck } from 'lucide-react'
import { toast } from 'sonner'
import { apiErrorMessage } from '@/lib/api/client'
import {
  fetchOpsMap,
  fetchWarehouses,
  finishProcess,
  startProcess,
} from '@/lib/api/endpoints'
import type { OpsMapDock } from '@/lib/api/types'
import { formatTime } from '@/lib/format'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { useNow } from '@/hooks/use-now'
import { useRealtimeSync } from '@/hooks/use-realtime'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Main } from '@/components/layout/main'
import { PageHeader } from '@/components/page-header'
import { ErrorBlock, LoadingBlock } from '@/components/query-state'
import { activityLabel } from './labels'
import {
  MapCanvas,
  MapEmpty,
  MapLegend,
  MapMarker,
  type LegendItem,
} from './map-canvas'
import {
  dockTone,
  dockStateLabelKeys,
  opsMapCounts,
  placedDocks,
  unplacedDocks,
} from './model'

type PendingAction = { kind: 'start' | 'finish'; dock: OpsMapDock }

/**
 * Denah hidup untuk Admin dan Checker.
 *
 * Status setiap dock dihitung server dari booking yang menempatinya — bukan
 * dari cache `docks.current_status` yang dipelihara manual di empat tempat.
 * Klik penanda membuka panel truk dengan aksi mulai/selesai, karena itulah
 * satu-satunya hal yang membuat peta berguna di tengah kerja, bukan sekadar
 * hiasan.
 */
export function LiveMapPage() {
  useRealtimeSync()
  const t = useT()
  const queryClient = useQueryClient()

  const warehouses = useQuery({
    queryKey: ['master', 'warehouses'],
    queryFn: fetchWarehouses,
  })
  const [chosen, setChosen] = useState<number | null>(null)
  const activeId = chosen ?? warehouses.data?.[0]?.id ?? null

  const map = useQuery({
    queryKey: ['map', 'ops', activeId],
    queryFn: () => fetchOpsMap(activeId!),
    enabled: activeId !== null,
  })

  const serving = (map.data?.docks ?? []).some(
    (dock) => dock.booking?.status === 'IN_PROGRESS'
  )
  useNow(30_000, serving)

  const [selected, setSelected] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingAction | null>(null)

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['map'] })
    void queryClient.invalidateQueries({ queryKey: ['ops'] })
    void queryClient.invalidateQueries({ queryKey: ['bookings'] })
  }

  const start = useMutation({
    mutationFn: (bookingId: string) => startProcess(bookingId),
    onSuccess: () => {
      toast.success(t('map.startToast'))
      setPending(null)
      invalidate()
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  })

  const finish = useMutation({
    mutationFn: (bookingId: string) => finishProcess(bookingId),
    onSuccess: () => {
      toast.success(t('map.finishToast'))
      setPending(null)
      invalidate()
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  })

  const header = (
    <PageHeader
      title={t('map.title')}
      description={t('map.description')}
      actions={
        warehouses.data && warehouses.data.length > 1 ? (
          <label className='flex items-center gap-2 text-sm'>
            <span className='text-muted-foreground'>{t('map.warehouse')}</span>
            <select
              className='h-11 rounded-md border bg-background px-2 text-sm sm:h-9'
              aria-label={t('map.warehouseAria')}
              value={activeId ?? ''}
              onChange={(event) => {
                setSelected(null)
                setChosen(Number(event.target.value))
              }}
            >
              {warehouses.data.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                </option>
              ))}
            </select>
          </label>
        ) : null
      }
    />
  )

  if (warehouses.isPending) return <LoadingBlock label={t('map.loading')} />
  if (warehouses.isError)
    return (
      <ErrorBlock
        error={warehouses.error}
        onRetry={() => void warehouses.refetch()}
      />
    )

  if (warehouses.data.length === 0) {
    return (
      <Main className='flex flex-1 flex-col gap-6'>
        {header}
        <MapEmpty
          title={t('map.noWarehouseTitle')}
          body={t('map.noWarehouseBody')}
        />
      </Main>
    )
  }

  if (map.isPending) return <LoadingBlock label={t('map.loading')} />
  if (map.isError)
    return <ErrorBlock error={map.error} onRetry={() => void map.refetch()} />

  const data = map.data
  const counts = opsMapCounts(data.docks)
  const placed = placedDocks(data.docks)
  const unplaced = unplacedDocks(data.docks)
  const selectedDock =
    data.docks.find((dock) => dock.dockCode === selected) ?? null

  const legend: LegendItem[] = [
    { tone: 'available', label: t('map.state.available') },
    { tone: 'occupied', label: t('map.state.occupied') },
    { tone: 'maintenance', label: t('map.state.maintenance') },
  ]

  return (
    <Main className='flex flex-1 flex-col gap-6'>
      {header}

      {data.mapPointsStale && (
        <div
          role='status'
          className='border-warning/40 bg-warning/10 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm'
        >
          <AlertTriangle className='text-warning size-4 shrink-0' aria-hidden />
          <p className='flex-1'>{t('map.staleWarning')}</p>
          <Button asChild variant='outline' size='sm'>
            <Link to='/master'>
              {t('map.staleAction')}
              <ExternalLink className='ms-1 size-3.5' aria-hidden />
            </Link>
          </Button>
        </div>
      )}

      {unplaced.length > 0 && (
        <p className='text-xs text-muted-foreground'>
          <span className='font-medium text-foreground'>
            {t('map.unplaced', { count: unplaced.length })}
          </span>{' '}
          — {t('map.unplacedHint')}
        </p>
      )}

      <div className='grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]'>
        <div className='flex flex-col gap-3'>
          {!data.mapImageUrl ? (
            <MapEmpty title={t('map.noMapTitle')} body={t('map.noMapBody')} />
          ) : data.docks.length === 0 ? (
            <MapEmpty
              title={t('map.noDocksTitle')}
              body={t('map.noDocksBody')}
            />
          ) : placed.length === 0 ? (
            <MapEmpty
              title={t('map.noPlacedTitle')}
              body={t('map.noPlacedBody')}
            />
          ) : (
            <>
              <MapCanvas
                imageUrl={data.mapImageUrl}
                alt={t('map.alt', { name: data.warehouse.name })}
                annotations={data.annotations}
              >
                {placed.map((dock) => {
                  const tone = dockTone(dock)
                  return (
                    <MapMarker
                      key={dock.id}
                      x={dock.x}
                      y={dock.y}
                      label={dock.dockCode}
                      tone={tone}
                      pinScale={data.pinScale}
                      pressed={selected === dock.dockCode}
                      ariaLabel={t('map.markerAria', {
                        code: dock.dockCode,
                        state: t(dockStateLabelKeys[dock.state]),
                      })}
                      onClick={() =>
                        setSelected((current) =>
                          current === dock.dockCode ? null : dock.dockCode
                        )
                      }
                    />
                  )
                })}
              </MapCanvas>
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <MapLegend items={legend} />
                <p className='text-xs text-muted-foreground'>
                  {t('map.summary', {
                    available: counts.available,
                    occupied: counts.occupied,
                    maintenance: counts.maintenance,
                  })}
                </p>
              </div>
            </>
          )}
        </div>

        <DockPanel
          dock={selectedDock}
          onClose={() => setSelected(null)}
          onStart={(dock) => setPending({ kind: 'start', dock })}
          onFinish={(dock) => setPending({ kind: 'finish', dock })}
          busy={start.isPending || finish.isPending}
        />
      </div>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={
          pending?.kind === 'start'
            ? t('map.confirmStartTitle')
            : t('map.confirmFinishTitle')
        }
        desc={
          pending ? (
            <div className='space-y-2'>
              <p>
                {pending.kind === 'start'
                  ? t('map.confirmStartBody')
                  : t('map.confirmFinishBody')}
              </p>
              {pending.dock.booking && (
                <div className='rounded-md border bg-muted/50 p-3 text-xs'>
                  <p className='font-mono text-sm font-semibold text-foreground'>
                    {pending.dock.booking.bookingCode}
                  </p>
                  <p className='mt-1 text-foreground'>
                    Dock {pending.dock.dockCode}
                    {pending.dock.booking.licensePlate
                      ? ` · ${pending.dock.booking.licensePlate}`
                      : ''}
                  </p>
                  <p className='mt-0.5'>{pending.dock.booking.customerName}</p>
                </div>
              )}
            </div>
          ) : (
            ''
          )
        }
        confirmText={
          pending?.kind === 'start'
            ? t('map.confirmStart')
            : t('map.confirmFinish')
        }
        cancelBtnText={t('map.cancel')}
        isLoading={start.isPending || finish.isPending}
        handleConfirm={() => {
          if (!pending?.dock.booking) return
          if (pending.kind === 'start') start.mutate(pending.dock.booking.id)
          else finish.mutate(pending.dock.booking.id)
        }}
      />
    </Main>
  )
}

function DockPanel({
  dock,
  onClose,
  onStart,
  onFinish,
  busy,
}: {
  dock: OpsMapDock | null
  onClose: () => void
  onStart: (dock: OpsMapDock) => void
  onFinish: (dock: OpsMapDock) => void
  busy: boolean
}) {
  const t = useT()

  if (!dock) {
    return (
      <Card className='hidden xl:block'>
        <CardHeader>
          <CardTitle className='text-sm font-medium text-muted-foreground'>
            {t('map.panel.title', { code: '—' })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className='flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground'>
            <Truck className='size-7' aria-hidden />
            <p>{t('map.noPlacedBody')}</p>
          </div>
        </CardContent>
      </Card>
    )
  }

  const booking = dock.booking

  return (
    <Card className='h-fit'>
      <CardHeader className='flex-row items-start justify-between gap-2'>
        <CardTitle className='text-base'>
          {t('map.panel.title', { code: dock.dockCode })}
        </CardTitle>
        <Button variant='ghost' size='sm' onClick={onClose}>
          {t('map.panel.close')}
        </Button>
      </CardHeader>
      <CardContent className='flex flex-col gap-3 text-sm'>
        <div className='flex flex-wrap gap-1.5'>
          <Badge
            variant='secondary'
            className={cn(
              dock.state === 'OCCUPIED' && 'bg-primary text-primary-foreground'
            )}
          >
            {t(dockStateLabelKeys[dock.state])}
          </Badge>
          {dock.maintenance && (
            <Badge variant='outline'>{t('map.state.maintenance')}</Badge>
          )}
          <Badge variant='outline'>
            {activityLabel(t, dock.allowedActivity)}
          </Badge>
        </div>

        {!booking ? (
          <p className='text-muted-foreground'>
            {dock.maintenance
              ? t('map.panel.maintenance')
              : t('map.panel.empty')}
          </p>
        ) : (
          <>
            <dl className='grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5'>
              <dt className='text-muted-foreground'>{t('map.panel.code')}</dt>
              <dd className='font-mono font-semibold'>{booking.bookingCode}</dd>
              <dt className='text-muted-foreground'>{t('map.panel.plate')}</dt>
              <dd>{booking.licensePlate ?? '—'}</dd>
              <dt className='text-muted-foreground'>{t('map.panel.driver')}</dt>
              <dd>{booking.driverName ?? '—'}</dd>
              <dt className='text-muted-foreground'>
                {t('map.panel.customer')}
              </dt>
              <dd>{booking.customerName}</dd>
              <dt className='text-muted-foreground'>{t('map.panel.truck')}</dt>
              <dd>{booking.truckName}</dd>
              <dt className='text-muted-foreground'>{t('map.panel.window')}</dt>
              <dd className='tabular-nums'>
                {formatTime(booking.startTime)}–{formatTime(booking.endTime)}
              </dd>
              {booking.dockAssignedAt && (
                <>
                  <dt className='text-muted-foreground'>
                    {t('map.panel.since', { time: '' })}
                  </dt>
                  <dd className='tabular-nums'>
                    {formatTime(booking.dockAssignedAt)}
                  </dd>
                </>
              )}
            </dl>

            <div className='flex flex-col gap-2'>
              {booking.status === 'DOCK_ASSIGNED' && (
                <Button onClick={() => onStart(dock)} disabled={busy}>
                  {t('map.panel.start')}
                </Button>
              )}
              {booking.status === 'IN_PROGRESS' && (
                <Button onClick={() => onFinish(dock)} disabled={busy}>
                  {t('map.panel.finish')}
                </Button>
              )}
              <Button asChild variant='outline'>
                <Link
                  to='/bookings/$bookingId'
                  params={{ bookingId: booking.id }}
                >
                  {t('map.panel.viewBooking')}
                </Link>
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
