import { notFound, redirect } from "next/navigation"
import { getStaffSession, staffHome } from "@/lib/staff-auth"
import { getPipelineLead } from "@/lib/lead-pipeline"
import { leadNumbersFor } from "@/lib/lead-number"
import { readLeadTimeline } from "@/lib/lead-timeline"
import { LeadPage } from "@/components/leads/lead-page"

export const dynamic = "force-dynamic"
export const metadata = { title: "Lead | AUAPW", robots: { index: false } }

/** A limited sales agent's page for one lead assigned to them. Anyone else's lead is "not found". */
export default async function StaffLeadPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaffSession()
  if (!staff) redirect("/staff/login")
  if (staff.accessLevel === "all" || staff.role !== "sales_agent") redirect(staffHome(staff.role, staff.accessLevel))
  const id = Number((await params).id)
  const lead = await getPipelineLead({ kind: "staff", staffId: staff.id, email: staff.email, actor: { id: staff.id, name: staff.name, role: staff.role, accessLevel: "limited" } }, id).catch(() => null)
  if (!lead) notFound()
  const [numbers, timeline] = await Promise.all([leadNumbersFor([id]).catch(() => ({} as Record<number, string>)), readLeadTimeline(lead).catch(() => [])])
  return <LeadPage lead={lead} number={numbers[id]} timeline={timeline} back="/staff/leads" />
}
