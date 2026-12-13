import Link from "next/link"
import { redirect } from "next/navigation"
import { getAdminSession } from "@/lib/admin-auth"
import { activityActorFromAdminSession } from "@/lib/record-activity"
import { listPipelineLeads, pipelineAvailable } from "@/lib/lead-pipeline"
import { leadNumbersFor } from "@/lib/lead-number"
import { nowMs, parsePipelineQuery } from "@/lib/lead-pipeline-query"
import { getActiveSalesSupportStaff } from "@/lib/followup-assignments"
import { LeadPipeline } from "@/components/leads/lead-pipeline"

export const dynamic = "force-dynamic"
export const metadata = { title: "Leads | AUAPW Admin", robots: { index: false } }

/** Admin Board/Table of every lead with stage, tags, owner and wait warnings. */
export default async function AdminLeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await getAdminSession()
  if (!admin) redirect("/admin/login")
  const actor = activityActorFromAdminSession(admin)
  if (!actor) redirect("/admin/login")
  const { view, filters, error, page } = parsePipelineQuery(await searchParams)
  const ready = await pipelineAvailable().catch(() => false)
  if (!ready) return <main className="mx-auto max-w-xl px-5 py-10"><h1 className="text-2xl font-semibold">Leads</h1><p className="mt-3 text-sm">The lead pipeline tables are not set up yet. Open <Link href="/admin/setup" className="font-semibold text-primary underline">Setup</Link> and press the lead pipeline button. It only adds new tables.</p></main>
  const [result, staff] = await Promise.all([listPipelineLeads({ kind: "admin", email: admin.email, actor }, filters, page).catch(() => null), getActiveSalesSupportStaff().catch(() => [])])
  if (!result) return <main className="mx-auto max-w-xl px-5 py-10"><p className="text-sm">Leads could not be loaded. Try again in a moment.</p></main>
  const numbers = await leadNumbersFor(result.leads.map(lead => lead.id)).catch(() => ({} as Record<number, string>))
  return <LeadPipeline page="/admin/leads" view={view} leads={result.leads} total={result.total} pageNumber={result.page} pageSize={result.pageSize} owners={staff.map(member => ({ id: member.id, name: member.name }))} filters={filters} error={error} numbers={numbers} now={nowMs()} />
}
