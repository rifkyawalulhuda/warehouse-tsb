import type { MessageKey } from '../id'

export const infoBoard: Record<
  Extract<MessageKey, `infoBoard.${string}`>,
  string
> = {
  'infoBoard.title': 'Information Board',
  'infoBoard.description':
    'Announcements, office hours, and guides shown on the customer dashboard.',
  'infoBoard.create': 'Add information',
  'infoBoard.listTitle': 'Information list',
  'infoBoard.count': '{count} items.',
  'infoBoard.loading': 'Loading information…',
  'infoBoard.empty':
    'No information yet. Add the first announcement for customers.',
  'infoBoard.searchPlaceholder': 'Search title',

  'infoBoard.kind.announcement': 'Announcement',
  'infoBoard.kind.hours': 'Office hours',
  'infoBoard.kind.guide': 'Guide',

  'infoBoard.status.active': 'Active',
  'infoBoard.status.scheduled': 'Scheduled',
  'infoBoard.status.expired': 'Expired',
  'infoBoard.status.inactive': 'Inactive',

  'infoBoard.col.kind': 'Type',
  'infoBoard.col.title': 'Title',
  'infoBoard.col.target': 'Target',
  'infoBoard.col.status': 'Status',
  'infoBoard.col.order': 'Order',
  'infoBoard.col.actions': 'Actions',

  'infoBoard.allWarehouses': 'All warehouses',
  'infoBoard.pinned': 'Pinned',
  'infoBoard.stepCount': '{count} steps',

  'infoBoard.createTitle': 'Add information',
  'infoBoard.createDesc':
    'Information appears on the customer dashboard according to its warehouse target and validity.',
  'infoBoard.editTitle': 'Edit information',
  'infoBoard.editDesc':
    'Update the content, target, and validity of this information.',
  'infoBoard.createAction': 'Add',
  'infoBoard.saveAction': 'Save',
  'infoBoard.saved': 'Information saved',
  'infoBoard.created': 'Information added',
  'infoBoard.edit': 'Edit information',

  'infoBoard.delete': 'Delete',
  'infoBoard.deleteTitle': 'Delete information?',
  'infoBoard.deleteBody':
    '"{title}" will be removed permanently, including its steps and images.',
  'infoBoard.deleted': 'Information deleted',

  'infoBoard.kindChangeTitle': 'Discard guide steps?',
  'infoBoard.kindChangeBody':
    'This item still has {count} steps. Changing the type away from Guide discards all steps when saved.',
  'infoBoard.kindChangeConfirm': 'Change type and discard steps',

  'infoBoard.label.kind': 'Type',
  'infoBoard.label.title': 'Title',
  'infoBoard.label.body': 'Content',
  'infoBoard.label.warehouse': 'Warehouse target',
  'infoBoard.label.publishedAt': 'Publish',
  'infoBoard.label.expiresAt': 'Expires',
  'infoBoard.label.isPinned': 'Pin to top',
  'infoBoard.label.isActive': 'Active',
  'infoBoard.label.order': 'Order',

  'infoBoard.hint.publishedAt': 'Leave blank to publish now.',
  'infoBoard.hint.expiresAt': 'Leave blank if it never expires.',
  'infoBoard.hint.warehouse': 'Blank means all warehouses.',
  'infoBoard.hint.pinned': 'Pinned items appear first.',
  'infoBoard.hint.active':
    'Inactive items do not appear on the customer dashboard.',
  'infoBoard.placeholder.title': 'e.g. Dock 3 maintenance',
  'infoBoard.placeholder.body':
    'Write the information. Line breaks are kept; HTML is not rendered.',

  'infoBoard.steps.title': 'Guide steps',
  'infoBoard.steps.description':
    'Steps appear in the order below. Each step needs at least one of title, content, image, or video.',
  'infoBoard.steps.add': 'Add step',
  'infoBoard.steps.empty': 'No steps yet. A guide may only have content.',
  'infoBoard.steps.remove': 'Remove step',
  'infoBoard.steps.up': 'Move up',
  'infoBoard.steps.down': 'Move down',
  'infoBoard.steps.number': 'Step {number}',
  'infoBoard.steps.labelTitle': 'Step title',
  'infoBoard.steps.labelBody': 'Step content',
  'infoBoard.steps.labelVideo': 'Video link',
  'infoBoard.steps.videoHint':
    'An https:// link (e.g. YouTube). Nothing is uploaded.',
  'infoBoard.steps.upload': 'Upload image',
  'infoBoard.steps.replaceImage': 'Replace image',
  'infoBoard.steps.removeImage': 'Remove image',
  'infoBoard.steps.uploading': 'Uploading…',
  'infoBoard.steps.imageHint': 'PNG or JPG, scaled down before upload.',
  'infoBoard.steps.unreadable': 'The image file could not be read.',

  'infoBoard.validation.titleRequired': 'Title is required.',
  'infoBoard.validation.titleTooLong': 'Title can be at most {max} characters.',
  'infoBoard.validation.bodyRequired': 'Content is required for this type.',
  'infoBoard.validation.bodyTooLong':
    'Content can be at most {max} characters.',
  'infoBoard.validation.guideContent':
    'A guide needs content or at least one step.',
  'infoBoard.validation.expires': 'Expiry must be after the publish time.',
  'infoBoard.validation.video':
    'The video link in step {number} must start with https://.',
  'infoBoard.fixBeforeSave': 'Complete the required fields before saving.',
} as const
