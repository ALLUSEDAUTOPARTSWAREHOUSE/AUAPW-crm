import { redirect } from 'next/navigation'
import { getStaffSession } from '@/lib/staff-auth'
import { SuggestionsWorkspace } from '@/components/staff/suggestions-workspace'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'AI suggestions and team chat | AUAPW', robots: { index: false } }

export default async function StaffAssistantPage() {
  const staff = await getStaffSession()
  if (!staff) redirect('/staff/login')
  return <SuggestionsWorkspace staffName={staff.name} accessLevel={staff.accessLevel} />
}
