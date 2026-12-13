import "server-only"
import { pool } from "@/lib/db"
import { readTeamStats } from "@/lib/team-dashboards"
import type { WorkFacts } from "@/lib/next-work-policy"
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

const TEAM_FOR_ROLE = { finance_team: "billing", buying_team: "buying", support_team: "support" } as const

/** Counts for one person's queue (read only). Any table that is missing reads as zero. */
export async function readWorkFacts(staffId: string, role: StaffDepartmentRole): Promise<WorkFacts> {
  const facts: WorkFacts = { role, assignedOrders: 0, assignedQuotes: 0, newLeads: 0, contactedLeads: 0, quotedLeads: 0, staleQuoted: 0, oldestNewHours: null, queue: [] }
  const assigned = await readAssignedCounts(staffId).catch(() => null)
  if (assigned) { facts.assignedOrders = assigned.orders; facts.assignedQuotes = assigned.quotes }
  if (role === "sales_agent") {
    try {
      const rows = (await pool.query(
        `SELECT l.status, count(*)::int AS n, count(*) FILTER (WHERE l.updated_at < now() - interval '3 days')::int AS stale,
                EXTRACT(EPOCH FROM (now() - min(l.created_at))) / 3600 AS oldest_hours
           FROM public.leads l
           JOIN public.followup_assignments a ON a.record_type = 'quote' AND a.record_id = l.id::text
           JOIN public.staff_members s ON s.id = a.staff_id
          WHERE a.staff_id = $1 AND s.status = 'active' GROUP BY l.status`, [staffId])).rows as { status: string; n: number; stale: number; oldest_hours: number | null }[]
      for (const r of rows) {
        if (r.status === "new") { facts.newLeads = r.n; facts.oldestNewHours = r.oldest_hours == null ? null : Number(r.oldest_hours) }
        if (r.status === "contacted") facts.contactedLeads = r.n
        if (r.status === "quoted") { facts.quotedLeads = r.n; facts.staleQuoted = r.stale }
      }
    } catch { /* leads or assignments not set up yet: counts stay zero */ }
  } else if (role in TEAM_FOR_ROLE) {
    facts.queue = (await readTeamStats(TEAM_FOR_ROLE[role as keyof typeof TEAM_FOR_ROLE]).catch(() => [])).map(({ label, value }) => ({ label, value }))
  }
  return facts
}
