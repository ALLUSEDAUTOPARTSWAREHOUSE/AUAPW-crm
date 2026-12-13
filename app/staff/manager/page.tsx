import Link from "next/link"
import { redirect } from "next/navigation"
import { getAdminSession } from "@/lib/admin-auth"
import { getStaffSession, staffHome } from "@/lib/staff-auth"
import { readTeamPerformance } from "@/lib/agent-performance"
import { ROLE_COPY, formatCents, monthWindow } from "@/lib/agent-performance-policy"
import { TEAM_IDS, TEAMS, resolveTeam } from "@/lib/team-dashboards-policy"
import { PerformanceCards } from "@/components/staff/performance-cards"
import { MANAGER_LINKS } from "@/lib/manager-policy"

export const dynamic = "force-dynamic"
export const metadata = { title: "Manager workspace | AUAPW", robots: { index: false } }

/** Manager workspace: all four teams and every agent's results, with no inventory. Only all-access staff and the owner may open it. */
export default async function ManagerPage({ searchParams }: { searchParams: Promise<{ team?: string | string[] }> }) {
  const staff = await getStaffSession()
  if (staff && staff.accessLevel !== "all") redirect(staffHome(staff.role, staff.accessLevel))
  if (!staff && !(await getAdminSession())) redirect("/staff/login")
  const teamId = resolveTeam((await searchParams).team)
  const team = TEAMS[teamId], role = team.role
  const data = await readTeamPerformance(role as "sales_agent" | "finance_team" | "buying_team" | "support_team").catch(() => null)
  const win = monthWindow(new Date())
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-5 py-8">
      <header>
        <h1 className="text-2xl font-semibold">Manager workspace</h1>
        <p className="mt-1 text-sm text-muted-foreground">All four teams and every agent. You can see results and orders here but not inventory.</p>
      </header>
      <nav aria-label="Teams" className="flex flex-wrap gap-2">
        {TEAM_IDS.map(id => <Link key={id} href={`/staff/manager?team=${id}`} aria-current={id === teamId ? "page" : undefined} className={`rounded-lg border px-3 py-2 text-sm ${id === teamId ? "border-primary bg-primary/5 font-semibold" : "border-border hover:bg-muted"}`}>{TEAMS[id].label}</Link>)}
      </nav>
      {data?.ready ? <>
        <PerformanceCards role={role as "sales_agent"} summary={data.total} title={`${team.label} team total`} />
        <section aria-label={`${team.label} agents`} className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/40"><tr><th className="p-3">Agent</th><th className="p-3">{ROLE_COPY[role as "sales_agent"].closed.label}</th><th className="p-3">{ROLE_COPY[role as "sales_agent"].inProgress.label}</th><th className="p-3">{ROLE_COPY[role as "sales_agent"].pending.label}</th><th className="p-3">Profit {win.thisName}</th><th className="p-3">Profit {win.lastName}</th></tr></thead>
            <tbody>{data.agents.length ? data.agents.map(a => <tr key={a.id} className="border-t border-border"><td className="p-3 font-medium">{a.name}<span className="block text-xs font-normal text-muted-foreground">{a.email}</span></td><td className="p-3">{a.summary.closedTotal}</td><td className="p-3">{a.summary.inProgress}</td><td className="p-3">{a.summary.pending}</td><td className="p-3">{formatCents(a.summary.profitThisMonthCents)}</td><td className="p-3">{formatCents(a.summary.profitLastMonthCents)}</td></tr>) : <tr><td className="p-3 text-muted-foreground" colSpan={6}>No active agents on this team yet.</td></tr>}</tbody>
          </table>
        </section>
      </> : <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">Results are not available yet. Order tables may not be set up, or the database could not be reached.</p>}
      <nav aria-label="Manager tools" className="grid gap-3 sm:grid-cols-2">
        {MANAGER_LINKS.map(link => <Link key={link.href} href={link.href} className="rounded-lg border border-border p-4 hover:bg-muted"><span className="block font-semibold text-primary">{link.label}</span><span className="text-sm text-muted-foreground">{link.note}</span></Link>)}
      </nav>
    </main>
  )
}
