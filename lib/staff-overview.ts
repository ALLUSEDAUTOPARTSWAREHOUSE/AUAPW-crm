import "server-only"
import { pool } from "@/lib/db"
import { STAFF_ACCESS_LABELS, STAFF_ROLE_LABELS, type StaffAccessLevel, type StaffDepartmentRole } from "@/lib/staff-access"

export type StaffLink = { href: string; label: string; note: string }

/** Returns the tools a limited user with `role` may open, starting with `home`. Pure so the page and its test agree: no database, no session. */
export function staffLinks(role: StaffDepartmentRole, home: string): StaffLink[] {
  const links: StaffLink[] = [{ href: home, label: "My workspace", note: "Everything assigned to you" }]
  if (role === "sales_agent") links.push({ href: "/staff/leads", label: "My leads", note: "Board of your leads: stages, tags and follow-ups" })
  if (role === "sales_agent") links.push({ href: "/staff/dialer", label: "Sales Dialer", note: "Call and text your assigned customers" })
  if (role !== "developer_team") links.push({ href: "/staff/operations", label: "My orders, buying & cases", note: "Orders and cases assigned to you" })
  links.push({ href: "/staff/catalog", label: "Brand catalog", note: "Look up parts by brand" })
  links.push({ href: "/staff/knowledge", label: "Parts knowledge & assistance", note: "Ask the AI assistant" })
  return links
}

/** Returns a one-line "Department · Access level" label for `role` and `accessLevel`. */
export const describeStaffAccess = (role: StaffDepartmentRole, accessLevel: StaffAccessLevel) => `${STAFF_ROLE_LABELS[role]} · ${STAFF_ACCESS_LABELS[accessLevel]}`

/** Only sales and support work is assigned through followup_assignments. Buying and finance work is scoped elsewhere, so a count here would read zero for them. */
export const hasAssignmentCounts = (role: StaffDepartmentRole) => role === "sales_agent" || role === "support_team"

/** Returns how many orders and quote requests are assigned to the staff member `staffId`. */
export async function readAssignedCounts(staffId: string): Promise<{ orders: number; quotes: number }> {
  const rows = (await pool.query("SELECT record_type, count(*)::int AS n FROM public.followup_assignments WHERE staff_id=$1 GROUP BY record_type", [staffId])).rows as { record_type: string; n: number }[]
  return { orders: rows.find(row => row.record_type === "order")?.n ?? 0, quotes: rows.find(row => row.record_type === "quote")?.n ?? 0 }
}
