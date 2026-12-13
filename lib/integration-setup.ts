import "server-only"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { pool } from "@/lib/db"

/** The two one-time table setups the admin can run from the Setup page. Both files only use CREATE TABLE IF NOT EXISTS, so running them twice changes nothing. */
export const SETUP_STEPS = {
  justcall: { label: "JustCall calls, texts and email history", file: "justcall.sql", tables: ["justcall_webhook_events", "justcall_calls", "justcall_messages", "justcall_alerts_sent", "crm_staff_emails"] },
  "lead-pipeline": { label: "Lead stages, tags and lost reasons", file: "lead-pipeline.sql", tables: ["lead_pipeline", "lead_tags", "lead_pipeline_events"] },
  "lead-numbers": { label: "One number for a lead, its quote, order and invoice", file: "lead-numbers.sql", tables: ["lead_numbers"] },
  "lead-approval": { label: "Manager approval before follow-up", file: "lead-approval.sql", tables: ["lead_review_settings", "lead_approvals"] },
} as const
export type SetupStepId = keyof typeof SETUP_STEPS
/** Type guard: true only for a known setup step id in `value`. */
export const isSetupStep = (value: unknown): value is SetupStepId => typeof value === "string" && Object.prototype.hasOwnProperty.call(SETUP_STEPS, value)

/** Names only. A value is never read out of the environment into a page. */
export const ENV_CHECKLIST = [
  { name: "JUSTCALL_API_KEY", purpose: "JustCall API key (enter it yourself in the host settings)" },
  { name: "JUSTCALL_API_SECRET", purpose: "JustCall API secret; also verifies incoming webhooks" },
  { name: "JUSTCALL_WEBHOOK_URL", purpose: "Exact webhook address registered in JustCall: https://www.auapw.com/api/webhooks/justcall" },
  { name: "JUSTCALL_DIALER_LINE", purpose: "JustCall number the Sales Dialer calls from" },
  { name: "JUSTCALL_AI_LINE", purpose: "Number the AI assistant texts you from" },
  { name: "JUSTCALL_ALERT_TO", purpose: "Numbers that receive reports, comma separated" },
  { name: "RESEND_API_KEY", purpose: "Sends staff email" },
  { name: "EMAIL_FROM or RESEND_EMAIL_DOMAIN", anyOf: ["EMAIL_FROM", "RESEND_EMAIL_DOMAIN"], purpose: "Sender address on a domain you have verified in Resend. Without it, mail is sent from Resend's test address and only reaches your own inbox" },
  { name: "CRON_SECRET", purpose: "Protects the scheduled alert job" },
] as const

/** Reads which tables exist and which host settings are set (names only). `env` defaults to the process environment. */
export async function readSetupStatus(env: Record<string, string | undefined> = process.env) {
  const steps = await Promise.all((Object.keys(SETUP_STEPS) as SetupStepId[]).map(async id => {
    const { label, tables } = SETUP_STEPS[id]
    const rows = (await pool.query("SELECT t AS name, to_regclass('public.' || t) IS NOT NULL AS present FROM unnest($1::text[]) AS t", [tables as unknown as string[]])).rows as { name: string; present: boolean }[]
    return { id, label, ready: rows.every(row => row.present), missing: rows.filter(row => !row.present).map(row => row.name) }
  }))
  const envs = ENV_CHECKLIST.map(item => {
    const names: readonly string[] = "anyOf" in item ? item.anyOf : [item.name]
    return { name: item.name, purpose: item.purpose, set: names.some(name => Boolean(env[name]?.trim())) }
  })
  return { steps, envs }
}

/** Runs the additive SQL for step `id` in one transaction; resolves with no value and rolls back on any error. */
export async function runSetupStep(id: SetupStepId): Promise<void> {
  const sql = await readFile(path.join(process.cwd(), "scripts", SETUP_STEPS[id].file), "utf8")
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    await client.query(sql)
    await client.query("COMMIT")
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}
