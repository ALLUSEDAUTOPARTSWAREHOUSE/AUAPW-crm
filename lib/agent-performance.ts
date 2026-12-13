import "server-only"
import { pool } from "@/lib/db"
import { STATUS_BUCKETS, addSummaries, emptySummary, monthWindow, rowToSummary, type PerformanceRole, type PerformanceSummary } from "@/lib/agent-performance-policy"

/** Which staff member each order is assigned to, per team. Fixed text only: no user input is ever put into SQL. */
const ASSIGNED: Record<PerformanceRole, string> = {
  sales_agent: `SELECT p.sales_owner_id AS staff_id, p.order_id AS order_id FROM public.order_ops_orders p WHERE p.sales_owner_id IS NOT NULL
    UNION SELECT fa.staff_id, fa.record_id FROM public.followup_assignments fa WHERE fa.record_type = 'order'`,
  support_team: `SELECT p.handler_id, p.order_id FROM public.order_ops_orders p WHERE p.handler_id IS NOT NULL
    UNION SELECT fa.staff_id, fa.record_id FROM public.followup_assignments fa WHERE fa.record_type = 'order'`,
  buying_team: `SELECT p.buyer_id, p.order_id FROM public.order_ops_orders p WHERE p.buyer_id IS NOT NULL
    UNION SELECT po.buyer_id, po.order_id FROM public.order_ops_purchase_orders po WHERE po.buyer_id IS NOT NULL`,
  finance_team: `SELECT p.finance_owner_id, p.order_id FROM public.order_ops_orders p WHERE p.finance_owner_id IS NOT NULL`,
}

/** $1 = one staff id (or null for everyone), $2..$4 = closed / in progress / pending statuses, $5 = this month, $6 = last month. Same profit formula as the order desk: selling price minus buying, shipping and loss entries plus yard refunds. */
const sql = (role: PerformanceRole) => `
WITH assigned AS (${ASSIGNED[role]}),
scoped AS (
  SELECT a.staff_id, o.id AS order_id, o.status,
         to_char(coalesce(p.sale_date, o.createdat::date), 'YYYY-MM') AS month,
         coalesce(p.selling_price_cents, round(o.totalamount::numeric * 100)::bigint) AS selling_cents
    FROM assigned a
    JOIN public.orders o ON o.id::text = a.order_id::text
    LEFT JOIN public.order_ops_orders p ON p.order_id = o.id
   WHERE ($1::text IS NULL OR a.staff_id = $1)
),
money AS (
  SELECT e.order_id,
    coalesce(sum(CASE WHEN e.reverses_id IS NULL THEN 1 ELSE -1 END) FILTER (WHERE e.category = 'cost_price'), 0) AS cost_count,
    coalesce(sum(CASE WHEN e.reverses_id IS NULL THEN e.amount_cents ELSE -e.amount_cents END) FILTER (WHERE e.category IN ('cost_price','own_shipping','additional_shipping')), 0) AS total_buy,
    coalesce(sum(CASE WHEN e.reverses_id IS NULL THEN e.amount_cents ELSE -e.amount_cents END) FILTER (WHERE e.category IN ('customer_refund_dispute','return_shipment','replacement_buy','replacement_shipment')), 0) AS adjustments,
    coalesce(sum(CASE WHEN e.reverses_id IS NULL THEN e.amount_cents ELSE -e.amount_cents END) FILTER (WHERE e.category = 'yard_refund'), 0) AS yard_refund
  FROM public.order_ops_entries e WHERE e.order_id IN (SELECT order_id FROM scoped) GROUP BY e.order_id
),
per_order AS (
  SELECT s.staff_id, s.status, s.month, s.selling_cents,
         coalesce(m.cost_count, 0) > 0 AS has_cost,
         s.selling_cents - coalesce(m.total_buy, 0) - coalesce(m.adjustments, 0) + coalesce(m.yard_refund, 0) AS profit_cents
    FROM scoped s LEFT JOIN money m ON m.order_id = s.order_id
)
SELECT staff_id,
  count(*) FILTER (WHERE status = ANY($2::text[]))::int AS closed_total,
  count(*) FILTER (WHERE status = ANY($2::text[]) AND month = $5)::int AS closed_this,
  count(*) FILTER (WHERE status = ANY($2::text[]) AND month = $6)::int AS closed_last,
  count(*) FILTER (WHERE status = ANY($3::text[]))::int AS in_progress,
  count(*) FILTER (WHERE status = ANY($4::text[]))::int AS pending,
  coalesce(sum(selling_cents) FILTER (WHERE status = ANY($2::text[]) AND month = $5), 0)::text AS sales_this,
  coalesce(sum(selling_cents) FILTER (WHERE status = ANY($2::text[]) AND month = $6), 0)::text AS sales_last,
  coalesce(sum(profit_cents) FILTER (WHERE status = ANY($2::text[]) AND month = $5 AND has_cost), 0)::text AS profit_this,
  coalesce(sum(profit_cents) FILTER (WHERE status = ANY($2::text[]) AND month = $6 AND has_cost), 0)::text AS profit_last,
  count(*) FILTER (WHERE status = ANY($2::text[]) AND month = $5 AND has_cost)::int AS costed_this,
  count(*) FILTER (WHERE status = ANY($2::text[]) AND month = $6 AND has_cost)::int AS costed_last
FROM per_order GROUP BY staff_id`

const errorCode = (error: unknown) => (error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "")

async function run(role: PerformanceRole, staffId: string | null, now: Date) {
  const buckets = STATUS_BUCKETS[role], win = monthWindow(now)
  return (await pool.query(sql(role), [staffId, [...buckets.closed], [...buckets.inProgress], [...buckets.pending], win.thisKey, win.lastKey])).rows as Record<string, unknown>[]
}

/** Results for ONE person. The query is filtered to `staffId` in SQL, so it can only ever return that person's orders. `ready` is false when the order tables are not set up yet. */
export async function readAgentPerformance(staffId: string, role: PerformanceRole, now = new Date()): Promise<{ ready: boolean; summary: PerformanceSummary }> {
  try {
    const rows = await run(role, staffId, now)
    return { ready: true, summary: rowToSummary(rows.find(row => String(row.staff_id) === staffId)) }
  } catch (error) {
    if (["42P01", "42703"].includes(errorCode(error))) return { ready: false, summary: emptySummary() }
    throw error
  }
}

export type TeamAgent = { id: string; name: string; email: string; summary: PerformanceSummary }

/** Manager view: every active limited member of one team with their own results, plus the team total. Callers must already have checked for manager or owner access. */
export async function readTeamPerformance(role: PerformanceRole, now = new Date()): Promise<{ ready: boolean; agents: TeamAgent[]; total: PerformanceSummary }> {
  try {
    const [rows, people] = await Promise.all([
      run(role, null, now),
      pool.query(`SELECT id, name, email FROM public.staff_members WHERE role = $1 AND status = 'active' AND coalesce(to_jsonb(staff_members)->>'access_level', 'limited') <> 'all' ORDER BY name LIMIT 200`, [role]),
    ])
    const byId = new Map(rows.map(row => [String(row.staff_id), row]))
    const agents = (people.rows as { id: string; name: string; email: string }[]).map(person => ({ id: String(person.id), name: String(person.name), email: String(person.email), summary: rowToSummary(byId.get(String(person.id))) }))
    return { ready: true, agents, total: addSummaries(agents.map(agent => agent.summary)) }
  } catch (error) {
    if (["42P01", "42703"].includes(errorCode(error))) return { ready: false, agents: [], total: emptySummary() }
    throw error
  }
}
