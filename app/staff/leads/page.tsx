import Link from "next/link"
import { redirect } from "next/navigation"
import { getStaffSession, staffHome } from "@/lib/staff-auth"
import { listPipelineLeads, pipelineAvailable } from "@/lib/lead-pipeline"
import { leadNumbersFor } from "@/lib/lead-number"
import { nowMs, parsePipelineQuery } from "@/lib/lead-pipeline-query"
import { LeadPipeline } from "@/components/leads/lead-pipeline"

export const dynamic = "force-dynamic"
export const metadata = { title: "My leads | AUAPW", robots: { index: false } }

/** A limited sales agent's own leads. Only leads assigned to this person are ever read. */
export default async function StaffLeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await getStaffSession()
  if (!staff) redirect("/staff/login")
  if (staff.accessLevel === "all" || staff.role !== "sales_agent") redirect(staffHome(staff.role, staff.accessLevel))
  const { view, filters, error, page } = parsePipelineQuery(await searchParams)
  const ready = await pipelineAvailable().catch(() => false)
  if (!ready) return <main className="mx-auto max-w-xl px-5 py-10"><h1 className="text-2xl font-semibold">My leads</h1><p className="mt-3 text-sm">The lead board is not switched on yet. Ask your administrator to open Setup. <Link href="/staff/home" className="font-semibold text-primary underline">Back to My work</Link></p></main>
  const result = await listPipelineLeads({ kind: "staff", staffId: staff.id, email: staff.email, actor: { id: staff.id, name: staff.name, role: staff.role, accessLevel: "limited" } }, { ...filters, owner: undefined }, page).catch(() => null)
  if (!result) return <main className="mx-auto max-w-xl px-5 py-10"><p className="text-sm">Your leads could not be loaded. Try again in a moment.</p></main>
  const numbers = await leadNumbersFor(result.leads.map(lead => lead.id)).catch(() => ({} as Record<number, string>))
  return <LeadPipeline page="/staff/leads" view={view} leads={result.leads} total={result.total} pageNumber={result.page} pageSize={result.pageSize} filters={filters} error={error} numbers={numbers} now={nowMs()} />
}
