import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { Loader2, MailPlus, PencilLine, Users } from 'lucide-react'
import { toast } from 'sonner'
import { apiErrorCode, apiErrorMessage } from '@/lib/api/client'
import {
  createCustomerAccount,
  resendCustomerInvitation,
  sendCustomerPasswordReset,
  updateCustomerAccount,
} from '@/lib/api/endpoints'
import type { CustomerAccount } from '@/lib/api/types'
import { formatDate } from '@/lib/format'
import { useT } from '@/lib/i18n'
import { Badge } from '@/components/ui/badge'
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
import { Switch } from '@/components/ui/switch'
import { DataTable, DataTableColumnHeader } from '@/components/data-table'

/**
 * Daftar akun login milik satu customer.
 *
 * Admin tidak pernah mengetik kata sandi di sini: akun dibuat dengan status
 * "menunggu aktivasi", lalu pemiliknya membuat sendiri kata sandi lewat tautan
 * yang dikirim ke emailnya. Tombol kirim hanya muncul untuk akun aktif karena
 * server menolak mengirim ke akun yang dinonaktifkan.
 */
export function CustomerAccountsPanel({
  customerId,
  accounts,
  onChanged,
}: {
  customerId: string
  accounts: CustomerAccount[]
  onChanged: () => void
}) {
  const t = useT()
  const [accountForm, setAccountForm] = useState({
    name: '',
    email: '',
    phone: '',
  })
  const [editingAccount, setEditingAccount] = useState<CustomerAccount | null>(
    null
  )

  const accountValid =
    accountForm.name.trim().length >= 2 &&
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(accountForm.email.trim())

  const addAccount = useMutation({
    mutationFn: () =>
      createCustomerAccount(customerId, {
        name: accountForm.name.trim(),
        email: accountForm.email.trim(),
        ...(accountForm.phone.trim()
          ? { phone: accountForm.phone.trim() }
          : {}),
      }),
    onSuccess: (created) => {
      setAccountForm({ name: '', email: '', phone: '' })
      if (created.invitationSent) {
        toast.success(
          t('master.customers.invitationSent', { email: created.email })
        )
      } else {
        toast.warning(t('master.customers.invitationFailed'))
      }
      onChanged()
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  })

  const toggleAccount = useMutation({
    mutationFn: (input: { userId: string; isActive: boolean }) =>
      updateCustomerAccount(customerId, input.userId, {
        isActive: input.isActive,
      }),
    onSuccess: () => {
      toast.success(t('master.customers.accountUpdated'))
      onChanged()
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  })

  /** Kirim-ulang undangan dan tautan reset berbagi penanganan galat yang sama. */
  function sendFailed(error: unknown) {
    if (apiErrorCode(error) === 'INVITE_COOLDOWN') {
      toast.warning(t('master.customers.cooldown'))
      return
    }
    toast.error(apiErrorMessage(error))
  }

  const resend = useMutation({
    mutationFn: (userId: string) =>
      resendCustomerInvitation(customerId, userId),
    onSuccess: () => {
      toast.success(t('master.customers.resendSent'))
      onChanged()
    },
    onError: sendFailed,
  })

  const reset = useMutation({
    mutationFn: (userId: string) =>
      sendCustomerPasswordReset(customerId, userId),
    onSuccess: () => {
      toast.success(t('master.customers.resetSent'))
      onChanged()
    },
    onError: sendFailed,
  })

  const sending = resend.isPending || reset.isPending

  const columns: ColumnDef<CustomerAccount>[] = [
    {
      accessorKey: 'name',
      meta: {
        label: t('master.field.name'),
        cellClassName: 'text-sm font-medium',
      },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('master.field.name')} />
      ),
    },
    {
      accessorKey: 'email',
      meta: {
        label: t('master.field.email'),
        cellClassName: 'text-sm text-muted-foreground',
      },
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('master.field.email')}
        />
      ),
      cell: ({ row }) => (
        <>
          {row.original.email}
          <span className='block text-xs'>
            {t('master.customers.createdAt', {
              date: formatDate(row.original.createdAt),
            })}
          </span>
        </>
      ),
    },
    {
      id: 'status',
      accessorFn: (account) => account.hasPassword,
      enableGlobalFilter: false,
      meta: { label: t('master.field.status') },
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('master.field.status')}
        />
      ),
      cell: ({ row }) => {
        const account = row.original
        if (!account.hasPassword) {
          return (
            <Badge className='border-amber-600/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'>
              {t('master.customers.accountPending')}
            </Badge>
          )
        }
        return account.isActive ? (
          <Badge className='border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300'>
            {t('master.customers.accountActive')}
          </Badge>
        ) : (
          <Badge variant='secondary'>
            {t('master.customers.accountInactive')}
          </Badge>
        )
      },
    },
    {
      id: 'active',
      accessorFn: (account) => account.isActive,
      enableGlobalFilter: false,
      meta: {
        label: t('master.field.active'),
        headerClassName: 'text-end',
        cellClassName: 'text-end',
      },
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('master.field.active')}
        />
      ),
      cell: ({ row }) => (
        <Switch
          checked={row.original.isActive}
          disabled={toggleAccount.isPending}
          onCheckedChange={(checked) =>
            toggleAccount.mutate({
              userId: row.original.id,
              isActive: checked,
            })
          }
        />
      ),
    },
    {
      id: 'actions',
      enableSorting: false,
      enableHiding: false,
      meta: {
        label: t('master.field.action'),
        headerClassName: 'text-end',
        cellClassName: 'text-end',
      },
      header: () => <span>{t('master.field.action')}</span>,
      cell: ({ row }) => {
        const account = row.original
        return (
          <div className='flex justify-end gap-2'>
            {account.isActive &&
              (account.hasPassword ? (
                <Button
                  size='sm'
                  variant='outline'
                  disabled={sending}
                  onClick={() => reset.mutate(account.id)}
                >
                  {t('master.customers.resetLink')}
                </Button>
              ) : (
                <Button
                  size='sm'
                  variant='outline'
                  disabled={sending}
                  onClick={() => resend.mutate(account.id)}
                >
                  {t('master.customers.resendInvitation')}
                </Button>
              ))}
            <Button
              size='sm'
              variant='outline'
              onClick={() => setEditingAccount(account)}
            >
              <PencilLine />
              {t('master.edit')}
            </Button>
          </div>
        )
      },
    },
  ]

  return (
    <div className='space-y-3 border-t pt-4'>
      <div className='flex items-center gap-2'>
        <Users className='size-4 text-muted-foreground' />
        <p className='text-sm font-medium'>
          {t('master.customers.loginAccounts')}
        </p>
      </div>

      {accounts.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('master.customers.accountsEmpty')}
        </p>
      ) : (
        <DataTable
          columns={columns}
          data={accounts}
          getRowId={(account) => account.id}
          pageSize={5}
        />
      )}

      <div className='grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_1fr_1fr_auto]'>
        <div className='grid gap-1'>
          <Label htmlFor='acc-name' className='sr-only'>
            {t('master.customers.staffName')}
          </Label>
          <Input
            id='acc-name'
            placeholder={t('master.customers.staffName')}
            value={accountForm.name}
            onChange={(event) =>
              setAccountForm({ ...accountForm, name: event.target.value })
            }
          />
        </div>
        <div className='grid gap-1'>
          <Label htmlFor='acc-email' className='sr-only'>
            {t('master.field.email')}
          </Label>
          <Input
            id='acc-email'
            type='email'
            placeholder={t('master.customers.emailLoginPlaceholder')}
            value={accountForm.email}
            onChange={(event) =>
              setAccountForm({ ...accountForm, email: event.target.value })
            }
          />
        </div>
        <div className='grid gap-1'>
          <Label htmlFor='acc-phone' className='sr-only'>
            {t('master.phoneLabel')}
          </Label>
          <Input
            id='acc-phone'
            type='tel'
            placeholder={t('master.phoneLabel')}
            value={accountForm.phone}
            onChange={(event) =>
              setAccountForm({ ...accountForm, phone: event.target.value })
            }
          />
        </div>
        <Button
          size='sm'
          disabled={!accountValid || addAccount.isPending}
          onClick={() => addAccount.mutate()}
        >
          {addAccount.isPending ? (
            <Loader2 className='animate-spin' />
          ) : (
            <MailPlus />
          )}
          {t('master.customers.inviteAccount')}
        </Button>
      </div>

      {editingAccount && (
        <EditCustomerAccountDialog
          key={editingAccount.id}
          customerId={customerId}
          account={editingAccount}
          onOpenChange={(open) => {
            if (!open) setEditingAccount(null)
          }}
          onSaved={() => {
            setEditingAccount(null)
            onChanged()
          }}
        />
      )}
    </div>
  )
}

