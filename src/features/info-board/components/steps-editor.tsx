/**
 * Editor langkah panduan di dialog Papan Informasi.
 *
 * Satu langkah = satu kartu: judul, isi, unggahan gambar dengan pratinjau, dan
 * tautan video. Urutan langkah = urutan kartu, dipindah dengan tombol naik /
 * turun — bukan seret-lepas — supaya tetap bisa dipakai di layar sentuh tanpa
 * gerakan yang tidak bisa diakses pembaca layar.
 *
 * Unggahan dihitung di sini, bukan di dalam kartu, karena dialog perlu tahu ada
 * unggahan yang belum selesai: menyimpan saat gambar masih di perjalanan akan
 * mengirim langkah tanpa gambarnya.
 */
import { useEffect, useRef, useState } from 'react'
import axios from 'axios'
import {
  ArrowDown,
  ArrowUp,
  ImageUp,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { apiErrorMessage } from '@/lib/api/client'
import { uploadInfoImage } from '@/lib/api/endpoints'
import { useT } from '@/lib/i18n'
import { downscaleImage } from '@/lib/image-downscale'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { INFO_LIMITS, emptyStep, type InfoStepForm } from '../shared'

type StepPatch = Partial<Omit<InfoStepForm, 'key'>>

type UploadState = {
  pending: Set<string>
  problems: Map<string, string>
}

function StepCard({
  step,
  index,
  count,
  disabled,
  uploading,
  problem,
  onPatch,
  onRemove,
  onMove,
  onUpload,
}: {
  step: InfoStepForm
  index: number
  count: number
  disabled: boolean
  uploading: boolean
  problem: string | null
  onPatch: (patch: StepPatch) => void
  onRemove: () => void
  onMove: (direction: -1 | 1) => void
  onUpload: (file: File) => void
}) {
  const t = useT()
  const inputRef = useRef<HTMLInputElement>(null)
  const number = index + 1

  return (
    <li className='space-y-2 rounded-md border p-3'>
      <div className='flex items-center justify-between gap-2'>
        <p className='text-sm font-medium'>
          {t('infoBoard.steps.number', { number })}
        </p>
        <div className='flex items-center gap-1'>
          <Button
            type='button'
            size='icon'
            variant='ghost'
            disabled={disabled || index === 0}
            title={t('infoBoard.steps.up')}
            aria-label={t('infoBoard.steps.up')}
            onClick={() => onMove(-1)}
          >
            <ArrowUp />
          </Button>
          <Button
            type='button'
            size='icon'
            variant='ghost'
            disabled={disabled || index === count - 1}
            title={t('infoBoard.steps.down')}
            aria-label={t('infoBoard.steps.down')}
            onClick={() => onMove(1)}
          >
            <ArrowDown />
          </Button>
          <Button
            type='button'
            size='icon'
            variant='ghost'
            disabled={disabled}
            title={t('infoBoard.steps.remove')}
            aria-label={t('infoBoard.steps.remove')}
            onClick={onRemove}
          >
            <Trash2 />
          </Button>
        </div>
      </div>

      <div className='space-y-1'>
        <Label htmlFor={`${step.key}-title`}>
          {t('infoBoard.steps.labelTitle')}
        </Label>
        <Input
          id={`${step.key}-title`}
          value={step.title}
          maxLength={INFO_LIMITS.stepTitle}
          disabled={disabled}
          onChange={(event) => onPatch({ title: event.target.value })}
        />
      </div>

      <div className='space-y-1'>
        <Label htmlFor={`${step.key}-body`}>
          {t('infoBoard.steps.labelBody')}
        </Label>
        <Textarea
          id={`${step.key}-body`}
          value={step.body}
          maxLength={INFO_LIMITS.stepBody}
          disabled={disabled}
          onChange={(event) => onPatch({ body: event.target.value })}
        />
      </div>

      <div className='space-y-1'>
        <Label>{t('infoBoard.steps.labelVideo')}</Label>
        <Input
          type='url'
          inputMode='url'
          placeholder='https://'
          value={step.videoUrl}
          maxLength={500}
          disabled={disabled}
          onChange={(event) => onPatch({ videoUrl: event.target.value })}
        />
        <p className='text-xs text-muted-foreground'>
          {t('infoBoard.steps.videoHint')}
        </p>
      </div>

      <div className='space-y-1'>
        {step.imageUrl ? (
          <div className='flex items-start gap-3'>
            <img
              src={step.imageUrl}
              alt=''
              className='h-20 w-32 rounded-md border object-cover'
            />
            <div className='flex flex-col gap-1'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={disabled || uploading}
                onClick={() => inputRef.current?.click()}
              >
                {uploading && <Loader2 className='animate-spin' />}
                {t('infoBoard.steps.replaceImage')}
              </Button>
              <Button
                type='button'
                size='sm'
                variant='ghost'
                disabled={disabled || uploading}
                onClick={() => onPatch({ imageUrl: null })}
              >
                <X />
                {t('infoBoard.steps.removeImage')}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            type='button'
            size='sm'
            variant='outline'
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? <Loader2 className='animate-spin' /> : <ImageUp />}
            {uploading
              ? t('infoBoard.steps.uploading')
              : t('infoBoard.steps.upload')}
          </Button>
        )}
        <input
          ref={inputRef}
          type='file'
          accept='image/png,image/jpeg'
          className='sr-only'
          aria-label={t('infoBoard.steps.upload')}
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) onUpload(file)
            // Reset supaya berkas yang sama bisa dipilih lagi setelah gagal.
            event.target.value = ''
          }}
        />
        <p className='text-xs text-muted-foreground'>
          {t('infoBoard.steps.imageHint')}
        </p>
        {uploading && (
          <p role='status' className='text-xs text-muted-foreground'>
            {t('infoBoard.steps.uploading')}
          </p>
        )}
        {problem && (
          <p role='alert' className='text-xs text-destructive'>
            {problem}
          </p>
        )}
      </div>
    </li>
  )
}

