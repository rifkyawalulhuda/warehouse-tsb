import type { customerDashboard } from '../id/customer-dashboard'

/**
 * Terjemahan Inggris untuk dashboard customer. Tipenya diturunkan dari kamus
 * Indonesia, jadi kunci yang terlewat di sini gagal saat type-check.
 */
export const customerDashboardEn: Record<
  keyof typeof customerDashboard,
  string
> = {
  'customerDashboard.title': 'Dashboard',
  'customerDashboard.subtitle': 'Operations summary for {name}.',

  'customerDashboard.actions.title': 'Needs your attention',
  'customerDashboard.actions.desc':
    '{count} bookings are waiting on you. Until they are done, trucks cannot run on schedule.',
  'customerDashboard.actions.clear':
    'Nothing needs your attention. All your bookings are in order.',
  'customerDashboard.actions.incomplete':
    'Booking details are incomplete — add the plate number and truck type.',
  'customerDashboard.actions.approval':
    'Waiting for admin approval. Nothing to do but make sure the details are correct.',
  'customerDashboard.actions.open': 'Open booking',
  'customerDashboard.actions.dueIn': '{count} min left',
  'customerDashboard.actions.duePassed': 'past due',

  'customerDashboard.onsite.title': 'Your trucks on site',
  'customerDashboard.onsite.desc':
    "Today's truck positions, updated automatically as officers change status.",
  'customerDashboard.onsite.empty':
    'None of your trucks are on site right now.',
  'customerDashboard.onsite.processing': 'Loading/unloading · {count} min',
  'customerDashboard.onsite.assigned':
    'At dock, waiting to start · {count} min',
  'customerDashboard.onsite.waiting': 'Waiting at the gate · {count} min',
  'customerDashboard.onsite.justNow': 'Just updated',

  'customerDashboard.kpi.title': 'Last 30 days',
  'customerDashboard.kpi.window': '{from} – {to}',
  'customerDashboard.kpi.trips': 'Total trips',
  'customerDashboard.kpi.tripsHint':
    '{completed} completed · {cancelled} cancelled · {noShow} no-show',
  'customerDashboard.kpi.onTime': 'On time',
  'customerDashboard.kpi.onTimeHint':
    'Trucks arriving on their scheduled slot.',
  'customerDashboard.kpi.wait': 'Average wait',
  'customerDashboard.kpi.waitHint': 'From gate-in until service starts.',
  'customerDashboard.kpi.turnaround': 'Average turnaround',
  'customerDashboard.kpi.turnaroundHint':
    'From gate-in until leaving the warehouse.',

  'customerDashboard.trend.title': 'Trips in the last 14 days',
  'customerDashboard.trend.desc': '{count} trips in two weeks.',
  'customerDashboard.trend.empty':
    'No trips in the last two weeks. The chart appears once your first booking runs.',
  'customerDashboard.trend.aria':
    'Bar chart of trips per day: {total} trips, busiest {peak} trips on {date}.',
  'customerDashboard.trend.tooltip': 'trips',

  'customerDashboard.next.title': 'Next booking',
  'customerDashboard.next.empty':
    'No upcoming booking. Create one so your truck gets a slot.',
  'customerDashboard.next.waiting':
    'Every upcoming booking is still waiting on you.',
  'customerDashboard.next.create': 'Create booking',

  'customerDashboard.info.title': 'Information board',
  'customerDashboard.info.hours': 'Operating hours {open}–{close}',
  'customerDashboard.info.empty': 'No other information yet.',
  'customerDashboard.info.error': 'Could not load information from the warehouse.',
  'customerDashboard.info.viewAll': 'View all',
  'customerDashboard.info.new': 'New',
  'customerDashboard.info.open': 'Read',
  'customerDashboard.info.validUntil': 'Valid until {date}',
  'customerDashboard.info.published': 'Published {date}',
  'customerDashboard.info.stepsTitle': 'Steps',
  'customerDashboard.info.watchVideo': 'Watch video',
  'customerDashboard.info.sheetDescription':
    'Announcements, office hours, and guides from the warehouse.',
  'customerDashboard.info.stepNumber': 'Step {number}',

  'customerDashboard.loading': 'Loading summary…',
  'customerDashboard.error': 'Could not load the summary.',
}
