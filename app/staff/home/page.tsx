import Link from "next/link"
import { redirect } from "next/navigation"
import { getStaffSession, staffHome } from "@/lib/staff-auth"
import { describeStaffAccess, hasAssignmentCounts, readAssignedCounts, readWorkFacts, staffLinks } from "@/lib/staff-overview"
import { buildWorkPlan } from "@/lib/next-work-policy"
import { ReadAloud } from "@/components/staff/read-aloud"
import { readAgentPerformance } from "@/lib/agent-performance"
import { isPerformanceRole } from "@/lib/agent-performance-policy"
import { PerformanceCards } from "@/components/staff/performance-cards"

export const dynamic = "force-dynamic"
export const metadata = { title: "My work | AUAPW", robots: { index: false } }

/** Takes no input. Shows the signed-in limited user their role, assigned-work counts (sales and support) and allowed tools. */
export default async function StaffHomePage() {
  const staff = await getStaffSession()
  if (!staff) redirect("/staff/login")
  // Full-access people use the main admin dashboard instead.
  if (staff.accessLevel === "all") redirect(staffHome(staff.role, staff.accessLevel))
  const showCounts = hasAssignmentCounts(staff.role)
  const counts = showCounts ? await readAssignedCounts(staff.id).catch(() => null) : null
  const home = staffHome(staff.role, staff.accessLevel)
  const facts = await readWorkFacts(staff.id, staff.role).catch(() => null)
  const plan = facts ? buildWorkPlan(facts) : null
  // Results are read for the signed-in person only: the id comes from the session, never from the URL.
  const results = isPerformanceRole(staff.role) ? await readAgentPerformance(staff.id, staff.role).catch(() => null) : null

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-5 py-8">
      <header>
        <h1 className="text-2xl font-semibold">Welcome, {staff.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{describeStaffAccess(staff.role, staff.accessLevel)}. You see only the work assigned to you. Ask the owner if you need more access.</p>
      </header>
      {showCounts ? <section aria-label="Assigned to you" className="grid grid-cols-2 gap-4">
        <div className="rounded-lg border border-border p-4"><p className="text-sm text-muted-foreground">Orders assigned</p><p className="text-3xl font-semibold">{counts ? counts.orders : "–"}</p></div>
        <div className="rounded-lg border border-border p-4"><p className="text-sm text-muted-foreground">Quote requests assigned</p><p className="text-3xl font-semibold">{counts ? counts.quotes : "–"}</p></div>
      </section> : null}
      {showCounts && !counts ? <p className="text-sm text-muted-foreground">Your counts are unavailable right now. Your workspace still works.</p> : null}
      {isPerformanceRole(staff.role) ? (results?.ready ? <PerformanceCards role={staff.role} summary={results.summary} /> : <p className="text-sm text-muted-foreground">Your results are not available yet. Your workspace still works.</p>) : null}
      {plan ? <section aria-label="Summary and next work" className="space-y-4 rounded-lg border border-border p-4">
        <ReadAloud text={[...plan.summary, "Suggested next work.", ...plan.next.map(step => step.text)].join(". ")} />
        <div><h2 className="font-semibold">Your summary</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">{plan.summary.map(line => <li key={line}>{line}</li>)}</ul></div>
        <div><h2 className="font-semibold">Suggested next work</h2><ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{plan.next.map(step => <li key={step.text}>{step.href ? <Link href={step.href} className="text-primary hover:underline">{step.text}</Link> : step.text}</li>)}</ol></div>
      </section> : null}
      <nav aria-label="Your tools" className="grid gap-3 sm:grid-cols-2">
        {staffLinks(staff.role, home).map(link => (
          <Link key={link.href} href={link.href} className="rounded-lg border border-border p-4 hover:bg-muted"><span className="block font-semibold text-primary">{link.label}</span><span className="text-sm text-muted-foreground">{link.note}</span></Link>
        ))}
      </nav>
    </main>
  )
}
