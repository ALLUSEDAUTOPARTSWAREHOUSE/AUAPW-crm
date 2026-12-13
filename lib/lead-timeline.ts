import "server-only"
import { pool } from "@/lib/db"
import { phoneKey } from "@/lib/justcall-webhook"
import { callLength, mergeTimeline, type TimelineItem } from "@/lib/lead-timeline-policy"

const has = async (table: string) => Boolean((await pool.query("SELECT to_regclass($1) IS NOT NULL AS ok", [`public.${table}`])).rows[0]?.ok)
const iso = (v: unknown) => v instanceof Date ? v.toISOString() : String(v ?? "")

/** Calls, texts and emails with this customer, matched on phone (last 10 digits) and email. A table that is not set up yet adds nothing. */
export async function readLeadTimeline(lead: { phone: string; email: string }): Promise<TimelineItem[]> {
  const key = phoneKey(lead.phone), email = lead.email.trim().toLowerCase()
  const out: TimelineItem[] = []
  if (key && await has("justcall_calls")) {
    for (const r of (await pool.query("SELECT direction, started_at, duration_seconds, disposition, ai_summary, voicemail_transcription, agent_name FROM public.justcall_calls WHERE phone_key = $1 ORDER BY started_at DESC NULLS LAST LIMIT 100", [key])).rows)
      out.push({ kind: "call", at: iso(r.started_at), incoming: String(r.direction ?? "").toLowerCase().startsWith("in"), title: `${String(r.direction ?? "").toLowerCase().startsWith("in") ? "Incoming" : "Outgoing"} call · ${callLength(r.duration_seconds as number)}`, detail: (r.ai_summary || r.voicemail_transcription || r.disposition || null) as string | null, who: (r.agent_name ?? null) as string | null })
  }
  if (key && await has("justcall_messages")) {
    for (const r of (await pool.query("SELECT direction, sent_at, body, agent_name FROM public.justcall_messages WHERE phone_key = $1 ORDER BY sent_at DESC NULLS LAST LIMIT 100", [key])).rows)
      out.push({ kind: "sms", at: iso(r.sent_at), incoming: String(r.direction ?? "").toLowerCase().startsWith("in"), title: "Text message", detail: (r.body ?? null) as string | null, who: (r.agent_name ?? null) as string | null })
  }
  if (email && await has("crm_staff_emails")) {
    for (const r of (await pool.query("SELECT subject, body, sent_by, sent_at FROM public.crm_staff_emails WHERE to_key = $1 ORDER BY sent_at DESC LIMIT 100", [email])).rows)
      out.push({ kind: "email", at: iso(r.sent_at), incoming: false, title: `Email: ${String(r.subject ?? "")}`, detail: String(r.body ?? "").slice(0, 600), who: (r.sent_by ?? null) as string | null })
  }
  return mergeTimeline(out)
}
