import Link from "next/link"
import { redirect } from "next/navigation"
import { getAdminSession } from "@/lib/admin-auth"
import { listTeamMembers, readTeamStats } from "@/lib/team-dashboards"
import { TEAM_IDS, TEAMS, accessBadge, groupMembers, resolveTeam } from "@/lib/team-dashboards-policy"

export const dynamic = "force-dynamic"
export const metadata = { title: "Team dashboards | AUAPW Admin", robots: { index: false } }

/** Admin view of each team's dashboard (Sales, Billing, Buying & Shipping, Support) with who has limited or full access. */
export default async function TeamDashboardsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await getAdminSession()
  if (!admin) redirect("/admin/login")
  const id = resolveTeam((await searchParams).team)
  const team = TEAMS[id]
  const [members, stats] = await Promise.all([listTeamMembers(), readTeamStats(id)])
  const { team: staff, managers } = groupMembers(members, id)
  return <main className="mx-auto max-w-5xl space-y-6 px-5 py-8">
    <header>
      <p className="text-sm text-muted-foreground">AUAPW · Team dashboards</p>
      <h1 className="mt-1 text-3xl font-bold">{team.label}</h1>
      <p className="mt-1 text-muted-foreground">{team.blurb}</p>
    </header>
    <nav aria-label="Teams" className="flex flex-wrap gap-2">
      {TEAM_IDS.map(t => <Link key={t} href={`/admin/teams?team=${t}`} aria-current={t === id ? "page" : undefined} className={`rounded-lg border px-4 py-2 text-sm font-semibold ${t === id ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"}`}>{TEAMS[t].label}</Link>)}
    </nav>
    <section aria-label="Queue" className="grid gap-3 sm:grid-cols-3">
      {stats.map(s => <div key={s.label} className="rounded-xl border border-border p-4"><p className="text-sm text-muted-foreground">{s.label}</p><p className="mt-1 text-3xl font-bold">{s.value}</p></div>)}
    </section>
    <section aria-label="Open the work" className="rounded-xl border border-border p-4">
      <h2 className="font-semibold">Open this team's work</h2>
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        {team.adminTools.map(t => <Link key={t.href} href={t.href} className="rounded-lg border border-border px-3 py-2 font-semibold text-primary hover:bg-muted">{t.label}</Link>)}
      </div>
    </section>
    <section aria-label="People" className="rounded-xl border border-border p-4">
      <div className="flex items-center justify-between"><h2 className="font-semibold">{team.label} team</h2><Link href="/admin/team" className="text-sm font-semibold text-primary hover:underline">Change access in Users & access</Link></div>
      <p className="mt-1 text-sm text-muted-foreground">Team members have limited access and only see their own assigned work. A manager with all access sees every team.</p>
      <ul className="mt-3 divide-y divide-border text-sm">
        {staff.length ? staff.map(m => <li key={m.id} className="flex items-center justify-between py-2"><span>{m.name} <span className="text-muted-foreground">{m.email}</span></span><span className="rounded-full border border-border px-2 py-0.5 text-xs">{accessBadge(m.accessLevel)}{m.status === "active" ? "" : " · inactive"}</span></li>) : <li className="py-2 text-muted-foreground">No one on this team yet. Invite someone from Users & access.</li>}
      </ul>
      {managers.length ? <><h3 className="mt-4 text-sm font-semibold">Managers with all access</h3><ul className="mt-1 divide-y divide-border text-sm">{managers.map(m => <li key={m.id} className="flex items-center justify-between py-2"><span>{m.name} <span className="text-muted-foreground">{m.email}</span></span><span className="rounded-full border border-border px-2 py-0.5 text-xs">{accessBadge(m.accessLevel)}</span></li>)}</ul></> : null}
    </section>
  </main>
}