export function StepsEditor({
  steps,
  disabled,
  onChange,
  onUploadingChange,
}: {
  steps: InfoStepForm[]
  disabled?: boolean
  onChange: (steps: InfoStepForm[]) => void
  /** Jumlah unggahan gambar yang masih berjalan; dialog memakai ini saat Save. */
  onUploadingChange?: (count: number) => void
}) {
  const t = useT()
  const locked = disabled ?? false
  const [uploads, setUploads] = useState<UploadState>({
    pending: new Set(),
    problems: new Map(),
  })

  useEffect(() => {
    onUploadingChange?.(uploads.pending.size)
  }, [uploads.pending, onUploadingChange])

  // Jalur pembaruan dari dalam unggahan yang masih berjalan. `steps` bisa sudah
  // berubah saat balasan tiba, jadi pembacaan daftar terbaru lewat ref yang
  // disinkronkan di efek (menulis ref saat render dilarang compiler React).
  const stepsRef = useRef(steps)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    stepsRef.current = steps
    onChangeRef.current = onChange
  }, [steps, onChange])

  const patch = (key: string, value: StepPatch) =>
    onChange(
      steps.map((step) => (step.key === key ? { ...step, ...value } : step))
    )

  const remove = (key: string) =>
    onChange(steps.filter((step) => step.key !== key))

  const move = (key: string, direction: -1 | 1) => {
    const index = steps.findIndex((step) => step.key === key)
    const target = index + direction
    if (index < 0 || target < 0 || target >= steps.length) return
    const next = [...steps]
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
  }

  async function upload(key: string, file: File) {
    setUploads((previous) => {
      const problems = new Map(previous.problems)
      problems.delete(key)
      return {
        pending: new Set(previous.pending).add(key),
        problems,
      }
    })

    let problem: string | null = null
    let url: string | null = null
    try {
      // Batas server 2 MB; foto ponsel jauh di atas itu, jadi diperkecil dulu.
      const scaled = await downscaleImage(file, INFO_LIMITS.imageMaxEdge)
      url = await uploadInfoImage(scaled)
    } catch (error) {
      // Galat server sudah berisi pesan yang bisa dibaca; galat
      // `downscaleImage` tidak (`Kanvas tidak tersedia`), jadi pesan terjemahan
      // yang dipakai.
      problem = axios.isAxiosError(error)
        ? apiErrorMessage(error)
        : t('infoBoard.steps.unreadable')
    }

    setUploads((previous) => {
      const pending = new Set(previous.pending)
      pending.delete(key)
      const problems = new Map(previous.problems)
      if (problem) problems.set(key, problem)
      return { pending, problems }
    })

    // Langkah bisa sudah dihapus (atau jenis diganti) saat unggahan berjalan:
    // hasilnya diabaikan agar tidak menghidupkan langkah yang sudah dibuang.
    const current = stepsRef.current
    if (!current.some((step) => step.key === key)) return
    if (url) {
      onChangeRef.current(
        current.map((step) =>
          step.key === key ? { ...step, imageUrl: url } : step
        )
      )
    }
  }

  return (
    <section className='space-y-2 rounded-md border p-3'>
      <div className='space-y-1'>
        <p className='text-sm font-medium'>{t('infoBoard.steps.title')}</p>
        <p className='text-xs text-muted-foreground'>
          {t('infoBoard.steps.description')}
        </p>
      </div>

      {steps.length === 0 ? (
        <p className='py-2 text-sm text-muted-foreground'>
          {t('infoBoard.steps.empty')}
        </p>
      ) : (
        <ol className='space-y-2'>
          {steps.map((step, index) => (
            <StepCard
              key={step.key}
              step={step}
              index={index}
              count={steps.length}
              disabled={locked}
              uploading={uploads.pending.has(step.key)}
              problem={uploads.problems.get(step.key) ?? null}
              onPatch={(value) => patch(step.key, value)}
              onRemove={() => remove(step.key)}
              onMove={(direction) => move(step.key, direction)}
              onUpload={(file) => void upload(step.key, file)}
            />
          ))}
        </ol>
      )}

      <Button
        type='button'
        size='sm'
        variant='outline'
        // Langkah baru selalu mendapat kunci baru dari `emptyStep`, jadi dua
        // klik cepat tidak berbagi kunci yang sama.
        disabled={locked || steps.length >= INFO_LIMITS.steps}
        onClick={() => onChange([...steps, emptyStep()])}
      >
        <Plus />
        {t('infoBoard.steps.add')}
      </Button>
    </section>
  )
}