/**
 * Ubah satu akun: nama, email, No. HP, dan status aktif. Kata sandi tidak
 * ditawarkan di sini — pemilik akun mengaturnya lewat tautan email.
 */
function EditCustomerAccountDialog({
  customerId,
  account,
  onOpenChange,
  onSaved,
}: {
  customerId: string
  account: CustomerAccount
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const t = useT()
  const [form, setForm] = useState({
    name: account.name,
    email: account.email,
    phone: account.phone ?? '',
    isActive: account.isActive,
  })

  const save = useMutation({
    mutationFn: () =>
      updateCustomerAccount(customerId, account.id, {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || null,
        isActive: form.isActive,
      }),
    onSuccess: () => {
      const emailChanged =
        form.email.trim().toLowerCase() !== account.email.toLowerCase()
      if (emailChanged && !account.hasPassword) {
        toast.warning(t('master.customers.emailChangedPending'))
      } else {
        toast.success(t('master.customers.accountSaved'))
      }
      onSaved()
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  })

  const valid =
    form.name.trim().length >= 2 &&
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('master.editAccount')}</DialogTitle>
          <DialogDescription>
            {t('master.customers.editAccountDescription')}
          </DialogDescription>
        </DialogHeader>

        <div className='grid gap-3'>
          <div className='space-y-1'>
            <Label htmlFor='acc-edit-name'>
              {t('master.customers.nameLabel')}
            </Label>
            <Input
              id='acc-edit-name'
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='acc-edit-email'>{t('master.field.email')}</Label>
            <Input
              id='acc-edit-email'
              type='email'
              value={form.email}
              onChange={(event) =>
                setForm({ ...form, email: event.target.value })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='acc-edit-phone'>{t('master.phoneLabel')}</Label>
            <Input
              id='acc-edit-phone'
              type='tel'
              value={form.phone}
              onChange={(event) =>
                setForm({ ...form, phone: event.target.value })
              }
            />
          </div>
          <div className='flex items-center justify-between rounded-md border p-3'>
            <Label htmlFor='acc-edit-active'>{t('master.field.active')}</Label>
            <Switch
              id='acc-edit-active'
              checked={form.isActive}
              onCheckedChange={(checked) =>
                setForm({ ...form, isActive: checked })
              }
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            {t('master.cancel')}
          </Button>
          <Button
            disabled={!valid || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending && <Loader2 className='animate-spin' />}
            {t('master.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
