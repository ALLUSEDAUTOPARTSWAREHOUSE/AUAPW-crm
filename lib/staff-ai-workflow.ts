import 'server-only'
import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { z } from 'zod'
import { pool } from '@/lib/db'
import { getStaffSession, type StaffSession } from '@/lib/staff-auth'
import { STAFF_ROLES } from '@/lib/staff-access'

/**
 * AI suggestion workflow and team-chat shift report.
 * Scope always comes from a verified server session, never from browser input.
 * Suggestions only cover records assigned to the signed-in staff member. They are
 * advice: accepting or dismissing one records the decision and changes nothing else.
 */
type Row = Record<string, unknown>
type Dependencies = { database: Pick<Pool, 'query'>; session: () => Promise<StaffSession | null>; now?: () => Date; id?: () => string }
export class StaffWorkflowError extends Error {
  constructor(message: string, readonly status = 400) { super(message); this.name = 'StaffWorkflowError' }
}
// Matches the staff session lifetime in lib/staff-auth.ts (8 hours): one report per sign-in.
const SESSION_SECONDS = 60 * 60 * 8
const MAX_PENDING = 50
export const decisionSchema = z.object({ id: z.string().uuid(), decision: z.enum(['accepted', 'dismissed']) }).strict()

const text = (value: unknown, max = 200) => typeof value === 'string' ? value.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max) : ''
const ownership = `JOIN public.followup_assignments a ON a.record_id = r.id::text
    JOIN public.staff_members s ON s.id = a.staff_id
    WHERE a.staff_id = $1 AND s.role = $2 AND s.email = $3 AND s.status = 'active'`

/** Rule-based advice from recorded status only. No customer contact details are included. */
export function adviseLead(row: Row) {
  const status = text(row.status, 40).toLowerCase()
  const vehicle = [row.year, row.make, row.model].map(value => text(value, 80)).filter(Boolean).join(' ')
  const part = text(row.part_type, 150) || text(row.product_name, 150) || 'a part'
  const summary = `Quote request for ${part}${vehicle ? ` for a ${vehicle}` : ''}. Recorded status: ${status || 'unknown'}.`
  if (status === 'new') return { summary, suggestion: 'Confirm fitment with the VIN, check stock or supplier availability, then send a quote.' }
  if (status === 'quoted') return { summary, suggestion: 'Follow up if the customer has not replied within two business days; the quote expires after 7 days.' }
  return null
}
export function adviseOrder(row: Row) {
  const status = text(row.status, 40).toLowerCase()
  const summary = `Order ${text(row.ordernumber, 120) || 'unknown'}. Recorded status: ${status || 'unknown'}.`
  if (status === 'paid') return { summary, suggestion: 'Verify fitment, confirm the part is in stock or sourced, then arrange dispatch and send tracking.' }
  if (status === 'pending') return { summary, suggestion: 'Payment is not confirmed. Check the payment record before sourcing or shipping.' }
  return null
}

