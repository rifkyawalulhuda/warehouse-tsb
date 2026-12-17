import { account } from './account'
import { approvals } from './approvals'
import { auth } from './auth'
import { bookings } from './bookings'
import { common } from './common'
import { customerDashboard } from './customer-dashboard'
import { dashboard } from './dashboard'
import { dashboardLayout } from './dashboard-layout'
import { dock } from './dock'
import { history } from './history'
import { infoBoard } from './info-board'
import { infoPage } from './info-page'
import { master } from './master'
import { map } from './map'
import { ops } from './ops'
import { queue } from './queue'
import { reports } from './reports'
import { settings } from './settings'
import { ticket } from './ticket'
import { users } from './users'

/** Kamus sumber. Setiap kunci bahasa Inggris wajib ada untuk kunci di sini. */
export const id = {
  ...common,
  ...auth,
  ...account,
  ...approvals,
  ...bookings,
  ...ticket,
  ...reports,
  ...customerDashboard,
  ...dashboard,
  ...dashboardLayout,
  ...history,
  ...infoBoard,
  ...infoPage,
  ...queue,
  ...dock,
  ...master,
  ...map,
  ...ops,
  ...users,
  ...settings,
}

export type MessageKey = keyof typeof id
