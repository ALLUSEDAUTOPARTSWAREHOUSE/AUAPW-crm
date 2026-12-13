import "server-only"
import { pool } from "@/lib/db"
import { popatAllowed } from "@/lib/popat-policy"

const errorCode = (error: unknown) => (error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "")

/** Creates the small table that records who has Popat. Safe to run again. */
export async function ensurePopatTable() {
  await pool.query(`CREATE TABLE IF NOT EXISTS public.staff_popat (
    staff_id text PRIMARY KEY,
    enabled boolean NOT NULL,
    updated_by text,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`)
}

/** Saved yes/no choices by staff id. People with no row are not listed (they keep Popat). A missing table reads as no choices. */
export async function readPopatChoices(): Promise<Record<string, boolean>> {
  try {
    const rows = (await pool.query("SELECT staff_id, enabled FROM public.staff_popat LIMIT 2000")).rows as { staff_id: string; enabled: boolean }[]
    return Object.fromEntries(rows.map(row => [String(row.staff_id), row.enabled === true]))
  } catch (error) {
    if (errorCode(error) === "42P01") return {}
    throw error
  }
}

/** Whether this person may use Popat. No row or no table means yes. Any other database error means no, so the assistant never opens by accident. */
export async function hasPopat(staffId: string): Promise<boolean> {
  try {
    const row = (await pool.query("SELECT enabled FROM public.staff_popat WHERE staff_id = $1", [staffId])).rows[0] as { enabled: boolean } | undefined
    return popatAllowed(row ? row.enabled === true : null)
  } catch (error) {
    return errorCode(error) === "42P01"
  }
}

/** Saves the yes/no for one existing staff member. Returns false when that staff id does not exist. */
export async function savePopatChoice(staffId: string, enabled: boolean, updatedBy: string): Promise<boolean> {
  await ensurePopatTable()
  const result = await pool.query(
    `INSERT INTO public.staff_popat (staff_id, enabled, updated_by, updated_at)
     SELECT id, $2, $3, now() FROM public.staff_members WHERE id = $1
     ON CONFLICT (staff_id) DO UPDATE SET enabled = EXCLUDED.enabled, updated_by = EXCLUDED.updated_by, updated_at = now()
     RETURNING staff_id`, [staffId, enabled, updatedBy])
  return result.rows.length === 1
}
