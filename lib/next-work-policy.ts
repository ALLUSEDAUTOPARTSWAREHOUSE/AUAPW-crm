import type { StaffDepartmentRole } from "@/lib/staff-access"

/** What we know about one person's queue. Counts only; no customer details. */
export type WorkFacts = {
  role: StaffDepartmentRole
  assignedOrders: number
  assignedQuotes: number
  newLeads: number
  contactedLeads: number
  quotedLeads: number
  /** Quoted leads with no update for 3 days or more. */
  staleQuoted: number
  /** Hours since the oldest still-new lead arrived, or null. */
  oldestNewHours: number | null
  /** Team queue lines for non-sales roles, e.g. "Paid, to source and ship". */
  queue: { label: string; value: number }[]
}

export type NextStep = { text: string; href?: string }
export type WorkPlan = { summary: string[]; next: NextStep[] }

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const MAX_NEXT = 3

/** Pure: turns a person's counts into a short summary and up to three suggested next steps, most urgent first. */
export function buildWorkPlan(f: WorkFacts, links: { leads: string; operations: string } = { leads: "/staff/leads", operations: "/staff/operations" }): WorkPlan {
  const summary: string[] = []
  const next: NextStep[] = []
  if (f.role === "sales_agent") {
    summary.push(`${plural(f.newLeads, "new lead")}, ${f.contactedLeads} contacted, ${f.quotedLeads} quoted.`)
    if (f.newLeads > 0) next.push({ text: `Contact your ${plural(f.newLeads, "new lead")} first${f.oldestNewHours != null && f.oldestNewHours >= 1 ? `. The oldest has waited ${Math.floor(f.oldestNewHours)}h` : ""}.`, href: links.leads })
    if (f.staleQuoted > 0) next.push({ text: `Follow up on ${plural(f.staleQuoted, "quote")} with no update for 3 days or more.`, href: links.leads })
    if (f.contactedLeads > 0) next.push({ text: `Send a quote to your ${plural(f.contactedLeads, "contacted lead")} that have none yet.`, href: links.leads })
  } else {
    summary.push(`${plural(f.assignedOrders, "order")} and ${plural(f.assignedQuotes, "quote request")} assigned to you.`)
    for (const q of f.queue) summary.push(`${q.label}: ${q.value}.`)
    for (const q of f.queue) if (q.value > 0) next.push({ text: `Work through "${q.label}" (${q.value}).`, href: links.operations })
    if (f.assignedOrders > 0) next.push({ text: `Check your ${plural(f.assignedOrders, "assigned order")}.`, href: links.operations })
  }
  if (next.length === 0) next.push({ text: "Nothing is waiting on you. Check the brand catalog or ask the assistant to prepare for the next customer." })
  return { summary, next: next.slice(0, MAX_NEXT) }
}
