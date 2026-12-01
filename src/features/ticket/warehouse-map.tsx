/**
 * Denah gudang pada tiket supir.
 *
 * Semua dock yang sudah ditempatkan ditampilkan, bukan hanya yang ditugaskan:
 * supir perlu mencocokkan kode di tiket dengan posisi di denah, dan satu titik
 * sendirian tidak memberi patokan apa pun. Yang ditugaskan diberi warna
 * berbeda supaya matanya langsung jatuh ke sana.
 *
 * Penyorotan memakai kode dock, bukan perbandingan koordinat: dua dock bisa
 * ditaruh di titik yang sama persis, dan membandingkan angka akan menyorot
 * keduanya.
 */
import type { WarehouseMap } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import { pinFontSize } from '@/lib/map-pin'
import { cn } from '@/lib/utils'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { MapScene } from '@/features/live-map/map-scene'

export function WarehouseMapView({ map }: { map: WarehouseMap }) {
  const t = useT()
  const assigned = map.dockMapPoint.dockCode

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('ticket.warehouseMap')}</CardTitle>
        <CardDescription>{t('ticket.warehouseMapDesc')}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className='[container-type:inline-size] relative w-full overflow-hidden rounded-md border'>
          <img
            src={map.mapImageUrl}
            alt={t('ticket.warehouseMapAlt')}
            className='block w-full select-none'
            draggable={false}
          />
          {/* Zona dan teks memakai renderer yang sama dengan denah di
              aplikasi: satu implementasi, supaya tidak ada layar yang
              menampilkan zona dan layar lain tidak. */}
          <MapScene annotations={map.annotations} />
          {map.docks.map((dock) => {
            const isAssigned = dock.dockCode === assigned
            return (
              <span
                key={dock.dockCode}
                data-testid={isAssigned ? 'map-dock-assigned' : 'map-dock'}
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
                  // Ukuran pin sama dengan yang diatur Admin di editor dan yang
                  // tampil di Denah Langsung — satu rumus, tiga layar.
                  fontSize: pinFontSize(map.pinScale),
                }}
              >
                {dock.dockCode}
              </span>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
