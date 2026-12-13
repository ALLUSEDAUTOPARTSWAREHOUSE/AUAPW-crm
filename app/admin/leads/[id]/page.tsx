import { notFound, redirect } from "next/navigation"
import { getAdminSession } from "@/lib/admin-auth"
import { activityActorFromAdminSession } from "@/lib/record-activity"
import { getPipelineLead } from "@/lib/lead-pipeline"
import { leadNumbersFor } from "@/lib/lead-number"
import { readLeadTimeline } from "@/lib/lead-timeline"
import { LeadPage } from "@/components/leads/lead-page"

export const dynamic = "force-dynamic"
export const metadata = { title: "Lead | AUAPW Admin", robots: { index: false } }

/** Admin page for one lead with its conversation timeline. */
export default async function AdminLeadPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdminSession()
  const actor = admin ? activityActorFromAdminSession(admin) : null
  if (!admin || !actor) redirect("/admin/login")
  const id = Number((await params).id)
  const lead = await getPipelineLead({ kind: "admin", email: admin.email, actor }, id).catch(() => null)
  if (!lead) notFound()
  const [numbers, timeline] = await Promise.all([leadNumbersFor([id]).catch(() => ({} as Record<number, string>)), readLeadTimeline(lead).catch(() => [])])
  return <LeadPage lead={lead} number={numbers[id]} timeline={timeline} back="/admin/leads" />
}
