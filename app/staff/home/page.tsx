import Link from "next/link"
import { redirect } from "next/navigation"
import { getStaffSession, staffHome } from "@/lib/staff-auth"
import { describeStaffAccess, hasAssignmentCounts, readAssignedCounts, staffLinks } from "@/lib/staff-overview"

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
      <nav aria-label="Your tools" className="grid gap-3 sm:grid-cols-2">
        {staffLinks(staff.role, home).map(link => (
          <Link key={link.href} href={link.href} className="rounded-lg border border-border p-4 hover:bg-muted"><span className="block font-semibold text-primary">{link.label}</span><span className="text-sm text-muted-foreground">{link.note}</span></Link>
        ))}
      </nav>
    </main>
  )
}
