import type { MessageKey } from '../id'
import { account } from './account'
import { approvals } from './approvals'
import { auth } from './auth'
import { bookings } from './bookings'
import { common } from './common'
import { customerDashboardEn } from './customer-dashboard'
import { dashboard } from './dashboard'
import { dashboardLayoutEn } from './dashboard-layout'
import { dock } from './dock'
import { history } from './history'
import { infoBoard } from './info-board'
import { infoPageEn } from './info-page'
import { master } from './master'
import { map } from './map'
import { ops } from './ops'
import { queue } from './queue'
import { reports } from './reports'
import { settings } from './settings'
import { ticket } from './ticket'
import { users } from './users'

export const en: Record<MessageKey, string> = {
  ...common,
  ...auth,
  ...account,
  ...approvals,
  ...bookings,
  ...ticket,
  ...reports,
  ...customerDashboardEn,
  ...dashboard,
  ...dashboardLayoutEn,
  ...history,
  ...infoBoard,
  ...infoPageEn,
  ...queue,
  ...dock,
  ...master,
  ...map,
  ...ops,
  ...users,
  ...settings,
}
