import Link from "next/link"
import { redirect } from "next/navigation"
import { getAdminSession } from "@/lib/admin-auth"
import { readSetupStatus } from "@/lib/integration-setup"
import { readLeadApprovals } from "@/lib/lead-approval"
import { getRoutingOverview } from "@/lib/work-routing"
import { saveApprovalGate, saveAutoAssignment } from "@/app/admin/connections/actions"

export const dynamic = "force-dynamic"
export const metadata = { title: "Connections & controls | AUAPW Admin", robots: { index: false } }

const MESSAGES: Record<string, string> = { assignment: "Automatic assignment", approval: "The approval step" }

/** Admin-only. `searchParams` carries the last save result. Shows connected services and the switches for automatic work. */
export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<{ result?: string | string[]; what?: string | string[] }> }) {
  if (!(await getAdminSession())) redirect("/admin/login")
  const { result, what } = await searchParams
  const [status, routing, approval] = await Promise.all([
    readSetupStatus().catch(() => null),
    getRoutingOverview().catch(() => null),
    readLeadApprovals([]).catch(() => null),
  ])
  const name = typeof what === "string" ? MESSAGES[what] : undefined
  const banner = name && result === "saved" ? { ok: true, text: `${name} saved.` } : name && result === "failed" ? { ok: false, text: `${name} could not be saved. Nothing was changed. Run the matching step on the Setup page first.` } : null
  const missing = status ? status.envs.filter(item => !item.set).length : 0

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-5 py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Workspace configuration</p>
        <h1 className="text-2xl font-semibold">Connections &amp; controls</h1>
        <p className="mt-1 text-sm text-muted-foreground">Check connected services and control the automatic processing of your team&apos;s work. Only admins can change these.</p>
      </header>
      {banner ? <p role="status" className={`rounded-lg border px-4 py-3 text-sm ${banner.ok ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-red-300 bg-red-50 text-red-900"}`}>{banner.text}</p> : null}

      <section aria-label="Automatic work" className="space-y-3">
        <h2 className="text-lg font-semibold">Automatic work</h2>
        <form action={saveAutoAssignment} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border p-4">
          <div><p className="font-medium">Automatic assignment</p><p className="text-sm text-muted-foreground">New quotes, orders and chats go to the available person with the least work. {routing ? `Currently ${routing.settings.enabled ? "on" : "off"}.` : "Status unavailable until work routing is set up."}</p></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={routing?.settings.enabled ?? false} disabled={!routing} /> On</label>
          <button type="submit" disabled={!routing} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">Save</button>
        </form>
        <form action={saveApprovalGate} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border p-4">
          <div><p className="font-medium">Manager approval for new leads</p><p className="text-sm text-muted-foreground">When on, a new lead waits for approval before it is followed up. {approval?.available ? `Currently ${approval.required ? "on" : "off"}.` : "Run the lead approval step on the Setup page first."}</p></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="required" defaultChecked={approval?.required ?? false} disabled={!approval?.available} /> On</label>
          <button type="submit" disabled={!approval?.available} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">Save</button>
        </form>
        <p className="text-sm text-muted-foreground">More: <Link href="/admin/work-routing" className="font-semibold text-primary hover:underline">availability and assignments</Link> · <Link href="/admin/team" className="font-semibold text-primary hover:underline">who has limited or full access</Link> · <Link href="/admin/teams" className="font-semibold text-primary hover:underline">team dashboards</Link></p>
      </section>

      <section aria-label="Connected services" className="space-y-3">
        <div className="flex items-baseline justify-between gap-4"><h2 className="text-lg font-semibold">Connected services</h2><Link href="/admin/setup" className="text-sm font-semibold text-primary hover:underline">Open Setup to fix or change</Link></div>
        {!status ? <p className="rounded-lg border border-border px-4 py-3 text-sm">The database could not be reached, so service status is unavailable.</p> : <>
          <p className="text-sm text-muted-foreground">{missing === 0 ? "Every service setting is in place." : `${missing} service setting${missing === 1 ? " is" : "s are"} missing.`} Only whether a setting exists is shown, never its value.</p>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {status.steps.map(item => <li key={item.id} className="flex items-start justify-between gap-4 p-3 text-sm"><div><p className="font-medium">{item.label}</p>{item.ready ? null : <p className="text-muted-foreground">Missing: {item.missing.join(", ")}</p>}</div><span className={item.ready ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>{item.ready ? "Ready" : "Not set up"}</span></li>)}
            {status.envs.map(item => <li key={item.name} className="flex items-start justify-between gap-4 p-3 text-sm"><div><code className="font-mono text-xs">{item.name}</code><p className="text-muted-foreground">{item.purpose}</p></div><span className={item.set ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>{item.set ? "Connected" : "Missing"}</span></li>)}
          </ul>
        </>}
      </section>
    </main>
  )
}
