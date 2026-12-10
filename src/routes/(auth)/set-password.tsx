import { z } from 'zod'
import { createFileRoute } from '@tanstack/react-router'
import { SetPassword } from '@/features/auth/set-password'

const searchSchema = z.object({
  token: z.string().optional(),
})

export const Route = createFileRoute('/(auth)/set-password')({
  component: function SetPasswordRoute() {
    const { token } = Route.useSearch()
    return <SetPassword token={token} />
  },
  validateSearch: searchSchema,
})
