/**
 * Dialog tambah/ubah satu item Papan Informasi.
 *
 * Satu dialog untuk dua pekerjaan: item baru (`item === null`) dan item yang
 * sedang diubah. Pemanggil membuka per item (`key`), jadi isian selalu dimulai
 * dari data terbaru. Validasi di sini hanya menangkap kesalahan yang menyebalkan
 * untuk ditunggu lewat jaringan; aturan sebenarnya tetap di server, dan pesan
 * server ditampilkan apa adanya lewat toast.
 */
import { useState } from 'react'
import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { apiErrorMessage, type ApiErrorBody } from '@/lib/api/client'
import {
  createInfoItem,
  fetchWarehouses,
  updateInfoItem,
} from '@/lib/api/endpoints'
import type { InfoItem, InfoItemInput, InfoKind } from '@/lib/api/types'
import { useT } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDialog } from '@/components/confirm-dialog'
import {
  INFO_KINDS,
  INFO_LIMITS,
  errorFieldFromDetails,
  filledSteps,
  formFromItem,
  infoKindLabelKey,
  localInputToIso,
  type InfoForm,
} from '../shared'
import { validateInfoForm } from '../validation'
import { StepsEditor } from './steps-editor'

type PendingKind = InfoKind

export function InfoItemDialog({
  item,
  open,
  onOpenChange,
}: {
  item: InfoItem | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useT()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<InfoForm>(() => formFromItem(item))
  // Jenis yang menunggu konfirmasi karena akan membuang langkah.
  const [pendingKind, setPendingKind] = useState<PendingKind | null>(null)
  // Kesalahan dari server: pesannya asli (ditampilkan di atas tombol), nama
  // field-nya dari `details[].path` (ditampilkan di dekat isian yang salah).
  const [serverError, setServerError] = useState<{
    message: string
    field: string | null
  } | null>(null)
  // Jumlah unggahan gambar langkah yang belum selesai. Save ditahan selama
  // angka ini > 0 supaya langkah tidak terkirim tanpa gambarnya.
  const [pendingUploads, setPendingUploads] = useState(0)
  // Peringatan merah baru muncul setelah admin mengisi sesuatu. Membuka
  // dialog atau memilih jenis belum dihitung: menuduh isian yang belum
  // sempat diketik membuat syarat terbaca seperti tuntutan.
  const [touched, setTouched] = useState(false)

  /** Perubahan isian apa pun; `touched` diurus pemanggil sesuai jenisnya. */
  const updateForm = (patch: Partial<InfoForm>) => {
    setForm((previous) => ({ ...previous, ...patch }))
  }

  const warehouses = useQuery({
    queryKey: ['master', 'warehouses'],
    queryFn: fetchWarehouses,
    enabled: open,
    staleTime: 60_000,
  })

  const save = useMutation({
    mutationFn: (payload: InfoItemInput) =>
      item ? updateInfoItem(item.id, payload) : createInfoItem(payload),
    onSuccess: () => {
      toast.success(item ? t('infoBoard.saved') : t('infoBoard.created'))
      void queryClient.invalidateQueries({ queryKey: ['info'] })
      onOpenChange(false)
    },
    onError: (error) => {
      // Pesan server (Zod) ditampilkan apa adanya; toast hanya pelengkap supaya
      // Admin tetap melihat kegagalan walau sedang di posisi lain di dialog.
      const details = axios.isAxiosError<ApiErrorBody>(error)
        ? error.response?.data?.error?.details
        : undefined
      setServerError({
        message: apiErrorMessage(error),
        field: errorFieldFromDetails(details),
      })
      toast.error(apiErrorMessage(error))
    },
  })

  const steps = filledSteps(form)

  const problem = validateInfoForm(form)
  const error = problem ? t(problem.messageKey, problem.vars) : null
  const uploading = pendingUploads > 0
  const blocked = !!error || uploading || save.isPending

  const changeKind = (kind: InfoKind) => {
    if (kind === form.kind) return
    // Langkah hanya milik panduan; pindah jenis berarti server akan membuangnya.
    if (form.steps.length > 0 && kind !== 'GUIDE') {
      setPendingKind(kind)
      return
    }
    if (kind !== 'GUIDE') setPendingUploads(0)
    setForm({ ...form, kind })
  }

  const submit = () => {
    if (blocked) return
    const publishedAt = localInputToIso(form.publishedAt)
    const payload: InfoItemInput = {
      kind: form.kind,
      title: form.title.trim(),
      body: form.body.trim() || null,
      warehouseId: form.warehouseId ? Number(form.warehouseId) : null,
      isPinned: form.isPinned,
      isActive: form.isActive,
      // `publishedAt: null` dibaca server sebagai null, bukan "tidak diubah",
      // sehingga item yang sudah terbit akan diterbitkan ulang sebagai "sekarang".
      // Tanpa nilai baru, kunci ini dihilangkan: PATCH mempertahankan nilai lama
      // dan POST memakai bawaan server.
      ...(publishedAt ? { publishedAt } : {}),
      expiresAt: localInputToIso(form.expiresAt),
      // Langkah hanya dikirim untuk panduan; jenis lain selalu menyimpan daftar
      // kosong di server.
      steps:
        form.kind === 'GUIDE'
          ? steps.map((step) => ({
              title: step.title.trim() || null,
              body: step.body.trim() || null,
              imageUrl: step.imageUrl,
              videoUrl: step.videoUrl.trim() || null,
            }))
          : [],
    }
    save.mutate(payload)
  }

  /** Isian yang ditunjuk server (`details[].path`), contohnya `steps`. */
  const fieldError = (field: string) =>
    serverError?.field === field ? serverError.message : null

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-2xl'>
          <DialogHeader>
            <DialogTitle>
              {item ? t('infoBoard.editTitle') : t('infoBoard.createTitle')}
            </DialogTitle>
            <DialogDescription>
              {item ? t('infoBoard.editDesc') : t('infoBoard.createDesc')}
            </DialogDescription>
          </DialogHeader>

          <div className='grid gap-3'>
            <div className='space-y-1'>
              <Label>{t('infoBoard.label.kind')}</Label>
              <Select
                value={form.kind}
                onValueChange={(value) => changeKind(value as InfoKind)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INFO_KINDS.map((kind) => (
                    <SelectItem key={kind} value={kind}>
                      {t(infoKindLabelKey[kind])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className='space-y-1'>
              <Label htmlFor='info-title'>{t('infoBoard.label.title')}</Label>
              <Input
                id='info-title'
                value={form.title}
                maxLength={INFO_LIMITS.title}
                placeholder={t('infoBoard.placeholder.title')}
                onChange={(event) => {
                  setTouched(true)
                  updateForm({ title: event.target.value })
                }}
              />
              {fieldError('title') && (
                <p className='text-xs text-destructive'>
                  {fieldError('title')}
                </p>
              )}
            </div>

            <div className='space-y-1'>
              <Label htmlFor='info-body'>{t('infoBoard.label.body')}</Label>
              <Textarea
                id='info-body'
                value={form.body}
                maxLength={INFO_LIMITS.body}
                rows={4}
                placeholder={t('infoBoard.placeholder.body')}
                onChange={(event) => {
                  setTouched(true)
                  updateForm({ body: event.target.value })
                }}
              />
              {fieldError('body') && (
                <p className='text-xs text-destructive'>{fieldError('body')}</p>
              )}
            </div>

            <div className='space-y-1'>
              <Label>{t('infoBoard.label.warehouse')}</Label>
              <Select
                value={form.warehouseId || 'ALL'}
                onValueChange={(value) =>
                  updateForm({
                    warehouseId: value === 'ALL' ? '' : value,
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='ALL'>
                    {t('infoBoard.allWarehouses')}
                  </SelectItem>
                  {(warehouses.data ?? []).map((warehouse) => (
                    <SelectItem key={warehouse.id} value={String(warehouse.id)}>
                      {warehouse.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className='text-xs text-muted-foreground'>
                {t('infoBoard.hint.warehouse')}
              </p>
            </div>

            <div className='grid gap-3 sm:grid-cols-2'>
              <div className='space-y-1'>
                <Label htmlFor='info-published'>
                  {t('infoBoard.label.publishedAt')}
                </Label>
                <Input
                  id='info-published'
                  type='datetime-local'
                  value={form.publishedAt}
                  onChange={(event) =>
                    updateForm({ publishedAt: event.target.value })
                  }
                />
                <p className='text-xs text-muted-foreground'>
                  {t('infoBoard.hint.publishedAt')}
                </p>
              </div>
              <div className='space-y-1'>
                <Label htmlFor='info-expires'>
                  {t('infoBoard.label.expiresAt')}
                </Label>
                <Input
                  id='info-expires'
                  type='datetime-local'
                  value={form.expiresAt}
                  onChange={(event) =>
                    updateForm({ expiresAt: event.target.value })
                  }
                />
                <p className='text-xs text-muted-foreground'>
                  {t('infoBoard.hint.expiresAt')}
                </p>
                {fieldError('expiresAt') && (
                  <p className='text-xs text-destructive'>
                    {fieldError('expiresAt')}
                  </p>
                )}
              </div>
            </div>

            <div className='space-y-2'>
              <div className='flex items-center justify-between gap-3 rounded-md border p-3'>
                <div>
                  <p className='text-sm font-medium'>
                    {t('infoBoard.label.isPinned')}
                  </p>
                  <p className='text-xs text-muted-foreground'>
                    {t('infoBoard.hint.pinned')}
                  </p>
                </div>
                <Switch
                  checked={form.isPinned}
                  onCheckedChange={(checked) =>
                    updateForm({ isPinned: checked })
                  }
                />
              </div>
              <div className='flex items-center justify-between gap-3 rounded-md border p-3'>
                <div>
                  <p className='text-sm font-medium'>
                    {t('infoBoard.label.isActive')}
                  </p>
                  <p className='text-xs text-muted-foreground'>
                    {t('infoBoard.hint.active')}
                  </p>
                </div>
                <Switch
                  checked={form.isActive}
                  onCheckedChange={(checked) =>
                    updateForm({ isActive: checked })
                  }
                />
              </div>
            </div>

            {form.kind === 'GUIDE' && (
              <div className='space-y-1'>
                <StepsEditor
                  steps={form.steps}
                  disabled={save.isPending}
                  onChange={(next) => {
                    setTouched(true)
                    updateForm({ steps: next })
                  }}
                  onUploadingChange={setPendingUploads}
                />
                {fieldError('steps') && (
                  <p className='text-xs text-destructive'>
                    {fieldError('steps')}
                  </p>
                )}
              </div>
            )}

            {error && touched && (
              <p role='alert' className='text-sm text-destructive'>
                {error}
              </p>
            )}
            {/* Galat server tetap tampil sampai isian diubah, supaya Admin tidak
                kehilangan alasan penolakan saat toast sudah hilang. */}
            {serverError && !fieldError(serverError.field ?? '') && (
              <p role='alert' className='text-sm text-destructive'>
                {serverError.message}
              </p>
            )}
          </div>

          <DialogFooter>
            {/* Alasan tombol Save tidak bisa ditekan, di samping tombolnya:
                tanpa ini tombol mati terasa seperti kerusakan. */}
            {(error || uploading) && (
              <p
                role='status'
                className='mr-auto self-center text-xs text-muted-foreground'
              >
                {uploading
                  ? t('infoBoard.steps.uploading')
                  : t('infoBoard.fixBeforeSave')}
              </p>
            )}
            <Button
              variant='outline'
              disabled={save.isPending}
              onClick={() => onOpenChange(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button disabled={blocked} onClick={submit}>
              {save.isPending && <Loader2 className='animate-spin' />}
              {item ? t('infoBoard.saveAction') : t('infoBoard.createAction')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pendingKind !== null}
        onOpenChange={(next) => {
          if (!next) setPendingKind(null)
        }}
        destructive
        title={t('infoBoard.kindChangeTitle')}
        desc={t('infoBoard.kindChangeBody', { count: form.steps.length })}
        cancelBtnText={t('common.cancel')}
        confirmText={t('infoBoard.kindChangeConfirm')}
        handleConfirm={() => {
          if (pendingKind) {
            updateForm({ kind: pendingKind, steps: [] })
            setPendingUploads(0)
          }
          setPendingKind(null)
        }}
      />
    </>
  )
}
