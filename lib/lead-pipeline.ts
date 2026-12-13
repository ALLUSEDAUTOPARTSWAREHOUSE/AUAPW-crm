import "server-only"
import { pool } from "@/lib/db"
import { writeSavedAction, type ActivityActor } from "@/lib/record-activity"
import { STAGES, cleanLostReason, isStage, isTag, resolveStage, stagePatch, type LeadStage, type LeadTag } from "@/lib/lead-pipeline-policy"

/** Who is asking. Admins see every lead; a limited sales agent sees only leads assigned to them. */
export type PipelineScope = { kind: "admin"; email: string; actor: ActivityActor } | { kind: "staff"; staffId: string; email: string; actor: ActivityActor }

export type PipelineLead = {
  id: number
  name: string
  email: string
  phone: string
  part: string
  vehicle: string
  amount: number | null
  stage: LeadStage
  tags: string[]
  lostReason: string | null
  ownerId: string | null
  ownerName: string | null
  createdAt: string
  updatedAt: string
}
export type PipelineFilters = { stage?: LeadStage; tag?: LeadTag; owner?: string; q?: string; /** Exactly this lead. */ id?: number }
export type PipelinePage = { leads: PipelineLead[]; total: number; page: number; pageSize: number }

export const PAGE_SIZE = 100
const iso = (value: unknown) => value instanceof Date ? value.toISOString() : String(value ?? "")

/** True once scripts/lead-pipeline.sql has been applied. Before that the pages ask the admin to run Setup. */
export async function pipelineAvailable(): Promise<boolean> {
  const row = (await pool.query("SELECT to_regclass('public.lead_pipeline') IS NOT NULL AND to_regclass('public.lead_tags') IS NOT NULL AND to_regclass('public.lead_pipeline_events') IS NOT NULL AS ok")).rows[0]
  return Boolean(row?.ok)
}

