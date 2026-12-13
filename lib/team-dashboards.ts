import "server-only"
import { pool } from "@/lib/db"
import type { StaffAccessLevel } from "@/lib/staff-access"
import type { TeamId } from "@/lib/team-dashboards-policy"

export type TeamMember = { id: string; name: string; email: string; role: string; accessLevel: StaffAccessLevel; status: string }
export type TeamStat = { label: string; value: number; note?: string }

/** Active and inactive staff, newest first. Returns [] when the staff table is not there yet. */
export async function listTeamMembers(): Promise<TeamMember[]> {
  try {
    const rows = (await pool.query(`SELECT id, name, email, role, access_level AS "accessLevel", status FROM public.staff_members ORDER BY name LIMIT 500`)).rows
    return rows.map(r => ({ id: String(r.id), name: String(r.name), email: String(r.email), role: String(r.role), accessLevel: r.accessLevel === "all" ? "all" : "limited", status: String(r.status) }))
  } catch { return [] }
}

const count = async (sql: string, args: unknown[] = []) => {
  try { return Number((await pool.query(sql, args)).rows[0]?.n ?? 0) } catch { return 0 }
}

/** Live counts for one team's queue, read only from existing tables. A missing table reads as 0. */
export async function readTeamStats(team: TeamId): Promise<TeamStat[]> {
  if (team === "sales") {
    const [fresh, quoted, won] = await Promise.all([
      count("SELECT count(*)::int AS n FROM public.leads WHERE status='new'"),
      count("SELECT count(*)::int AS n FROM public.leads WHERE status='quoted'"),
      count("SELECT count(*)::int AS n FROM public.leads WHERE status='won'"),
    ])
    return [{ label: "New leads", value: fresh }, { label: "Quoted", value: quoted }, { label: "Won", value: won }]
  }
  if (team === "billing") {
    const [pending, paid] = await Promise.all([
      count("SELECT count(*)::int AS n FROM public.orders WHERE status IN ('pending','confirmed','reserved_pending_fitment')"),
      count("SELECT count(*)::int AS n FROM public.orders WHERE status='paid'"),
    ])
    return [{ label: "Awaiting payment", value: pending }, { label: "Paid", value: paid }]
  }
  if (team === "buying") {
    const [toSource, shipped] = await Promise.all([
      count("SELECT count(*)::int AS n FROM public.orders WHERE status='paid'"),
      count("SELECT count(*)::int AS n FROM public.orders WHERE status='shipped'"),
    ])
    return [{ label: "Paid, to source and ship", value: toSource }, { label: "Shipped", value: shipped }]
  }
  const [delivered, open] = await Promise.all([
    count("SELECT count(*)::int AS n FROM public.orders WHERE status='delivered'"),
    count("SELECT count(*)::int AS n FROM public.orders WHERE status='shipped'"),
  ])
  return [{ label: "Shipped, awaiting follow-up", value: open }, { label: "Delivered", value: delivered }]
}
