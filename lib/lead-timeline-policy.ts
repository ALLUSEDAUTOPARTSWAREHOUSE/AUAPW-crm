/** Pure: one customer conversation timeline built from calls, texts and emails. */
export type TimelineKind = "call" | "sms" | "email"
export type TimelineItem = { kind: TimelineKind; at: string; incoming: boolean; title: string; detail: string | null; who: string | null }

const t = (value: string) => { const n = Date.parse(value); return Number.isNaN(n) ? 0 : n }

/** Newest first, capped at `limit`. Items with an unreadable time sink to the end. */
export function mergeTimeline(items: TimelineItem[], limit = 200): TimelineItem[] {
  return [...items].sort((a, b) => t(b.at) - t(a.at)).slice(0, Math.max(0, limit))
}

/** "3 min", "1h 05m" style length for a call. */
export function callLength(seconds: number | null | undefined): string {
  const total = Math.round(Number(seconds))
  if (!Number.isFinite(total) || total <= 0) return "no answer"
  const m = Math.floor(total / 60), s = total % 60
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : m ? `${m} min ${s}s` : `${s}s`
}
