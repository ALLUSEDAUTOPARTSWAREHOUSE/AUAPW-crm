/** Pure lead-pipeline rules: no database, no session. The page, actions and tests share them. */

export const STAGES = ["new", "contacted", "quote_sent", "negotiating", "payment_pending", "won", "lost"] as const
export type LeadStage = (typeof STAGES)[number]

export const STAGE_LABELS: Record<LeadStage, string> = {
  new: "New",
  contacted: "Contacted",
  quote_sent: "Quote sent",
  negotiating: "Negotiating",
  payment_pending: "Payment pending",
  won: "Won",
  lost: "Lost",
}

/** The coarse value stored in leads.status. The existing reports only know these five. */
export type CoarseStatus = "new" | "contacted" | "quoted" | "won" | "lost"
export type Substage = "quote_sent" | "negotiating" | "payment_pending"

export const TAGS = [
  "Called customer", "Left voicemail", "No answer", "Callback scheduled", "Hot lead", "Negotiation",
  "Price sensitive", "Has competitor quote", "Waiting on VIN", "Fitment check", "Payment link sent",
  "Repeat customer", "Repair shop / B2B", "Asked about financing", "Do not call",
] as const
export type LeadTag = (typeof TAGS)[number]

export const isStage = (value: unknown): value is LeadStage => typeof value === "string" && (STAGES as readonly string[]).includes(value)
export const isTag = (value: unknown): value is LeadTag => typeof value === "string" && (TAGS as readonly string[]).includes(value)

/** Stage shown for a lead: a quoted lead shows its saved substage, or "Quote sent" when none was saved. */
export function resolveStage(status: string, substage: string | null | undefined): LeadStage {
  if (status === "contacted") return "contacted"
  if (status === "won") return "won"
  if (status === "lost") return "lost"
  if (status === "quoted") return substage === "negotiating" || substage === "payment_pending" ? substage : "quote_sent"
  return "new"
}

/** The leads.status value and substage that save `stage`. */
export function stagePatch(stage: LeadStage): { status: CoarseStatus; substage: Substage | null } {
  if (stage === "quote_sent" || stage === "negotiating" || stage === "payment_pending") return { status: "quoted", substage: stage }
  return { status: stage, substage: null }
}

export const MAX_LOST_REASON = 200

/** Trims a lost reason. Returns null when it is empty or too long. */
export function cleanLostReason(value: unknown): string | null {
  if (typeof value !== "string") return null
  const reason = value.trim().replace(/\s+/g, " ")
  return reason && reason.length <= MAX_LOST_REASON ? reason : null
}

/** A lead is "waiting" when nobody has moved it for `hours`, unless it is already closed. */
export function hoursSince(iso: string | null | undefined, now = Date.now()): number | null {
  if (!iso) return null
  const time = Date.parse(iso)
  return Number.isFinite(time) ? Math.max(0, Math.floor((now - time) / 3_600_000)) : null
}

/** Warning for the Needs-attention list: an untouched new lead after 1h, a quote with no movement after 24h. */
export function waitWarning(stage: LeadStage, updatedAt: string | null, assigned: boolean, now = Date.now()): string | null {
  const hours = hoursSince(updatedAt, now)
  if (stage === "won" || stage === "lost") return null
  if (stage === "new" && !assigned) return "New lead with no owner"
  if (hours === null) return null
  if (stage === "new" && hours >= 1) return `New lead waiting ${hours}h`
  if (stage === "quote_sent" && hours >= 24) return `Quote with no reply ${hours}h`
  if ((stage === "contacted" || stage === "negotiating" || stage === "payment_pending") && hours >= 24) return `No movement for ${hours}h`
  return null
}
