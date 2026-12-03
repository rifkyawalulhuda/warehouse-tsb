import { ArrowDown, ArrowUp, Eye, EyeOff, LayoutGrid, RotateCcw } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import type { DashboardCardMeta } from '../model'

export function LayoutTrigger({ onClick }: { onClick: () => void }) {
  const t = useT()
  return (
    <Button variant='outline' size='sm' onClick={onClick}>
      <LayoutGrid />
      {t('dashboardLayout.open')}
    </Button>
  )
}

type LayoutSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  ordered: DashboardCardMeta[]
  hidden: string[]
  isSaving: boolean
  onMove: (key: string, delta: -1 | 1) => void
  onToggle: (key: string) => void
  onReset: () => void
  /** Kalimat khusus dashboard ini, mis. apa yang selalu tetap di atas. */
  note?: string
}

/**
 * Panel pengatur susunan kartu.
 *
 * Dipakai tombol panah, bukan seret-lepas, karena di layar sentuh menggeser
 * kartu bentrok dengan menggulir halaman — dan tombol juga bisa dipakai
 * keyboard. Setiap tombol membawa nama kartunya di label aksesibilitas supaya
 * pembaca layar tidak hanya mendengar "naikkan".
 */
export function LayoutSheet({
  open,
  onOpenChange,
  ordered,
  hidden,
  isSaving,
  onMove,
  onToggle,
  onReset,
  note,
}: LayoutSheetProps) {
  const t = useT()

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side='right' className='gap-0'>
        <SheetHeader>
          <SheetTitle>{t('dashboardLayout.title')}</SheetTitle>
          <SheetDescription>{t('dashboardLayout.desc')}</SheetDescription>
        </SheetHeader>

        <ul className='flex-1 space-y-1 overflow-y-auto px-4 pb-4'>
          {ordered.map((card, index) => {
            const label = t(card.labelKey)
            const isHidden = hidden.includes(card.key)
            return (
              <li
                key={card.key}
                className={cn(
                  'flex items-center gap-2 rounded-md border px-3 py-2',
                  isHidden && 'bg-muted/50'
                )}
              >
                <span className='min-w-0 flex-1'>
                  <span className='flex items-center gap-2'>
                    <span className='truncate text-sm font-medium'>{label}</span>
                    {isHidden && (
                      <Badge variant='secondary' className='shrink-0'>
                        {t('dashboardLayout.hiddenBadge')}
                      </Badge>
                    )}
                  </span>
                </span>

                <Button
                  variant='ghost'
                  size='icon'
                  aria-label={t('dashboardLayout.moveUp', { name: label })}
                  disabled={index === 0}
                  onClick={() => onMove(card.key, -1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  variant='ghost'
                  size='icon'
                  aria-label={t('dashboardLayout.moveDown', { name: label })}
                  disabled={index === ordered.length - 1}
                  onClick={() => onMove(card.key, 1)}
                >
                  <ArrowDown />
                </Button>

                <span
                  className='flex items-center gap-1.5 border-s ps-2'
                  title={isHidden ? t('dashboardLayout.show', { name: label }) : t('dashboardLayout.hide', { name: label })}
                >
                  {isHidden ? (
                    <EyeOff className='size-4 text-muted-foreground' aria-hidden />
                  ) : (
                    <Eye className='size-4 text-muted-foreground' aria-hidden />
                  )}
                  <Switch
                    checked={!isHidden}
                    onCheckedChange={() => onToggle(card.key)}
                    aria-label={
                      isHidden
                        ? t('dashboardLayout.show', { name: label })
                        : t('dashboardLayout.hide', { name: label })
                    }
                  />
                </span>
              </li>
            )
          })}
        </ul>

        <SheetFooter className='border-t'>
          {note && <p className='text-xs text-muted-foreground'>{note}</p>}
          <div className='flex items-center justify-between gap-2'>
            <Button
              variant='ghost'
              size='sm'
              onClick={onReset}
              disabled={isSaving}
            >
              <RotateCcw />
              {t('dashboardLayout.reset')}
            </Button>
            <Button size='sm' onClick={() => onOpenChange(false)}>
              {t('dashboardLayout.done')}
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

export function EmptyLayoutNotice({ onOpen }: { onOpen: () => void }) {
  const t = useT()
  return (
    <div className='rounded-lg border border-dashed p-6 text-center'>
      <p className='text-sm font-medium'>{t('dashboardLayout.allHidden.title')}</p>
      <p className='mt-1 text-sm text-muted-foreground'>
        {t('dashboardLayout.allHidden.desc')}
      </p>
      <Button variant='outline' size='sm' className='mt-3' onClick={onOpen}>
        {t('dashboardLayout.allHidden.action')}
      </Button>
    </div>
  )
}
