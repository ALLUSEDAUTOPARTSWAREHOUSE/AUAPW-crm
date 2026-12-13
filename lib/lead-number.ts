import "server-only"
import { randomUUID } from "node:crypto"
import { pool } from "@/lib/db"
import { formatLeadNumber } from "@/lib/lead-number-policy"

/** True once scripts/lead-numbers.sql has been applied. */
export async function leadNumbersAvailable(): Promise<boolean> {
  return Boolean((await pool.query("SELECT to_regclass('public.lead_numbers') IS NOT NULL AS ok")).rows[0]?.ok)
}

/** Gives the lead its number (keeps the existing one if it already has it) and returns it. Returns null before Setup has run. */
export async function assignLeadNumber(leadId: number): Promise<string | null> {
  if (!(await leadNumbersAvailable())) return null
  const candidate = formatLeadNumber(new Date(), randomUUID().replace(/-/g, ""))
  await pool.query("INSERT INTO public.lead_numbers (lead_id, number) VALUES ($1, $2) ON CONFLICT (lead_id) DO NOTHING", [String(leadId), candidate])
  return String((await pool.query("SELECT number FROM public.lead_numbers WHERE lead_id = $1", [String(leadId)])).rows[0]?.number ?? "") || null
}

/** Numbers for many leads at once, as { leadId: number }. Missing leads and a missing table give an empty map. */
export async function leadNumbersFor(leadIds: number[]): Promise<Record<number, string>> {
  if (!leadIds.length || !(await leadNumbersAvailable())) return {}
  const rows = (await pool.query("SELECT lead_id, number FROM public.lead_numbers WHERE lead_id = ANY($1::text[])", [leadIds.map(String)])).rows as { lead_id: string; number: string }[]
  return Object.fromEntries(rows.map(row => [Number(row.lead_id), row.number]))
}
