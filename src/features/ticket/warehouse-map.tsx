/**
 * Denah gudang pada tiket supir dan detail booking.
 *
 * Semua dock yang sudah ditempatkan ditampilkan, bukan hanya yang ditugaskan:
 * supir perlu mencocokkan kode di tiket dengan posisi di denah, dan satu titik
 * sendirian tidak memberi patokan apa pun. Yang ditugaskan diberi warna
 * berbeda supaya matanya langsung jatuh ke sana.
 *
 * Penyorotan memakai kode dock, bukan perbandingan koordinat: dua dock bisa
 * ditaruh di titik yang sama persis, dan membandingkan angka akan menyorot
 * keduanya.
 *
 * Kartu ini TERTUTUP secara bawaan. Di ponsel, denah selebar layar mendorong
 * QR, tombol unduh, dan status booking ke bawah lipatan — padahal denah hanya
 * dibutuhkan saat supir sudah di lokasi. Menutupnya menjaga hal yang mendesak
 * tetap terlihat, dan tombolnya sendiri sudah menjelaskan bahwa di dalamnya ada
 * denah.
 */
import { useState } from 'react'
import { ChevronDown, Maximize2 } from 'lucide-react'
import type { WarehouseMap } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import { pinFontSize } from '@/lib/map-pin'
import { cn } from '@/lib/utils'
import { Card, CardContent } from '@/components/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { MapScene } from '@/features/live-map/map-scene'
import { WarehouseMapPreview } from './map-preview'

export function WarehouseMapView({ map }: { map: WarehouseMap }) {
  const t = useT()
  const [previewOpen, setPreviewOpen] = useState(false)

  return (
    <>
      <Collapsible defaultOpen={false} asChild>
        <Card className='gap-0 py-0'>
          {/* Judulnya sendiri yang membuka-tutup: satu sasaran ketuk selebar
              kartu lebih mudah dituju daripada panah kecil di pojok. */}
          <CollapsibleTrigger asChild>
            <button
              type='button'
              className='group flex w-full items-start gap-3 rounded-xl px-6 py-4 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
            >
              <span className='min-w-0 flex-1'>
                {/* `span`, bukan CardTitle/CardDescription: keduanya `div`, dan
                    `div` di dalam `button` bukan HTML yang sah. Kelasnya sama,
                    jadi tampilannya tidak berubah. */}
                <span className='block leading-none font-semibold'>
                  {t('ticket.warehouseMap')}
                </span>
                <span className='mt-1.5 block text-sm text-muted-foreground'>
                  {t('ticket.warehouseMapDesc')}
                </span>
              </span>
              <ChevronDown
                aria-hidden
                className='mt-0.5 size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180'
              />
            </button>
          </CollapsibleTrigger>

          <CollapsibleContent>
            <CardContent className='pb-6'>
              <MapFigure map={map} onOpen={() => setPreviewOpen(true)} />
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      <WarehouseMapPreview
        map={map}
        open={previewOpen}
        onOpenChange={setPreviewOpen}
      />
    </>
  )
}

/**
 * Denah dalam ukuran kartu.
 *
 * Seluruh gambar adalah tombol: supir yang melihat kode dock terlalu kecil akan
 * menekan gambarnya sendiri, bukan mencari tombol "perbesar" di bawah. Penanda
 * dock dibuat `pointer-events-none` supaya ketukan di mana pun tetap sampai ke
 * tombolnya; lapisan anotasi sudah begitu dari `MapScene`.
 *
 * Bila gambarnya gagal dimuat (unggahan dihapus, koneksi putus), penanda
 * disembunyikan dan yang tampil pesan. Tanpa itu, penanda yang diposisikan
 * dalam persen menumpuk di kotak setinggi teks alternatif — terlihat seperti
 * denah rusak, bukan seperti gambar yang tidak tersedia.
 */
function MapFigure({ map, onOpen }: { map: WarehouseMap; onOpen: () => void }) {
  const t = useT()
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <p className='rounded-md border border-dashed px-4 py-8 text-center text-sm text-muted-foreground'>
        {t('ticket.warehouseMapUnavailable')}
      </p>
    )
  }

  return (
    <div>
      <MapImage map={map} onOpen={onOpen} onError={() => setFailed(true)} />
      {/* Petunjuk, bukan tombol kedua: gambar di atas sudah menjadi tombolnya,
          dan dua tombol berlabel sama membingungkan pembaca layar maupun orang
          yang melihat. */}
      <p className='mt-2 flex items-center justify-center gap-1.5 text-xs text-muted-foreground'>
        <Maximize2 aria-hidden className='size-3.5' />
        {t('ticket.warehouseMapTapHint')}
      </p>
    </div>
  )
}

function MapImage({
  map,
  onOpen,
  onError,
}: {
  map: WarehouseMap
  onOpen: () => void
  onError: () => void
}) {
  const t = useT()
  const assigned = map.dockMapPoint.dockCode

  return (
    <button
      type='button'
      onClick={onOpen}
      aria-label={t('ticket.warehouseMapOpen')}
      className='[container-type:inline-size] relative block w-full cursor-zoom-in overflow-hidden rounded-md border outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
    >
      <img
        src={map.mapImageUrl}
        alt={t('ticket.warehouseMapAlt')}
        className='block w-full select-none'
        draggable={false}
        onError={onError}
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
              'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full px-1.5 py-0.5 font-semibold',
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
    </button>
  )
}