/** Lists one page (100) of the leads in scope, newest activity first, with stage, tags and owner, plus the total that match. `filters` narrow the list in SQL. */
export async function listPipelineLeads(scope: PipelineScope, filters: PipelineFilters = {}, requestedPage = 1): Promise<PipelinePage> {
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 10000) : 1
  const params: unknown[] = []
  const where: string[] = []
  const add = (value: unknown) => { params.push(value); return `$${params.length}` }
  if (scope.kind === "staff") where.push(`a.staff_id = ${add(scope.staffId)} AND s.status = 'active'`)
  if (filters.stage) {
    const patch = stagePatch(filters.stage)
    where.push(`l.status = ${add(patch.status)}`)
    if (filters.stage === "quote_sent") where.push("(p.substage IS NULL OR p.substage = 'quote_sent')")
    else if (patch.substage) where.push(`p.substage = ${add(patch.substage)}`)
  }
  if (filters.tag) where.push(`EXISTS (SELECT 1 FROM public.lead_tags t WHERE t.lead_id = l.id::text AND t.tag = ${add(filters.tag)})`)
  if (filters.id !== undefined) where.push(`l.id = ${add(filters.id)}`)
  if (filters.owner === "unassigned") where.push("a.staff_id IS NULL")
  else if (filters.owner) where.push(`a.staff_id = ${add(filters.owner)}`)
  if (filters.q) {
    const like = add(`%${filters.q.replace(/[\\%_]/g, "\\$&")}%`)
    where.push(`(l.full_name ILIKE ${like} OR l.email ILIKE ${like} OR l.phone ILIKE ${like} OR l.make ILIKE ${like} OR l.model ILIKE ${like} OR l.part_type ILIKE ${like} OR l.id::text ILIKE ${like})`)
  }
  const join = scope.kind === "staff" ? "JOIN" : "LEFT JOIN"
  const rows = (await pool.query(
    `SELECT l.id, l.full_name, l.email, l.phone, l.part_type, l.make, l.model, l.year, l.status, l.quote_amount, l.created_at, l.updated_at,
            p.substage, p.lost_reason, a.staff_id AS owner_id, s.name AS owner_name, count(*) OVER() AS total,
            COALESCE((SELECT array_agg(t.tag ORDER BY t.tag) FROM public.lead_tags t WHERE t.lead_id = l.id::text), '{}') AS tags
       FROM public.leads l
       LEFT JOIN public.lead_pipeline p ON p.lead_id = l.id::text
       ${join} public.followup_assignments a ON a.record_type = 'quote' AND a.record_id = l.id::text
       ${join} public.staff_members s ON s.id = a.staff_id
      ${where.length ? "WHERE " + where.join(" AND ") : ""}
      ORDER BY l.updated_at DESC NULLS LAST, l.id DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, params)).rows
  const leads = rows.map(r => ({
    id: Number(r.id),
    name: String(r.full_name ?? ""),
    email: String(r.email ?? ""),
    phone: String(r.phone ?? ""),
    part: String(r.part_type ?? ""),
    vehicle: [r.year, r.make, r.model].filter(Boolean).join(" "),
    amount: r.quote_amount == null ? null : Number(r.quote_amount),
    stage: resolveStage(String(r.status), r.substage),
    tags: (r.tags as string[]) ?? [],
    lostReason: r.lost_reason ? String(r.lost_reason) : null,
    ownerId: r.owner_id ? String(r.owner_id) : null,
    ownerName: r.owner_name ? String(r.owner_name) : null,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at ?? r.created_at),
  }))
  // A page past the end has no rows, so its total is unknown here; ask for the count only then.
  const total = rows.length ? Number(rows[0].total) : page > 1 ? (await pool.query(`SELECT count(*)::int AS n FROM public.leads l LEFT JOIN public.lead_pipeline p ON p.lead_id = l.id::text ${scope.kind === "staff" ? "JOIN" : "LEFT JOIN"} public.followup_assignments a ON a.record_type = 'quote' AND a.record_id = l.id::text ${scope.kind === "staff" ? "JOIN" : "LEFT JOIN"} public.staff_members s ON s.id = a.staff_id ${where.length ? "WHERE " + where.join(" AND ") : ""}`, params)).rows[0].n : 0
  return { leads, total, page, pageSize: PAGE_SIZE }
}

/** One lead the caller may see (a limited agent only if it is assigned to them), or null. */
export async function getPipelineLead(scope: PipelineScope, id: number): Promise<PipelineLead | null> {
  if (!Number.isSafeInteger(id) || id < 1) return null
  return (await listPipelineLeads(scope, { id })).leads[0] ?? null
}

export class PipelineError extends Error {}

/** Locks lead `id` inside the open transaction and checks the caller may change it. Throws PipelineError otherwise. */
async function lockLead(client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }, id: number, scope: PipelineScope) {
  if (!Number.isSafeInteger(id) || id < 1) throw new PipelineError("Unknown lead.")
  const row = (await client.query("SELECT status FROM public.leads WHERE id = $1 FOR UPDATE", [id])).rows[0]
  if (!row) throw new PipelineError("That lead no longer exists.")
  if (scope.kind === "staff") {
    const mine = await client.query(
      `SELECT 1 FROM public.followup_assignments a JOIN public.staff_members s ON s.id = a.staff_id
        WHERE a.record_type = 'quote' AND a.record_id = $1 AND a.staff_id = $2 AND s.status = 'active'`, [String(id), scope.staffId])
    if (!mine.rows.length) throw new PipelineError("That lead is not assigned to you.")
  }
  return String(row.status)
}

/** Moves lead `id` to `stage`. A lost lead needs a reason. Saves leads.status plus the extra detail in one transaction. */
export async function setLeadStage(id: number, stage: unknown, lostReason: unknown, scope: PipelineScope): Promise<void> {
  if (!isStage(stage)) throw new PipelineError("Unknown stage.")
  const reason = stage === "lost" ? cleanLostReason(lostReason) : null
  if (stage === "lost" && !reason) throw new PipelineError("Say why the lead was lost (up to 200 characters).")
  const patch = stagePatch(stage)
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const previous = await lockLead(client, id, scope)
    await client.query("UPDATE public.leads SET status = $2, updated_at = now() WHERE id = $1", [id, patch.status])
    await client.query(
      `INSERT INTO public.lead_pipeline (lead_id, substage, lost_reason, updated_by, updated_at) VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (lead_id) DO UPDATE SET substage = EXCLUDED.substage, lost_reason = EXCLUDED.lost_reason, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [String(id), patch.substage, reason, scope.email])
    // Same audit row updateQuoteLead writes, so /admin/activity and agent reports include pipeline moves.
    await writeSavedAction(client, scope.actor, "quote", String(id), patch.status)
    await client.query("INSERT INTO public.lead_pipeline_events (lead_id, actor_email, action, detail) VALUES ($1, $2, 'stage', $3)", [String(id), scope.email, `${previous} -> ${stage}${reason ? `: ${reason}` : ""}`])
    await client.query("COMMIT")
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

/** Adds or removes one tag from lead `id`. Only the fixed tag list is accepted. */
export async function setLeadTag(id: number, tag: unknown, on: boolean, scope: PipelineScope): Promise<void> {
  if (!isTag(tag)) throw new PipelineError("Unknown tag.")
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    await lockLead(client, id, scope)
    if (on) await client.query("INSERT INTO public.lead_tags (lead_id, tag, added_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [String(id), tag, scope.email])
    else await client.query("DELETE FROM public.lead_tags WHERE lead_id = $1 AND tag = $2", [String(id), tag])
    await client.query("INSERT INTO public.lead_pipeline_events (lead_id, actor_email, action, detail) VALUES ($1, $2, $3, $4)", [String(id), scope.email, on ? "tag_added" : "tag_removed", tag])
    await client.query("COMMIT")
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

/** Number of leads per stage in scope, for the board header. */
export function countByStage(leads: PipelineLead[]): Record<LeadStage, number> {
  const counts = Object.fromEntries(STAGES.map(stage => [stage, 0])) as Record<LeadStage, number>
  for (const lead of leads) counts[lead.stage] += 1
  return counts
}
