import type { auth as idAuth } from '../id/auth'

export const auth: Record<keyof typeof idAuth, string> = {
  'auth.title': 'Sign in',
  'auth.subtitle': 'Use the email and password given by the warehouse admin.',
  'auth.noAccount': "No account yet? Ask the warehouse admin to register you.",
  'auth.email': 'Email',
  'auth.password': 'Password',
  'auth.emailPlaceholder': 'name@company.com',
  'auth.emailInvalid': 'Enter a valid email address.',
  'auth.passwordRequired': 'Enter your password.',
  'auth.submit': 'Sign in',
  'auth.submitting': 'Checking…',
  'auth.welcome': 'Welcome, {name}',
  'auth.defaultLoginDescription':
    'Manage unloading schedules, dock queues, and driver tickets in one place.',
  'auth.forgotLink': 'Forgot password?',
  'auth.resetSuccess': 'Password created. Sign in with your new password.',
  'auth.forgotTitle': 'Forgot password',
  'auth.forgotSubtitle':
    'Enter your Customer account email. We will send a link to create a new password.',
  'auth.forgotHint':
    'Customer accounts only. Staff who forgot their password should contact an Admin.',
  'auth.forgotSubmit': 'Send link',
  'auth.forgotSent':
    'If that email belongs to a Customer account, the link has been sent. Check your inbox and spam folder.',
  'auth.forgotBack': 'Back to sign in',
  'auth.setTitle': 'Create password',
  'auth.setResetTitle': 'Reset password',
  'auth.setSubtitle': 'Create a new password for {email}.',
  'auth.setInviteSubtitle': 'Create a password for {email}.',
  'auth.setPassword': 'New password',
  'auth.setRepeat': 'Repeat password',
  'auth.setSubmit': 'Save password',
  'auth.setInvalidTitle': 'Link is not valid',
  'auth.setInvalidBody':
    'This link has been used, has expired, or does not belong to an active account.',
  'auth.setRequestNew': 'Request a new link',
  'auth.setMismatch': 'The two passwords do not match.',
}
