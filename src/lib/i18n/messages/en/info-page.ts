import type { MessageKey } from '@/lib/i18n/translate'

/** Halaman Papan Informasi customer (`/info` dan `/info/$itemId`). */
export const infoPageEn: Record<Extract<MessageKey, `infoPage.${string}`>, string> = {
  'infoPage.title': 'Information board',
  'infoPage.description':
    'Announcements, office hours, and how-to guides from the warehouse.',
  'infoPage.eyebrow': 'Information board',
  'infoPage.searchLabel': 'Search the information board',
  'infoPage.searchPlaceholder': 'Search titles or text…',
  'infoPage.clearSearch': 'Clear search',
  'infoPage.newBadge': 'New',
  'infoPage.allWarehouses': 'All warehouses',
  'infoPage.publishedOn': 'Published {date}',
  'infoPage.validUntil': 'Valid until {date}',
  'infoPage.video': 'Open video',
  'infoPage.kindFilter': 'Filter by type',
  'infoPage.kindAll': 'All',
  'infoPage.listLabel': 'Information list',
  'infoPage.readerLabel': 'Reading',
  'infoPage.reading': 'Showing {title}',
  'infoPage.selectHint': 'Pick an item in the list to read it here.',
  'infoPage.back': 'Information board',
  'infoPage.next': 'Next',
  'infoPage.pinned': 'Pinned',
  'infoPage.empty': 'There is no information from the warehouse yet.',
  'infoPage.emptyFilter': 'No information matches this filter.',
  'infoPage.resetFilter': 'Clear filter',
  'infoPage.notFound': 'Information not found',
  'infoPage.notFoundHint':
    'This item may have been withdrawn or expired. Pick another item from the list.',
  'infoPage.notFoundAction': 'Back to the list',
  'infoPage.error': 'Information from the warehouse failed to load.',
}
