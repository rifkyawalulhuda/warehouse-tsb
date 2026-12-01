import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Truck } from 'lucide-react'
import {
  fetchCustomerMap,
  fetchCustomerMapWarehouses,
} from '@/lib/api/endpoints'
import type { CustomerMapDock } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { useRealtimeSync } from '@/hooks/use-realtime'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Main } from '@/components/layout/main'
import { PageHeader } from '@/components/page-header'
import { ErrorBlock, LoadingBlock } from '@/components/query-state'
import {
  MapCanvas,
  MapEmpty,
  MapLegend,
  MapMarker,
  type LegendItem,
} from './map-canvas'
import {
  customerMapCounts,
  dockTone,
  dockStateLabelKeys,
  placedDocks,
} from './model'

/**
 * Denah untuk Customer: "truk saya di mana".
 *
 * Peta ini sengaja TIDAK memakai payload staf lalu menyaringnya. Payload ini
 * dibangun terpisah di server, sehingga menambah satu field ke select staf
 * tidak otomatis membocorkannya ke sini. Dock milik customer lain hanya
 * membawa status — tanpa plat, supir, atau perusahaan.
 *
 * Tidak ada aksi di sini: customer tidak memindahkan truknya sendiri.
 */
export function CustomerMapPage() {
  useRealtimeSync()
  const t = useT()

  const warehouses = useQuery({
    queryKey: ['map', 'warehouses'],
    queryFn: fetchCustomerMapWarehouses,
  })
  const [chosen, setChosen] = useState<number | null>(null)
  const activeId = chosen ?? warehouses.data?.[0]?.id ?? null

  const map = useQuery({
    queryKey: ['map', 'customer', activeId],
    queryFn: () => fetchCustomerMap(activeId!),
    enabled: activeId !== null,
  })

  const [selected, setSelected] = useState<string | null>(null)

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
  const counts = customerMapCounts(data.docks)
  const placed = placedDocks(data.docks)
  const selectedDock =
    data.docks.find((dock) => dock.dockCode === selected) ?? null
  const mineDock = data.docks.find((dock) => dock.mine) ?? null

  const legend: LegendItem[] = [
    ...(counts.mine > 0
      ? [{ tone: 'mine' as const, label: t('map.state.mine') }]
      : []),
    { tone: 'available', label: t('map.state.available') },
    { tone: 'occupied', label: t('map.state.occupied') },
    { tone: 'maintenance', label: t('map.state.maintenance') },
  ]

  return (
    <Main className='flex flex-1 flex-col gap-6'>
      {header}

      {mineDock ? (
        <div
          role='status'
          className='flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm'
        >
          <Truck className='size-4 shrink-0 text-primary' aria-hidden />
          <p>
            <span className='font-medium'>{t('map.customer.mineTitle')}</span> —{' '}
            {t('map.customer.mineBody')} (
            {t('map.panel.title', { code: mineDock.dockCode })})
          </p>
        </div>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('map.customer.noTruck')}
        </p>
      )}

      <div className='grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]'>
        <div className='flex flex-col gap-3'>
          {!data.mapImageUrl ? (
            <MapEmpty title={t('map.noMapTitle')} body={t('map.noMapBody')} />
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
                      key={dock.dockCode}
                      x={dock.x}
                      y={dock.y}
                      label={dock.dockCode}
                      tone={tone}
                      pinScale={data.pinScale}
                      pressed={selected === dock.dockCode}
                      ariaLabel={
                        dock.mine
                          ? t('map.markerAriaMine', {
                              code: dock.dockCode,
                              state: t(dockStateLabelKeys[dock.state]),
                            })
                          : dock.state === 'OCCUPIED'
                            ? t('map.markerAriaOccupied', {
                                code: dock.dockCode,
                              })
                            : t('map.markerAria', {
                                code: dock.dockCode,
                                state: t(dockStateLabelKeys[dock.state]),
                              })
                      }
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
                  {t('map.summaryCustomer', {
                    available: counts.available,
                    occupied: counts.occupied,
                  })}
                </p>
              </div>
            </>
          )}
        </div>

        <CustomerDockPanel
          dock={selectedDock}
          onClose={() => setSelected(null)}
        />
      </div>
    </Main>
  )
}

/**
 * Panel detail untuk customer.
 *
 * Dock milik orang lain hanya menyebut "dipakai" — tidak ada kode booking,
 * plat, atau nama. Itu bukan penyembunyian kosmetik: datanya memang tidak
 * pernah dikirim server.
 */
function CustomerDockPanel({
  dock,
  onClose,
}: {
  dock: CustomerMapDock | null
  onClose: () => void
}) {
  const t = useT()

  if (!dock) {
    return (
      <Card className='hidden h-fit xl:block'>
        <CardContent className='pt-6'>
          <p className='py-6 text-center text-sm text-muted-foreground'>
            {t('map.customer.noTruck')}
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className='h-fit'>
      <CardHeader className='flex-row items-start justify-between gap-2'>
        <CardTitle className='text-base'>
          {t('map.panel.title', { code: dock.dockCode })}
        </CardTitle>
        <button
          type='button'
          className='rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted'
          onClick={onClose}
        >
          {t('map.panel.close')}
        </button>
      </CardHeader>
      <CardContent className='flex flex-col gap-3 text-sm'>
        <div className='flex flex-wrap gap-1.5'>
          <Badge
            variant='secondary'
            className={cn(dock.mine && 'bg-primary text-primary-foreground')}
          >
            {dock.mine
              ? t('map.state.mine')
              : t(dockStateLabelKeys[dock.state])}
          </Badge>
          {dock.areaName && <Badge variant='outline'>{dock.areaName}</Badge>}
        </div>

        {dock.mine && dock.bookingCode ? (
          <dl className='grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5'>
            <dt className='text-muted-foreground'>{t('map.panel.code')}</dt>
            <dd className='font-mono font-semibold'>{dock.bookingCode}</dd>
            {dock.activityType && (
              <>
                <dt className='text-muted-foreground'>
                  {t('map.panel.activity')}
                </dt>
                <dd>
                  {dock.activityType === 'LOADING'
                    ? t('dock.activityLoading')
                    : t('dock.activityUnloading')}
                </dd>
              </>
            )}
          </dl>
        ) : dock.state === 'OCCUPIED' ? (
          <p className='text-muted-foreground'>
            {t('map.customer.occupiedOther')}
          </p>
        ) : (
          <p className='text-muted-foreground'>
            {dock.maintenance
              ? t('map.panel.maintenance')
              : t('map.panel.empty')}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
