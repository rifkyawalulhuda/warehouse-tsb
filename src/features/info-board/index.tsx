/**
 * Papan Informasi (Admin): daftar item yang tampil di Beranda customer.
 *
 * Satu tabel, satu dialog, dua dialog konfirmasi. Halaman ini menulis; tampilan
 * customer-nya ada di Beranda dan tidak diulang di sini (tidak ada pratinjau).
 */
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { PencilLine, Pin, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { apiErrorMessage } from '@/lib/api/client'
import { deleteInfoItem, fetchInfoItems } from '@/lib/api/endpoints'
import type { InfoItem } from '@/lib/api/types'
import { formatDateTime } from '@/lib/format'
import { useT } from '@/lib/i18n'
import { useNow } from '@/hooks/use-now'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DataTable, DataTableColumnHeader } from '@/components/data-table'
import { Main } from '@/components/layout/main'
import { PageHeader } from '@/components/page-header'
import { ErrorBlock, LoadingBlock } from '@/components/query-state'
import { InfoItemDialog } from './components/item-dialog'
import {
  infoKindLabelKey,
  infoStatus,
  infoStatusLabelKey,
  type InfoStatus,
} from './shared'

const STATUS_BADGE: Record<InfoStatus, string> = {
  active:
    'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300',
  scheduled:
    'border-sky-300 text-sky-700 dark:border-sky-800 dark:text-sky-300',
  expired: 'border-border text-muted-foreground',
  inactive: 'border-border text-muted-foreground',
}

