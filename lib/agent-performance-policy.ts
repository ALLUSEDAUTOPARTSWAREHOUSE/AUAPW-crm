/** Pure rules for each person's results: what counts as closed, in progress or pending for each team, and how numbers are shown. No database or session imports. */
export const PERFORMANCE_ROLES = ["sales_agent", "finance_team", "buying_team", "support_team"] as const
export type PerformanceRole = (typeof PERFORMANCE_ROLES)[number]
export const isPerformanceRole = (value: unknown): value is PerformanceRole => typeof value === "string" && (PERFORMANCE_ROLES as readonly string[]).includes(value)

export type Bucket = "closed" | "inProgress" | "pending"

/** Order statuses that fall in each bucket, per team. Anything else (cancelled, refunded) is not counted. */
export const STATUS_BUCKETS: Record<PerformanceRole, Record<Bucket, readonly string[]>> = {
  sales_agent: { closed: ["paid", "shipped", "delivered"], inProgress: ["confirmed", "reserved_pending_fitment"], pending: ["pending"] },
  finance_team: { closed: ["paid", "shipped", "delivered"], inProgress: ["confirmed"], pending: ["pending", "reserved_pending_fitment"] },
  buying_team: { closed: ["shipped", "delivered"], inProgress: ["paid"], pending: ["pending", "confirmed", "reserved_pending_fitment"] },
  support_team: { closed: ["delivered"], inProgress: ["shipped"], pending: ["pending", "reserved_pending_fitment", "confirmed", "paid"] },
}

/** Plain-words labels shown on each team's cards. */
export const ROLE_COPY: Record<PerformanceRole, Record<Bucket, { label: string; help: string }> & { team: string }> = {
  sales_agent: { team: "Sales", closed: { label: "Orders closed", help: "Paid, shipped or delivered" }, inProgress: { label: "In progress", help: "Confirmed or reserved, waiting on payment" }, pending: { label: "Pending", help: "New orders not confirmed yet" } },
  finance_team: { team: "Billing", closed: { label: "Payments confirmed", help: "Paid, shipped or delivered" }, inProgress: { label: "Invoiced, awaiting payment", help: "Confirmed orders" }, pending: { label: "To invoice", help: "New and reserved orders" } },
  buying_team: { team: "Buying & Shipping", closed: { label: "Parts shipped", help: "Shipped or delivered" }, inProgress: { label: "To source and ship", help: "Paid orders" }, pending: { label: "Waiting for payment", help: "Not paid yet" } },
  support_team: { team: "Support", closed: { label: "Orders closed out", help: "Delivered" }, inProgress: { label: "To follow up", help: "Shipped, not delivered yet" }, pending: { label: "Not shipped yet", help: "Received but still open" } },
}

export type PerformanceSummary = {
  closedTotal: number
  closedThisMonth: number
  closedLastMonth: number
  inProgress: number
  pending: number
  salesThisMonthCents: number
  salesLastMonthCents: number
  profitThisMonthCents: number
  profitLastMonthCents: number
  /** Closed orders in the month that have a recorded purchase cost. Profit counts only these. */
  costedThisMonth: number
  costedLastMonth: number
}

export const emptySummary = (): PerformanceSummary => ({ closedTotal: 0, closedThisMonth: 0, closedLastMonth: 0, inProgress: 0, pending: 0, salesThisMonthCents: 0, salesLastMonthCents: 0, profitThisMonthCents: 0, profitLastMonthCents: 0, costedThisMonth: 0, costedLastMonth: 0 })

const toInt = (value: unknown) => { const n = Number(value ?? 0); return Number.isFinite(n) ? Math.round(n) : 0 }

/** Turns one database row (numbers may arrive as strings) into a summary. */
export function rowToSummary(row: Record<string, unknown> | undefined): PerformanceSummary {
  if (!row) return emptySummary()
  return {
    closedTotal: toInt(row.closed_total), closedThisMonth: toInt(row.closed_this), closedLastMonth: toInt(row.closed_last),
    inProgress: toInt(row.in_progress), pending: toInt(row.pending),
    salesThisMonthCents: toInt(row.sales_this), salesLastMonthCents: toInt(row.sales_last),
    profitThisMonthCents: toInt(row.profit_this), profitLastMonthCents: toInt(row.profit_last),
    costedThisMonth: toInt(row.costed_this), costedLastMonth: toInt(row.costed_last),
  }
}

/** Adds summaries together, for a team total. */
export function addSummaries(items: PerformanceSummary[]): PerformanceSummary {
  return items.reduce((sum, item) => { for (const key of Object.keys(sum) as (keyof PerformanceSummary)[]) sum[key] += item[key]; return sum }, emptySummary())
}

const pad = (n: number) => String(n).padStart(2, "0")
/** "YYYY-MM" for this month and last month (UTC), plus readable names such as "December 2026". */
export function monthWindow(now: Date) {
  const y = now.getUTCFullYear(), m = now.getUTCMonth()
  const last = new Date(Date.UTC(y, m - 1, 1))
  const name = (d: Date) => d.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })
  return {
    thisKey: `${y}-${pad(m + 1)}`, lastKey: `${last.getUTCFullYear()}-${pad(last.getUTCMonth() + 1)}`,
    thisName: name(new Date(Date.UTC(y, m, 1))), lastName: name(last),
  }
}

/** Whole dollars and cents, e.g. 123456 -> "$1,234.56". Negative profit shows as "-$12.00". */
export const formatCents = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100)

/** Share of 0..100, or null when there is nothing to divide. */
export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null)
