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
  Loader2,
  MousePointer2,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react'
import { useT } from '@/lib/i18n'
import type { MessageKey } from '@/lib/i18n/translate'
import {
  MAX_ANNOTATIONS,
  MAX_LABEL_LENGTH,
  MAP_COLORS,
  MAP_COLOR_VALUES,
  TEXT_SIZES,
  ZONE_KINDS,
  ZONE_LABEL_KEY,
  zoneColor,
  type MapAnnotation,
  type MapColor,
  type MapZone,
  type TextSize,
  type ZoneKind,
} from '@/lib/map-annotations'
import { Button } from '@/components/ui/button'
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

type DragState = {
  id: string
  mode: 'move' | 'resize'
  handle?: ResizeHandle
  rect: DOMRect
  startX: number
  startY: number
  origin: MapAnnotation
}

const SIZE_LABEL_KEY: Record<TextSize, MessageKey> = {
  sm: 'master.mapEditor.size.sm',
  md: 'master.mapEditor.size.md',
  lg: 'master.mapEditor.size.lg',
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
    const frame = event.currentTarget.closest('[data-map-frame]')
    if (!frame) return
    drag.current = {
      id: annotation.id,
      mode,
      handle,
      rect: frame.getBoundingClientRect(),
      startX: event.clientX,
      startY: event.clientY,
      origin: annotation,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function handleMove(event: React.PointerEvent<HTMLElement>) {
    const state = drag.current
    if (!state || state.rect.width === 0 || state.rect.height === 0) return
    const dx = (event.clientX - state.startX) / state.rect.width
    const dy = (event.clientY - state.startY) / state.rect.height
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
    const dx = (event.clientX - state.startX) / state.rect.width
    const dy = (event.clientY - state.startY) / state.rect.height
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
              className={base}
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
                    className='absolute size-3 rounded-sm border border-background bg-foreground'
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
          <div
            key={annotation.id}
            role='button'
            tabIndex={0}
            aria-label={annotation.text}
            aria-pressed={selected}
            data-annotation={annotation.id}
            className={`${base} -translate-x-1/2 -translate-y-1/2 rounded px-1 py-0.5 text-xs`}
            style={{
              left: `${annotation.x * 100}%`,
              top: `${annotation.y * 100}%`,
              outline: selected ? '2px dashed currentColor' : undefined,
            }}
            onPointerDown={(event) => begin(event, annotation, 'move')}
            onClick={(event) => event.stopPropagation()}
            onPointerMove={handleMove}
            onPointerUp={end}
            onKeyDown={(event) => handleKey(event, annotation.id)}
          >
            {annotation.text}
          </div>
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

/** Panel alat + properti elemen terpilih. */
export function AnnotationToolbar({
  annotations,
  selectedId,
  onAddZone,
  onAddLabel,
  onDelete,
  onChangeText,
  onChangeSize,
  onChangeKind,
  onChangeColor,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onSave,
  dirty,
  saving,
}: {
  annotations: MapAnnotation[]
  selectedId: string | null
  onAddZone: (kind: ZoneKind) => void
  onAddLabel: (text: string) => void
  onDelete: () => void
  onChangeText: (text: string) => void
  onChangeSize: (size: TextSize) => void
  onChangeKind: (kind: ZoneKind) => void
  onChangeColor: (color: MapColor) => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  onSave: () => void
  dirty: boolean
  saving?: boolean
}) {
  const t = useT()
  const [zoneKind, setZoneKind] = useState<ZoneKind>('LOADING')
  const [labelText, setLabelText] = useState('')
  const selected =
    annotations.find((annotation) => annotation.id === selectedId) ?? null
  const full = annotations.length >= MAX_ANNOTATIONS

  return (
    <div className='space-y-3 rounded-lg border p-3'>
      <div className='flex flex-wrap items-end gap-2'>
        <div className='grid gap-1 text-xs text-muted-foreground'>
          {t('master.mapEditor.zone')}
          <div className='flex gap-1'>
            <Select
              value={zoneKind}
              onValueChange={(value) => setZoneKind(value as ZoneKind)}
            >
              <SelectTrigger className='w-40'>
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
            <Button
              type='button'
              variant='outline'
              disabled={full}
              onClick={() => onAddZone(zoneKind)}
            >
              <Square />
              {t('master.mapEditor.addZone')}
            </Button>
          </div>
        </div>

        <div className='grid gap-1 text-xs text-muted-foreground'>
          {t('master.mapEditor.text')}
          <div className='flex gap-1'>
            <Input
              className='w-40'
              value={labelText}
              maxLength={MAX_LABEL_LENGTH}
              placeholder={t('master.mapEditor.textPlaceholder')}
              onChange={(event) => setLabelText(event.target.value)}
            />
            <Button
              type='button'
              variant='outline'
              disabled={full || labelText.trim() === ''}
              onClick={() => {
                onAddLabel(labelText)
                setLabelText('')
              }}
            >
              <Type />
              {t('master.mapEditor.addText')}
            </Button>
          </div>
        </div>
      </div>

      <div className='flex flex-wrap items-center gap-2'>
        <Button
          type='button'
          size='sm'
          variant='outline'
          disabled={!canUndo}
          onClick={onUndo}
        >
          <Undo2 />
          {t('master.mapEditor.undo')}
        </Button>
        <Button
          type='button'
          size='sm'
          variant='outline'
          disabled={!canRedo}
          onClick={onRedo}
        >
          <Redo2 />
          {t('master.mapEditor.redo')}
        </Button>
        <Button
          type='button'
          size='sm'
          disabled={!dirty || saving}
          onClick={onSave}
        >
          {saving ? <Loader2 className='animate-spin' /> : null}
          {t('master.mapEditor.save')}
        </Button>
        {dirty ? (
          <span className='text-xs text-muted-foreground'>
            {t('master.mapEditor.unsaved')}
          </span>
        ) : null}
      </div>

      {selected ? (
        <div className='flex flex-wrap items-end gap-2 border-t pt-3'>
          <span className='flex items-center gap-1 text-xs text-muted-foreground'>
            <MousePointer2 className='size-3.5' aria-hidden />
            {selected.type === 'zone'
              ? t(ZONE_LABEL_KEY[selected.kind])
              : selected.text}
          </span>

          {selected.type === 'zone' ? (
            <>
              <Select
                value={selected.kind}
                onValueChange={(value) => onChangeKind(value as ZoneKind)}
              >
                <SelectTrigger className='w-40'>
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
              <ColorPicker
                value={zoneColor(selected)}
                onChange={onChangeColor}
              />
            </>
          ) : (
            <>
              <Input
                className='w-56'
                value={selected.text}
                maxLength={MAX_LABEL_LENGTH}
                aria-label={t('master.mapEditor.editText')}
                onChange={(event) => onChangeText(event.target.value)}
              />
              <Select
                value={selected.size}
                onValueChange={(value) => onChangeSize(value as TextSize)}
              >
                <SelectTrigger className='w-28'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TEXT_SIZES.map((size) => (
                    <SelectItem key={size} value={size}>
                      {t(SIZE_LABEL_KEY[size])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
      ) : null}
    </div>
  )
}
