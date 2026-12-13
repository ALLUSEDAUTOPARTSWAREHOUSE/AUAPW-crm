import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { getAdminSession } from '@/lib/admin-auth'
import { MANAGER_HOME } from '@/lib/manager-policy'

/** Inventory is for the owner and developers. Managers (all-access staff) are sent to their own workspace. */
export default async function InventoryLayout({ children }: { children: ReactNode }) {
  const session = await getAdminSession()
  if (session?.source === 'staff') redirect(MANAGER_HOME)
  return children
}