export function createStaffAiWorkflow(deps: Dependencies) {
  const now = deps.now || (() => new Date())
  const newId = deps.id || randomUUID
  async function actor() {
    const current = await deps.session()
    if (!current || !current.id || !Number.isFinite(current.exp) || current.exp <= now().getTime() / 1000) throw new StaffWorkflowError('Staff sign-in is required.', 401)
    if (!STAFF_ROLES.includes(current.role)) throw new StaffWorkflowError('This staff role is not supported.', 403)
    return current
  }
  async function query(sql: string, args: unknown[]) {
    try { return (await deps.database.query(sql, args)).rows as Row[] } catch {
      throw new StaffWorkflowError('Workflow storage is unavailable. Nothing was changed.', 503)
    }
  }
  /** Create suggestions for this person's assigned records that have none yet. */
  async function syncMySuggestions() {
    const staff = await actor()
    if (staff.role !== 'sales_agent' && staff.role !== 'support_team') return { created: 0 }
    const args = [staff.id, staff.role, staff.email]
    const leads = await query(`SELECT r.id, r.part_type, r.product_name, r.make, r.model, r.year, r.status
      FROM public.leads r ${ownership} AND a.record_type = 'quote'
      AND NOT EXISTS (SELECT 1 FROM public.staff_ai_suggestions g WHERE g.record_type = 'quote' AND g.record_id = r.id::text AND g.staff_id = $1 AND g.source_status = r.status)
      ORDER BY r.updated_at DESC NULLS LAST LIMIT ${MAX_PENDING}`, args)
    const orders = await query(`SELECT r.id, r.ordernumber, r.status
      FROM public.orders r ${ownership} AND a.record_type = 'order'
      AND NOT EXISTS (SELECT 1 FROM public.staff_ai_suggestions g WHERE g.record_type = 'order' AND g.record_id = r.id::text AND g.staff_id = $1 AND g.source_status = r.status)
      ORDER BY r.updatedat DESC NULLS LAST LIMIT ${MAX_PENDING}`, args)
    const stamp = now().toISOString()
    let created = 0
    for (const [type, rows, advise] of [['quote', leads, adviseLead], ['order', orders, adviseOrder]] as const) {
      for (const row of rows) {
        const advice = advise(row)
        if (!advice) continue
        await query(`INSERT INTO public.staff_ai_suggestions(id, staff_id, record_type, record_id, source_status, summary, suggestion, status, created_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8) ON CONFLICT DO NOTHING`, [newId(), staff.id, type, String(row.id), text(row.status, 40).toLowerCase(), advice.summary, advice.suggestion, stamp])
        created++
      }
    }
    return { created }
  }
  async function listMySuggestions() {
    const staff = await actor()
    const rows = await query(`SELECT id, record_type, record_id, summary, suggestion, created_at FROM public.staff_ai_suggestions
      WHERE staff_id = $1 AND status = 'pending' ORDER BY created_at DESC LIMIT ${MAX_PENDING}`, [staff.id])
    return { checkedAt: now().toISOString(), scope: 'Suggestions for records currently assigned to you', suggestions: rows.map(row => ({ id: String(row.id), recordType: text(row.record_type, 10), recordId: text(row.record_id, 120), summary: text(row.summary, 400), suggestion: text(row.suggestion, 400), createdAt: String(row.created_at) })) }
  }
  /** Accept or dismiss one of your own pending suggestions. Records the decision only. */
  async function decideSuggestion(input: unknown) {
    const staff = await actor()
    const parsed = decisionSchema.safeParse(input)
    if (!parsed.success) throw new StaffWorkflowError('Send a suggestion id and a decision of accepted or dismissed.')
    const rows = await query(`UPDATE public.staff_ai_suggestions SET status = $3, decided_at = $4
      WHERE id = $1 AND staff_id = $2 AND status = 'pending' RETURNING id`, [parsed.data.id, staff.id, parsed.data.decision, now().toISOString()])
    if (!rows[0]) throw new StaffWorkflowError('No pending suggestion of yours matches that id.', 404)
    return { id: parsed.data.id, decision: parsed.data.decision, note: 'Decision recorded. No order, quote or message was changed.' }
  }
  /** Build and post this sign-in's report to the team chat. Safe to repeat: one message per sign-in. */
  async function postShiftReport() {
    const staff = await actor()
    const end = now(), start = new Date((staff.exp - SESSION_SECONDS) * 1000)
    const window = [staff.id, start.toISOString(), end.toISOString()]
    const activity = await query(`SELECT record_type, record_id, action, outcome, note FROM public.record_activity
      WHERE actor_id = $1 AND created_at >= $2 AND created_at <= $3 ORDER BY created_at ASC LIMIT 200`, window)
    const decided = await query(`SELECT status, COUNT(*) AS count FROM public.staff_ai_suggestions
      WHERE staff_id = $1 AND decided_at >= $2 AND decided_at <= $3 GROUP BY status`, window)
    const pending = await query(`SELECT COUNT(*) AS count FROM public.staff_ai_suggestions WHERE staff_id = $1 AND status = 'pending'`, [staff.id])
    const count = (status: string) => Number(decided.find(row => row.status === status)?.count ?? 0)
    const touched = new Set(activity.map(row => `${row.record_type}:${row.record_id}`)).size
    const lines = [`Shift report for ${staff.name} (${staff.role.replace(/_/g, ' ')})`,
      `Records worked: ${touched}. Actions logged: ${activity.length}.`,
      `AI suggestions accepted: ${count('accepted')}, dismissed: ${count('dismissed')}, still pending: ${Number(pending[0]?.count ?? 0)}.`,
      ...activity.slice(-10).map(row => `- ${text(row.record_type, 10)} ${text(row.record_id, 40)}: ${text(row.action, 60)}${row.outcome ? ` (${text(row.outcome, 60)})` : ''}${row.note ? ` - ${text(row.note, 120)}` : ''}`)]
    if (activity.length > 10) lines.splice(3, 0, `Showing the last 10 of ${activity.length} actions.`)
    const stamp = end.toISOString()
    await query(`INSERT INTO public.team_chat_messages(id, staff_id, author_name, kind, body, created_at, updated_at)
      VALUES ($1, $2, $3, 'daily_report', $4, $5, $5)
      ON CONFLICT (id) DO UPDATE SET body = EXCLUDED.body, updated_at = EXCLUDED.updated_at`, [`report:${staff.id}:${staff.exp}`, staff.id, text(staff.name, 200), lines.join('\n'), stamp])
    return { posted: true, actions: activity.length }
  }
  /** All-access staff read every report; limited staff read only their own. Enforced in SQL. */
  async function readTeamChat() {
    const staff = await actor()
    const all = staff.accessLevel === 'all'
    const rows = await query(`SELECT id, staff_id, author_name, kind, body, created_at FROM public.team_chat_messages
      WHERE ($2 = 1 OR staff_id = $1) ORDER BY created_at DESC LIMIT 50`, [staff.id, all ? 1 : 0])
    return { checkedAt: now().toISOString(), scope: all ? 'All shift reports (all-access account)' : 'Your own shift reports (limited account)', messages: rows.map(row => ({ id: String(row.id), author: text(row.author_name, 200), kind: text(row.kind, 20), body: text(row.body, 4000), createdAt: String(row.created_at) })) }
  }
  return { syncMySuggestions, listMySuggestions, decideSuggestion, postShiftReport, readTeamChat }
}

const service = () => createStaffAiWorkflow({ database: pool, session: getStaffSession })
export const syncMySuggestions = () => service().syncMySuggestions()
export const listMySuggestions = () => service().listMySuggestions()
export const decideSuggestion = (input: unknown) => service().decideSuggestion(input)
export const postShiftReport = () => service().postShiftReport()
export const readTeamChat = () => service().readTeamChat()