export function InfoBoardPage() {
  const t = useT()
  const queryClient = useQueryClient()
  // Jadwal berjalan terus; status baris tidak boleh membeku pada saat halaman
  // dibuka saja.
  const now = useNow().getTime()
  const [createOpen, setCreateOpen] = useState(false)
  // `undefined` = dialog tertutup; `null` di dalam `editing` berarti item baru,
  // jadi dialog ubah selalu terbuka untuk item yang sudah ada.
  const [editing, setEditing] = useState<InfoItem | null | undefined>(undefined)
  const [deleting, setDeleting] = useState<InfoItem | null>(null)

  const items = useQuery({
    queryKey: ['info', 'items'],
    queryFn: fetchInfoItems,
  })

  const remove = useMutation({
    mutationFn: (id: string) => deleteInfoItem(id),
    onSuccess: () => {
      toast.success(t('infoBoard.deleted'))
      void queryClient.invalidateQueries({ queryKey: ['info'] })
      setDeleting(null)
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  })

  const columns = useMemo<ColumnDef<InfoItem>[]>(
    () => [
      {
        accessorFn: (item) => t(infoKindLabelKey[item.kind]),
        id: 'kind',
        meta: { label: t('infoBoard.col.kind') },
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('infoBoard.col.kind')}
          />
        ),
        cell: ({ row }) => (
          <Badge variant='outline'>
            {t(infoKindLabelKey[row.original.kind])}
          </Badge>
        ),
      },
      {
        accessorKey: 'title',
        enableGlobalFilter: true,
        meta: { label: t('infoBoard.col.title'), cellClassName: 'font-medium' },
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('infoBoard.col.title')}
          />
        ),
        cell: ({ row }) => (
          <div className='flex items-center gap-2'>
            {row.original.isPinned && (
              <Pin
                className='size-3.5 shrink-0 text-muted-foreground'
                aria-label={t('infoBoard.pinned')}
              />
            )}
            <div className='min-w-0'>
              <p className='truncate'>{row.original.title}</p>
              {row.original.kind === 'GUIDE' &&
                row.original.steps.length > 0 && (
                  <p className='text-xs text-muted-foreground'>
                    {t('infoBoard.stepCount', {
                      count: row.original.steps.length,
                    })}
                  </p>
                )}
            </div>
          </div>
        ),
      },
      {
        id: 'target',
        accessorFn: (item) =>
          item.warehouseName ?? t('infoBoard.allWarehouses'),
        enableGlobalFilter: true,
        meta: {
          label: t('infoBoard.col.target'),
          cellClassName: 'text-sm text-muted-foreground',
        },
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('infoBoard.col.target')}
          />
        ),
        cell: ({ row }) =>
          row.original.warehouseName ?? t('infoBoard.allWarehouses'),
      },
      {
        id: 'status',
        accessorFn: (item) => infoStatus(item, now),
        enableGlobalFilter: false,
        meta: { label: t('infoBoard.col.status') },
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('infoBoard.col.status')}
          />
        ),
        cell: ({ row }) => {
          const status = infoStatus(row.original, now)
          return (
            <div className='space-y-0.5'>
              <Badge variant='outline' className={STATUS_BADGE[status]}>
                {t(infoStatusLabelKey[status])}
              </Badge>
              {status === 'scheduled' && (
                <p className='text-xs text-muted-foreground'>
                  {formatDateTime(row.original.publishedAt)}
                </p>
              )}
              {status === 'expired' && row.original.expiresAt && (
                <p className='text-xs text-muted-foreground'>
                  {formatDateTime(row.original.expiresAt)}
                </p>
              )}
            </div>
          )
        },
      },
      {
        id: 'sortOrder',
        accessorFn: (item) => item.sortOrder ?? 0,
        enableGlobalFilter: false,
        meta: {
          label: t('infoBoard.col.order'),
          cellClassName: 'text-sm tabular-nums',
        },
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('infoBoard.col.order')}
          />
        ),
      },
      {
        id: 'actions',
        enableSorting: false,
        enableHiding: false,
        meta: {
          label: t('infoBoard.col.actions'),
          headerClassName: 'text-right',
          cellClassName: 'text-right',
        },
        header: () => <span>{t('infoBoard.col.actions')}</span>,
        cell: ({ row }) => (
          <div className='flex justify-end gap-1'>
            <Button
              size='sm'
              variant='outline'
              title={t('infoBoard.edit')}
              onClick={() => setEditing(row.original)}
            >
              <PencilLine />
              {t('common.edit')}
            </Button>
            <Button
              size='sm'
              variant='ghost'
              className='text-destructive hover:text-destructive'
              title={t('infoBoard.delete')}
              onClick={() => setDeleting(row.original)}
            >
              <Trash2 />
              {t('infoBoard.delete')}
            </Button>
          </div>
        ),
      },
    ],
    [now, t]
  )

  const list = items.data

  return (
    <Main className='flex flex-1 flex-col gap-6'>
      <PageHeader
        title={t('infoBoard.title')}
        description={t('infoBoard.description')}
        actions={
          <Button size='sm' onClick={() => setCreateOpen(true)}>
            <Plus /> {t('infoBoard.create')}
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>
            {t('infoBoard.listTitle')}
          </CardTitle>
          <CardDescription>
            {list
              ? t('infoBoard.count', { count: list.length })
              : t('common.loading')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {items.isPending ? (
            <LoadingBlock label={t('infoBoard.loading')} />
          ) : items.isError ? (
            <ErrorBlock
              error={items.error}
              onRetry={() => void items.refetch()}
            />
          ) : list && list.length === 0 ? (
            // Tanpa item, tabel kosong hanya memberi kalimat. Tombol di sini
            // memendekkan jalan dari "belum ada apa-apa" ke isian pertama.
            <div className='flex flex-col items-center gap-3 py-8 text-center'>
              <p className='text-sm text-muted-foreground'>
                {t('infoBoard.empty')}
              </p>
              <Button
                size='sm'
                variant='outline'
                onClick={() => setCreateOpen(true)}
              >
                <Plus /> {t('infoBoard.create')}
              </Button>
            </div>
          ) : (
            <DataTable
              columns={columns}
              data={list ?? []}
              getRowId={(item) => item.id}
              emptyMessage={t('infoBoard.empty')}
              searchPlaceholder={t('infoBoard.searchPlaceholder')}
            />
          )}
        </CardContent>
      </Card>

      {createOpen && (
        <InfoItemDialog
          item={null}
          open
          onOpenChange={(open) => {
            if (!open) setCreateOpen(false)
          }}
        />
      )}

      {editing && (
        <InfoItemDialog
          key={editing.id}
          item={editing}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(undefined)
          }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        destructive
        isLoading={remove.isPending}
        title={t('infoBoard.deleteTitle')}
        desc={t('infoBoard.deleteBody', { title: deleting?.title ?? '' })}
        cancelBtnText={t('common.cancel')}
        confirmText={t('infoBoard.delete')}
        handleConfirm={() => {
          if (deleting) remove.mutate(deleting.id)
        }}
      />
    </Main>
  )
}
