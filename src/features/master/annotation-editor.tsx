/**
 * Editor anotasi denah: alat, lapisan interaksi, dan panel properti.
 *
 * Lapisan ini sengaja dipisah dari `MapScene` (yang hanya menggambar). Peta
 * yang digambar harus tetap `pointer-events: none` supaya penanda dock di
 * bawahnya bisa diklik; editor butuh kebalikannya. Menyatukan keduanya
 * berarti salah satu selalu mengalah.
 *
 * Seret memakai pointer events, bukan mouse events: papan gudang memakai layar
 * sentuh, dan `mousedown`/`mousemove` tidak menghasilkan satu pun gerakan di
 * sana.
 *
 * Setiap gerakan dihitung dari keadaan AWAL seretan, bukan ditambahkan ke
 * gerakan sebelumnya. Menambahkan berturut-turut membuat pembulatan menumpuk:
 * menyeret 200 px ke kanan lalu kembali ke titik awal menyisakan pergeseran
 * beberapa piksel.
 */
import { useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Eye,
  EyeOff,
  Layers,
  MapPin,
  Maximize2,
  MousePointer2,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useT } from '@/lib/i18n'
import type { MessageKey } from '@/lib/i18n/translate'
import {
  MAX_LABEL_LENGTH,
  MAP_COLORS,
  MAP_COLOR_VALUES,
  ZONE_KINDS,
  ZONE_LABEL_KEY,
  zoneColor,
  type MapAnnotation,
  type MapColor,
  type MapZone,
  type ZoneKind,
} from '@/lib/map-annotations'
import { PIN_SCALE_MAX, PIN_SCALE_MIN } from '@/lib/map-pin'
import { labelScale, labelStyle, TEXT_SCALE_MAX, TEXT_SCALE_MIN } from '@/lib/map-text'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  moveAnnotation,
  RESIZE_HANDLES,
  resizeZone,
  type ResizeHandle,
} from './annotation-editor-model'
import {
  deltaInImage,
  MAX_ZOOM,
  MIN_ZOOM,
  type EditorTool,
  type ScreenRect,
} from './annotation-editor-view'

type DragState = {
  id: string
  mode: 'move' | 'resize'
  handle?: ResizeHandle
  /** Kotak GAMBAR di layar saat seretan dimulai (sudah ikut zoom & geseran). */
  rect: ScreenRect
  startX: number
  startY: number
  origin: MapAnnotation
}

/** Kotak gambar yang sedang tampil, dipakai semua hitungan seret. */
function imageRectOf(element: HTMLElement | null): ScreenRect | null {
  const image = element
    ?.closest('[data-map-frame]')
    ?.querySelector('[data-map-image]')
  if (!image) return null
  const rect = image.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  }
}

/** Batas langkah tombol panah, dalam satuan ternormalisasi. */
const NUDGE = 0.005
const NUDGE_FAST = 0.02

