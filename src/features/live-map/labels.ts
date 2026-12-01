import type { DockActivity } from '@/lib/api/types'
import type { MessageKey, Vars } from '@/lib/i18n'

type Translate = (key: MessageKey, vars?: Vars) => string

/**
 * Label aktivitas untuk peta.
 *
 * `allowedActivity` pada dock bisa bernilai `BOTH`, yang tidak ada di tipe
 * `ActivityType` — karena itu parameternya memakai `DockActivity`.
 */
export function activityLabel(
  t: Translate,
  activity: DockActivity | null | undefined
): string {
  if (!activity) return '—'
  if (activity === 'BOTH') return t('dock.activityBoth')
  return activity === 'LOADING'
    ? t('dock.activityLoading')
    : t('dock.activityUnloading')
}
