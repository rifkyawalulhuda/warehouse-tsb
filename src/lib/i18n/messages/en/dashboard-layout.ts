import type { dashboardLayout } from '../id/dashboard-layout'

export const dashboardLayoutEn: Record<keyof typeof dashboardLayout, string> = {
  'dashboardLayout.open': 'Customise view',
  'dashboardLayout.title': 'Customise dashboard',
  'dashboardLayout.desc':
    'Move cards with the arrow buttons. Hidden cards stay saved here.',
  'dashboardLayout.note.customer':
    'The action band and your next booking always stay on top.',
  'dashboardLayout.moveUp': 'Move {name} up',
  'dashboardLayout.moveDown': 'Move {name} down',
  'dashboardLayout.show': 'Show {name}',
  'dashboardLayout.hide': 'Hide {name}',
  'dashboardLayout.hiddenBadge': 'Hidden',
  'dashboardLayout.reset': 'Restore default order',
  'dashboardLayout.done': 'Done',
  'dashboardLayout.allHidden.title': 'All cards are hidden',
  'dashboardLayout.allHidden.desc':
    'Turn the cards you need back on through Customise view.',
  'dashboardLayout.allHidden.action': 'Open Customise view',
  'dashboardLayout.saveFailed': 'Layout was not saved. Try again.',
  'dashboardLayout.card.info': 'Information board',
  'dashboardLayout.card.onsite': 'Your trucks on site',
  'dashboardLayout.card.metrics': 'Last 30 days',
  'dashboardLayout.card.trend': '14-day trend',
  'dashboardLayout.card.kpi': "Today's KPIs",
  'dashboardLayout.card.docks': 'Dock map',
  'dashboardLayout.card.late': 'Late queue',
  'dashboardLayout.card.schedule': "Today's schedule",
  'dashboardLayout.card.activity': 'Recent activity',
  'dashboardLayout.card.charts': 'Arrivals & process time',
}
