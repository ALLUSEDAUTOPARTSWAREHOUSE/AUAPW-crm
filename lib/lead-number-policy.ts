/** Pure rules for the one number shared by a lead, its quote, its order and its invoice. */
export const LEAD_NUMBER_PATTERN = /^AUA-\d{6}-[A-Z0-9]{6}$/

/** Builds "AUA-YYMMDD-XXXXXX" from a date and a 6-character suffix, the same shape as every order number. */
export function formatLeadNumber(date: Date, suffix: string): string {
  const day = date.toISOString().slice(2, 10).replace(/-/g, "")
  return `AUA-${day}-${suffix.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6).padEnd(6, "0")}`
}

/** True only for a well-formed lead/order number. */
export const isLeadNumber = (value: unknown): value is string => typeof value === "string" && LEAD_NUMBER_PATTERN.test(value)