export function AnnotationHitLayer({
  annotations,
  selectedId,
  onSelect,
  onPreview,
  onCommit,
  disabled,
}: {
  annotations: MapAnnotation[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  onPreview: (next: MapAnnotation[]) => void
  onCommit: (next: MapAnnotation[]) => void
  disabled?: boolean
}) {
  const drag = useRef<DragState | null>(null)
  const t = useT()

  function begin(
    event: React.PointerEvent<HTMLElement>,
    annotation: MapAnnotation,
    mode: 'move' | 'resize',
    handle?: ResizeHandle
  ) {
    if (disabled) return
    event.stopPropagation()
    event.preventDefault()
    onSelect(annotation.id)
    const rect = imageRectOf(event.currentTarget)
    if (!rect) return
    drag.current = {
      id: annotation.id,
      mode,
      handle,
      rect,
      startX: event.clientX,
      startY: event.clientY,
      origin: annotation,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function handleMove(event: React.PointerEvent<HTMLElement>) {
    const state = drag.current
    if (!state) return
    const { dx, dy } = deltaInImage(
      event.clientX - state.startX,
      event.clientY - state.startY,
      state.rect
    )
    // Hitung dari keadaan awal: elemen dikembalikan ke posisi asalnya dulu,
    // lalu model yang sudah teruji yang menerapkan pergeserannya.
    const base = annotations.map((item) =>
      item.id === state.id ? state.origin : item
    )
    const next =
      state.mode === 'move'
        ? moveAnnotation(base, state.id, dx, dy)
        : resizeZone(base, state.id, state.handle!, dx, dy)
    onPreview(next)
  }

  function end(event: React.PointerEvent<HTMLElement>) {
    const state = drag.current
    drag.current = null
    if (!state) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    // Satu langkah undo per seretan, bukan satu per piksel.
    const { dx, dy } = deltaInImage(
      event.clientX - state.startX,
      event.clientY - state.startY,
      state.rect
    )
    const base = annotations.map((item) =>
      item.id === state.id ? state.origin : item
    )
    onCommit(
      state.mode === 'move'
        ? moveAnnotation(base, state.id, dx, dy)
        : resizeZone(base, state.id, state.handle!, dx, dy)
    )
  }

  function handleKey(event: React.KeyboardEvent<HTMLElement>, id: string) {
    const step = event.shiftKey ? NUDGE_FAST : NUDGE
    const deltas: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const delta = deltas[event.key]
    if (!delta) return
    // Tanpa ini halaman ikut menggulir saat Admin mengetuk panah.
    event.preventDefault()
    // Dihentikan di sini supaya pendengar panah tingkat halaman (untuk elemen
    // terpilih yang tidak menerima fokus) tidak menggeser elemen dua kali.
    event.stopPropagation()
    onCommit(moveAnnotation(annotations, id, delta[0], delta[1]))
  }

  return (
    <div
      data-annotation-layer
      // Wadah ini tidak menangkap klik: Admin harus tetap bisa menempatkan
      // titik dock dengan mengklik area kosong. Hanya elemen anotasi sendiri
      // yang menerima pointer.
      className='pointer-events-none absolute inset-0'
    >
      {annotations.map((annotation) => {
        // Elemen tersembunyi tidak punya sasaran klik: tidak ada yang terlihat
        // di kanvas. Ia tetap bisa dipilih lewat daftar lapisan di panel kanan.
        if (annotation.hidden === true) return null
        const selected = annotation.id === selectedId
        const base =
          'absolute cursor-move pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
        if (annotation.type === 'zone') {
          return (
            <div
              key={annotation.id}
              role='button'
              tabIndex={0}
              aria-label={zoneLabel(t, annotation)}
              aria-pressed={selected}
              data-annotation={annotation.id}
              className={`${base} touch-none`}
              style={{
                left: `${annotation.x * 100}%`,
                top: `${annotation.y * 100}%`,
                width: `${annotation.w * 100}%`,
                height: `${annotation.h * 100}%`,
                outline: selected ? '2px dashed currentColor' : undefined,
              }}
              onPointerDown={(event) => begin(event, annotation, 'move')}
              onClick={(event) => event.stopPropagation()}
              onPointerMove={handleMove}
              onPointerUp={end}
              onKeyDown={(event) => handleKey(event, annotation.id)}
            >
              {selected &&
                RESIZE_HANDLES.map((handle) => (
                  <span
                    key={handle}
                    data-resize-handle={handle}
                    aria-hidden
                    // Bola 12 px adalah ukuran yang enak dilihat, bukan ukuran
                    // yang bisa dipegang jari: `before:-inset-2` memperluas
                    // sasaran sentuh ke 28 px tanpa mengubah rupa.
                    className='absolute size-3 rounded-sm border border-background bg-foreground before:absolute before:-inset-2 before:content-[""] touch-none'
                    style={handleStyle(handle)}
                    onPointerDown={(event) => {
                      event.stopPropagation()
                      begin(event, annotation, 'resize', handle)
                    }}
                    onPointerMove={handleMove}
                    onPointerUp={end}
                  />
                ))}
            </div>
          )
        }

        return (
          <span
            key={annotation.id}
            role='button'
            tabIndex={0}
            aria-label={annotation.text}
            aria-pressed={selected}
            data-annotation={annotation.id}
            /*
             * Kotak ini menggambar teks yang SAMA dengan `MapScene` tetapi
             * tanpa tinta (`text-transparent`) dan tanpa latar, sehingga ukuran
             * kotaknya persis sebesar label yang terlihat. Sebelumnya kotak
             * kosong dengan `minWidth: 4rem` dipakai sebagai sasaran: label
             * pendek mendapat area tak terlihat dua kali lebih besar, sementara
             * tepi label panjang justru tidak bisa dipegang.
             */
            className={`${base} absolute max-w-[60%] -translate-x-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-center leading-tight font-semibold whitespace-pre-wrap select-none touch-none`}
            style={{
              left: `${annotation.x * 100}%`,
              top: `${annotation.y * 100}%`,
              fontSize: labelStyle(annotation),
              // `color: transparent` (bukan kelas utilitas): tinta label hanya
              // digambar `MapScene`, dan kotak ini meniru ukurannya tanpa
              // menambah satu pun huruf yang terlihat.
              color: 'transparent',
              outline: selected ? '2px dashed rgba(15, 23, 42, 0.85)' : undefined,
            }}
            onPointerDown={(event) => begin(event, annotation, 'move')}
            onClick={(event) => event.stopPropagation()}
            onPointerMove={handleMove}
            onPointerUp={end}
            onKeyDown={(event) => handleKey(event, annotation.id)}
          >
            {annotation.text}
          </span>
        )
      })}
    </div>
  )
}

/**
 * Label zona diterjemahkan lewat kunci, bukan disimpan sebagai teks, supaya
 * zona tetap benar saat bahasa antarmuka diganti.
 *
 * Sengaja fungsi biasa, bukan hook: dipanggil di dalam `.map()`, dan hook di
 * dalam perulangan melanggar urutan hook React.
 */
function zoneLabel(t: ReturnType<typeof useT>, zone: MapZone): string {
  return t(ZONE_LABEL_KEY[zone.kind])
}

/**
 * Pemilih warna zona.
 *
 * Warna ditampilkan sebagai tombol bulat, bukan `<select>`: Admin memilih warna
 * dengan mata, bukan dengan membaca nama. Yang dipilih ditandai cincin, bukan
 * hanya warna, karena pembaca layar dan mata yang buta warna tidak bisa
 * membedakan tujuh bulat berwarna.
 */
function ColorPicker({
  value,
  onChange,
}: {
  value: MapColor
  onChange: (color: MapColor) => void
}) {
  const t = useT()

  return (
    <div
      role='group'
      aria-label={t('master.mapEditor.color')}
      className='flex items-center gap-1'
    >
      {MAP_COLORS.map((color) => {
        const selected = color === value
        return (
          <button
            key={color}
            type='button'
            data-map-color={color}
            aria-label={t(`master.mapEditor.color.${color}`)}
            aria-pressed={selected}
            title={t(`master.mapEditor.color.${color}`)}
            onClick={() => onChange(color)}
            className={`size-6 rounded-full border-2 transition ${
              selected
                ? 'border-foreground ring-2 ring-foreground/30'
                : 'border-transparent hover:border-muted-foreground/50'
            }`}
            style={{ backgroundColor: MAP_COLOR_VALUES[color].stroke }}
          />
        )
      })}
    </div>
  )
}

function handleStyle(handle: ResizeHandle): React.CSSProperties {
  const positions: Record<ResizeHandle, React.CSSProperties> = {
    nw: { left: -6, top: -6, cursor: 'nwse-resize' },
    ne: { right: -6, top: -6, cursor: 'nesw-resize' },
    sw: { left: -6, bottom: -6, cursor: 'nesw-resize' },
    se: { right: -6, bottom: -6, cursor: 'nwse-resize' },
  }
  return positions[handle]
}

const TOOLS: { id: EditorTool; icon: typeof MousePointer2; key: MessageKey }[] =
  [
    { id: 'select', icon: MousePointer2, key: 'master.mapEditor.tool.select' },
    { id: 'zone', icon: Square, key: 'master.mapEditor.tool.zone' },
    { id: 'text', icon: Type, key: 'master.mapEditor.tool.text' },
    { id: 'pin', icon: MapPin, key: 'master.mapEditor.tool.pin' },
  ]

const TOOL_HINT: Record<EditorTool, MessageKey> = {
  select: 'master.mapEditor.toolHint.select',
  zone: 'master.mapEditor.toolHint.zone',
  text: 'master.mapEditor.toolHint.text',
  pin: 'master.mapEditor.toolHint.pin',
}

/**
 * Panel alat di sisi kiri kanvas.
 *
 * Alat dibuat eksplisit karena satu klik kanvas dulu punya dua arti yang
 * bertabrakan. Dengan alat aktif, tidak ada lagi tebakan: alat Pilih tidak
 * pernah menaruh apa pun, dan hanya alat Pin yang boleh memindahkan dock.
 */
export function MapToolbar({
  tool,
  onToolChange,
  zoneKind,
  onZoneKindChange,
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}: {
  tool: EditorTool
  onToolChange: (tool: EditorTool) => void
  zoneKind: ZoneKind
  onZoneKindChange: (kind: ZoneKind) => void
  zoom: number
  onZoomIn: () => void
  onZoomOut: () => void
  onZoomReset: () => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
}) {
  const t = useT()

  return (
    /*
     * Bilah mendatar di atas kanvas, bukan kolom 208 px di sampingnya.
     *
     * Kolom sempit memaksa empat alat, pemilih jenis zona, zoom, dan undo
     * ditumpuk ke bawah, sehingga tinggi kolom itu melebihi denah dan mendorong
     * kanvas jauh ke bawah pada layar sempit. Sebagai bilah, alat tetap terlihat
     * sambil kanvas memakai seluruh lebar yang tersedia.
     */
    <div className='space-y-1.5 rounded-lg border bg-card p-2'>
      <div className='flex flex-wrap items-center gap-1.5'>
        <div
          className='flex items-center gap-1'
          role='group'
          aria-label={t('master.mapEditor.tools')}
        >
          {TOOLS.map(({ id, icon: Icon, key }) => (
            <Button
              key={id}
              type='button'
              size='sm'
              variant={tool === id ? 'default' : 'ghost'}
              aria-pressed={tool === id}
              aria-label={t(key)}
              onClick={() => onToolChange(id)}
            >
              <Icon />
              {/* Di layar sempit labelnya disembunyikan: nama tombol tetap
                  terbaca pembaca layar lewat `aria-label`, dan bilah alat
                  tidak lagi memakan 168 px tinggi layar ponsel. */}
              <span className='hidden sm:inline'>{t(key)}</span>
            </Button>
          ))}
        </div>

        {tool === 'zone' ? (
          <Select
            value={zoneKind}
            onValueChange={(value) => onZoneKindChange(value as ZoneKind)}
          >
            <SelectTrigger
              size='sm'
              className='w-40'
              aria-label={t('master.mapEditor.zoneKind')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ZONE_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {t(ZONE_LABEL_KEY[kind])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        <span className='mx-0.5 h-6 w-px bg-border' aria-hidden />

        <div className='flex items-center gap-1'>
          {/* Angka zoom disembunyikan di layar sempit: tombolnya sendiri yang
              dipakai, dan angka itu mendorong bilah alat jadi empat baris. */}
          <span className='mr-1 hidden text-xs text-muted-foreground tabular-nums sm:inline'>
            {t('master.mapEditor.zoomLevel', {
              percent: Math.round(zoom * 100),
            })}
          </span>
          <Button
            type='button'
            size='icon'
            variant='outline'
            aria-label={t('master.mapEditor.zoomOut')}
            disabled={zoom <= MIN_ZOOM}
            onClick={onZoomOut}
          >
            <ZoomOut />
          </Button>
          <Button
            type='button'
            size='icon'
            variant='outline'
            aria-label={t('master.mapEditor.zoomIn')}
            disabled={zoom >= MAX_ZOOM}
            onClick={onZoomIn}
          >
            <ZoomIn />
          </Button>
          <Button
            type='button'
            size='icon'
            variant='outline'
            aria-label={t('master.mapEditor.zoomReset')}
            disabled={zoom <= MIN_ZOOM}
            onClick={onZoomReset}
          >
            <Maximize2 />
          </Button>
        </div>

        <span className='mx-0.5 h-6 w-px bg-border' aria-hidden />

        <Button
          type='button'
          size='sm'
          variant='outline'
          disabled={!canUndo}
          aria-label={t('master.mapEditor.undo')}
          onClick={onUndo}
        >
          <Undo2 />
          <span className='hidden sm:inline'>{t('master.mapEditor.undo')}</span>
        </Button>
        <Button
          type='button'
          size='sm'
          variant='outline'
          disabled={!canRedo}
          aria-label={t('master.mapEditor.redo')}
          onClick={onRedo}
        >
          <Redo2 />
          <span className='hidden sm:inline'>{t('master.mapEditor.redo')}</span>
        </Button>
      </div>
      <p className='text-xs text-muted-foreground'>{t(TOOL_HINT[tool])}</p>
    </div>
  )
}

/**
 * Kolom persen yang hanya mengirim nilai setelah Admin selesai mengetik.
 *
 * Mengirim pada setiap ketikan membuat "95" terkirim sebagai 9 lalu 95. Di
 * koneksi lambat balasan bisa datang tidak berurutan dan titik berakhir di
 * tempat yang salah — kesalahan yang tidak terlihat sampai ada yang
 * memperhatikan denahnya.
 */
function PercentField({
  label,
  value,
  onCommit,
}: {
  label: string
  value: number | null
  onCommit: (percent: number) => void
}) {
  const format = (next: number | null) =>
    next === null ? '' : String(Number((next * 100).toFixed(1)))
  const [text, setText] = useState(() => format(value))
  const [shownValue, setShownValue] = useState(value)

  // Menyesuaikan state saat render (bukan di dalam effect) supaya nilai dari
  // luar — dock dipilih ulang, titik dipindah lewat kanvas — langsung terlihat,
  // tanpa render perantara yang menampilkan angka lama.
  if (shownValue !== value) {
    setShownValue(value)
    setText(format(value))
  }

  function commit() {
    const parsed = Number(text)
    if (text.trim() === '' || !Number.isFinite(parsed)) {
      setText(format(value))
      return
    }
    onCommit(Math.min(100, Math.max(0, parsed)))
  }

  return (
    <label className='grid gap-1 text-xs text-muted-foreground'>
      {label}
      <Input
        type='number'
        min={0}
        max={100}
        step={0.1}
        className='w-24'
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          commit()
        }}
      />
    </label>
  )
}

/**
 * Penggeser ukuran pin dock.
 *
 * Mengirim nilai hanya setelah Admin melepas penggeser atau selesai memakai
 * tombol panah — bukan pada setiap piksel geseran. Sama alasannya dengan
 * `PercentField`: deretan PATCH yang datang tidak berurutan bisa berakhir
 * dengan ukuran yang bukan yang terakhir dipilih Admin.
 *
 * Angka di sebelah kanan selalu terlihat, karena "sedang" tanpa angka tidak
 * memberi tahu apakah Admin sudah mendekati batas.
 */
function PinScaleField({
  value,
  saving,
  onCommit,
}: {
  value: number
  saving: boolean
  onCommit?: (scale: number) => void
}) {
  const t = useT()
  const [draft, setDraft] = useState(value)
  const [shownValue, setShownValue] = useState(value)

  // Nilai dari server menang saat berbeda, supaya penggeser kembali ke angka
  // yang benar-benar tersimpan bila permintaan gagal.
  if (shownValue !== value) {
    setShownValue(value)
    setDraft(value)
  }

  const disabled = !onCommit || saving

  return (
    <div className='space-y-1'>
      <div className='flex items-baseline justify-between gap-2'>
        <label
          htmlFor='map-pin-scale'
          className='text-xs font-medium text-muted-foreground'
        >
          {t('master.mapEditor.pinScale')}
        </label>
        <span className='text-xs text-muted-foreground tabular-nums'>
          {draft}%
        </span>
      </div>
      <input
        id='map-pin-scale'
        type='range'
        min={PIN_SCALE_MIN}
        max={PIN_SCALE_MAX}
        step={10}
        value={draft}
        disabled={disabled}
        className='h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary disabled:cursor-not-allowed disabled:opacity-50'
        onChange={(event) => setDraft(Number(event.target.value))}
        onPointerUp={() => onCommit?.(draft)}
        onKeyUp={() => onCommit?.(draft)}
        onBlur={() => onCommit?.(draft)}
      />
      <p className='text-[11px] text-muted-foreground'>
        {t('master.mapEditor.pinScaleHint')}
      </p>
    </div>
  )
}

/**
 * Penggeser ukuran huruf untuk label yang sedang dipilih.
 *
 * Dipisah dari `PinScaleField` karena hidupnya berbeda: yang ini menulis ke
 * anotasi (ikut undo dan baru tersimpan saat Admin menekan Simpan), sedangkan
 * ukuran pin langsung dikirim ke server per gudang.
 */
function TextScaleField({
  value,
  onCommit,
}: {
  value: number
  onCommit?: (scale: number) => void
}) {
  const t = useT()
  const [draft, setDraft] = useState(value)
  const [shownValue, setShownValue] = useState(value)

  // Label lain dipilih: penggeser ikut nilainya, bukan menyimpan draf label
  // sebelumnya.
  if (shownValue !== value) {
    setShownValue(value)
    setDraft(value)
  }

  return (
    <div className='space-y-1'>
      <div className='flex items-baseline justify-between gap-2'>
        <label
          htmlFor='map-text-scale'
          className='text-xs font-medium text-muted-foreground'
        >
          {t('master.mapEditor.textScale')}
        </label>
        <span className='text-xs text-muted-foreground tabular-nums'>
          {draft}%
        </span>
      </div>
      <input
        id='map-text-scale'
        type='range'
        min={TEXT_SCALE_MIN}
        max={TEXT_SCALE_MAX}
        step={10}
        value={draft}
        disabled={!onCommit}
        className='h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary disabled:cursor-not-allowed disabled:opacity-50'
        onChange={(event) => {
          const next = Number(event.target.value)
          setDraft(next)
          // Langsung diterapkan, bukan menunggu pointerup: ukuran huruf hanya
          // ada di dokumen editor, dan Admin perlu melihat hasilnya saat
          // menggeser, bukan setelah melepas.
          onCommit?.(next)
        }}
      />
    </div>
  )
}

/**
 * Panel kanan: properti elemen terpilih, daftar lapisan, dan pengaturan denah.
 *
 * Tiga bagian dengan urutan yang mengikuti pertanyaan Admin: "apa yang sedang
 * saya sentuh", "apa saja yang ada di denah ini", dan "bagaimana denah ini
 * tampil di layar lain". Pengaturan gudang (ukuran pin) sengaja dipisah ke
 * bagian paling bawah: sebelumnya ia duduk di atas properti elemen, sehingga
 * Admin yang memilih satu zona melihat penggeser "50%" tanpa tahu itu milik
 * siapa.
 */
export function MapProperties({
  annotations,
  selectedId,
  selectedDock,
  onSelect,
  onDelete,
  onChangeText,
  onChangeTextScale,
  onChangeKind,
  onChangeColor,
  onChangeZoneBox,
  onToggleHidden,
  onMoveLayer,
  onPlace,
  onRemovePoint,
  pinScale,
  savingPinScale = false,
  onChangePinScale,
}: {
  annotations: MapAnnotation[]
  selectedId: string | null
  selectedDock: {
    id: number
    dockCode: string
    mapX: number | null
    mapY: number | null
  } | null
  onSelect: (id: string | null) => void
  onDelete: () => void
  onChangeText: (text: string) => void
  onChangeTextScale: (scale: number) => void
  onChangeKind: (kind: ZoneKind) => void
  onChangeColor: (color: MapColor) => void
  onChangeZoneBox: (box: { x: number; y: number; w: number; h: number }) => void
  onToggleHidden: (id: string, hidden: boolean) => void
  onMoveLayer: (id: string, direction: 'front' | 'back') => void
  onPlace: (dockId: number, point: { x: number; y: number }) => void
  onRemovePoint: (dockId: number) => void
  /** Ukuran pin gudang ini, 50..250. */
  pinScale: number
  savingPinScale?: boolean
  onChangePinScale?: (scale: number) => void
}) {
  const t = useT()
  const selected =
    annotations.find((annotation) => annotation.id === selectedId) ?? null
  // Daftar lapisan menampilkan yang paling atas lebih dulu, sama seperti
  // tumpukan gambar: elemen terakhir yang digambar ada di puncak.
  const layers = [...annotations].reverse()

  function nameOf(annotation: MapAnnotation): string {
    return annotation.type === 'zone'
      ? t(ZONE_LABEL_KEY[annotation.kind])
      : annotation.text
  }

  return (
    <div className='space-y-3 rounded-lg border bg-card p-3'>
      <p className='text-xs font-medium text-muted-foreground'>
        {t('master.mapEditor.properties')}
      </p>

      {selectedDock ? (
        <div className='space-y-3'>
          <div className='flex items-center gap-2'>
            <MapPin className='size-4' aria-hidden />
            <span className='text-sm font-medium'>{selectedDock.dockCode}</span>
          </div>
          <div className='flex flex-wrap items-end gap-2'>
            <PercentField
              label={t('master.mapAxisX')}
              value={selectedDock.mapX}
              onCommit={(percent) =>
                onPlace(selectedDock.id, {
                  x: percent / 100,
                  y: selectedDock.mapY ?? 0.5,
                })
              }
            />
            <PercentField
              label={t('master.mapAxisY')}
              value={selectedDock.mapY}
              onCommit={(percent) =>
                onPlace(selectedDock.id, {
                  x: selectedDock.mapX ?? 0.5,
                  y: percent / 100,
                })
              }
            />
          </div>
          {selectedDock.mapX !== null ? (
            <Button
              type='button'
              size='sm'
              variant='ghost'
              onClick={() => onRemovePoint(selectedDock.id)}
            >
              {t('master.mapRemovePoint')}
            </Button>
          ) : null}
        </div>
      ) : selected ? (
        <div className='space-y-3'>
          {selected.type === 'zone' ? (
            <>
              <Select
                value={selected.kind}
                onValueChange={(value) => onChangeKind(value as ZoneKind)}
              >
                <SelectTrigger className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ZONE_KINDS.map((kind) => (
                    <SelectItem key={kind} value={kind}>
                      {t(ZONE_LABEL_KEY[kind])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className='grid gap-1'>
                <span className='text-xs text-muted-foreground'>
                  {t('master.mapEditor.color')}
                </span>
                <ColorPicker
                  value={zoneColor(selected)}
                  onChange={onChangeColor}
                />
              </div>
              {/* Angka, bukan hanya seret: menyejajarkan kotak dengan garis
                  dinding di denah CAD lewat seret praktis mustahil. */}
              <div className='grid gap-1'>
                <span className='text-xs text-muted-foreground'>
                  {t('master.mapEditor.geometry')}
                </span>
                <div className='grid grid-cols-2 gap-2'>
                  <PercentField
                    label={t('master.mapAxisX')}
                    value={selected.x}
                    onCommit={(percent) =>
                      onChangeZoneBox({
                        x: percent / 100,
                        y: selected.y,
                        w: selected.w,
                        h: selected.h,
                      })
                    }
                  />
                  <PercentField
                    label={t('master.mapAxisY')}
                    value={selected.y}
                    onCommit={(percent) =>
                      onChangeZoneBox({
                        x: selected.x,
                        y: percent / 100,
                        w: selected.w,
                        h: selected.h,
                      })
                    }
                  />
                  <PercentField
                    label={t('master.mapEditor.zoneW')}
                    value={selected.w}
                    onCommit={(percent) =>
                      onChangeZoneBox({
                        x: selected.x,
                        y: selected.y,
                        w: percent / 100,
                        h: selected.h,
                      })
                    }
                  />
                  <PercentField
                    label={t('master.mapEditor.zoneH')}
                    value={selected.h}
                    onCommit={(percent) =>
                      onChangeZoneBox({
                        x: selected.x,
                        y: selected.y,
                        w: selected.w,
                        h: percent / 100,
                      })
                    }
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <Input
                value={selected.text}
                maxLength={MAX_LABEL_LENGTH}
                aria-label={t('master.mapEditor.editText')}
                onChange={(event) => onChangeText(event.target.value)}
              />
              <TextScaleField
                value={labelScale(selected)}
                onCommit={onChangeTextScale}
              />
            </>
          )}
          <Button
            type='button'
            size='sm'
            variant='destructive'
            onClick={onDelete}
          >
            <Trash2 />
            {t('master.mapEditor.delete')}
          </Button>
        </div>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('master.mapEditor.nothingSelected')}
        </p>
      )}

      <div className='space-y-1 border-t pt-3'>
        <div className='flex items-center justify-between'>
          <p className='flex items-center gap-1 text-xs font-medium text-muted-foreground'>
            <Layers className='size-3.5' aria-hidden />
            {t('master.mapEditor.layers')}
          </p>
          <span className='text-xs text-muted-foreground tabular-nums'>
            {annotations.length}
          </span>
        </div>
        {layers.length === 0 ? (
          <p className='text-xs text-muted-foreground'>
            {t('master.mapEditor.layersEmpty')}
          </p>
        ) : (
          <ul className='space-y-0.5' data-map-layers>
            {layers.map((annotation) => {
              const active = annotation.id === selectedId
              const hidden = annotation.hidden === true
              return (
                <li
                  key={annotation.id}
                  data-layer-row={annotation.id}
                  className={`flex items-center gap-1 rounded px-1 ${active ? 'bg-accent' : ''}`}
                >
                  <button
                    type='button'
                    aria-pressed={active}
                    aria-label={t('master.mapEditor.selectLayer', {
                      name: nameOf(annotation),
                    })}
                    onClick={() => onSelect(annotation.id)}
                    className='min-w-0 flex-1 truncate rounded px-1 py-1 text-left text-xs'
                  >
                    {nameOf(annotation)}
                  </button>
                  <button
                    type='button'
                    aria-label={
                      hidden
                        ? t('master.mapEditor.show')
                        : t('master.mapEditor.hide')
                    }
                    aria-pressed={hidden}
                    onClick={() => onToggleHidden(annotation.id, !hidden)}
                    className='grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent'
                  >
                    {hidden ? (
                      <EyeOff className='size-3.5' />
                    ) : (
                      <Eye className='size-3.5' />
                    )}
                  </button>
                  <button
                    type='button'
                    aria-label={t('master.mapEditor.toFront')}
                    onClick={() => onMoveLayer(annotation.id, 'front')}
                    className='grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent'
                  >
                    <ArrowUp className='size-3.5' />
                  </button>
                  <button
                    type='button'
                    aria-label={t('master.mapEditor.toBack')}
                    onClick={() => onMoveLayer(annotation.id, 'back')}
                    className='grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent'
                  >
                    <ArrowDown className='size-3.5' />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* Pengaturan gudang, bukan properti elemen: dipisah ke bawah supaya
          Admin tidak menduga penggeser ini milik elemen yang sedang dipilih. */}
      <Collapsible className='border-t pt-3'>
        <CollapsibleTrigger className='flex w-full items-center justify-between gap-2 text-xs font-medium text-muted-foreground'>
          {t('master.mapEditor.planSettings')}
          <ChevronDown className='size-3.5' />
        </CollapsibleTrigger>
        <CollapsibleContent className='pt-2'>
          <PinScaleField
            value={pinScale}
            saving={savingPinScale}
            onCommit={onChangePinScale}
          />
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
