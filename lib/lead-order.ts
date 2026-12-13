import "server-only"
import { pool } from "@/lib/db"
import { createOrder, getOrderById, getQuoteLeadById, type CustomerOrder, type QuoteLead } from "@/lib/followup"
import { assignLeadNumber, leadNumbersAvailable } from "@/lib/lead-number"

export class LeadOrderError extends Error {}

const vehicleOf = (lead: QuoteLead) => [lead.year, lead.make, lead.model].filter(Boolean).join(" ")

/** Pure: why this quote can't become an order yet, or null when it can. */
export function leadOrderBlocker(lead: Pick<QuoteLead, "email" | "quoteAmount" | "fullName">): string | null {
  if (!lead.fullName?.trim()) return "The lead has no customer name."
  if (!lead.email?.trim()) return "The lead has no email address, so the invoice cannot be sent."
  if (!(lead.quoteAmount && lead.quoteAmount > 0)) return "Enter the quoted price first."
  return null
}

/** Turns a quoted lead into an order that keeps the lead's own number. Safe to repeat: a second call returns the same order. */
export async function createOrderFromLead(leadId: number): Promise<{ order: CustomerOrder; created: boolean }> {
  if (!Number.isSafeInteger(leadId) || leadId < 1) throw new LeadOrderError("Invalid lead.")
  if (!(await leadNumbersAvailable())) throw new LeadOrderError("Run the lead numbers step in Setup first.")
  const lead = await getQuoteLeadById(leadId)
  if (!lead) throw new LeadOrderError("The lead no longer exists.")
  const blocker = leadOrderBlocker(lead)
  if (blocker) throw new LeadOrderError(blocker)
  const number = await assignLeadNumber(leadId)
  if (!number) throw new LeadOrderError("The lead number could not be created.")
  // Claim the number first so two clicks cannot make two orders.
  const claimed = await pool.query("UPDATE public.lead_numbers SET order_id = 'pending' WHERE lead_id = $1 AND order_id IS NULL RETURNING lead_id", [String(leadId)])
  if (!claimed.rows[0]) {
    const existing = String((await pool.query("SELECT order_id FROM public.lead_numbers WHERE lead_id = $1", [String(leadId)])).rows[0]?.order_id ?? "")
    const order = existing && existing !== "pending" ? await getOrderById(existing) : null
    if (!order) throw new LeadOrderError("An order is already being created for this lead. Try again in a moment.")
    return { order, created: false }
  }
  try {
    const amount = lead.quoteAmount as number
    const part = `${vehicleOf(lead)} ${lead.partType}`.trim()
    const order = await createOrder({
      customerName: lead.fullName, customerEmail: lead.email, customerPhone: lead.phone,
      shippingAddress: [lead.state, lead.zip].filter(Boolean).join(" ") || "To be confirmed",
      customerNotes: lead.notes || undefined,
      items: [{ productId: `lead-${lead.id}`, name: part, make: lead.make ?? "", unitPrice: amount, quantity: 1, lineTotal: amount, url: lead.productUrl ?? "" }],
      subtotal: amount, tax: 0, shippingCost: 0, totalAmount: amount, status: "pending",
      checkoutDetails: { fromLeadId: lead.id }, orderNumber: number, skipItemRows: true,
    })
    await pool.query("UPDATE public.lead_numbers SET order_id = $2 WHERE lead_id = $1", [String(leadId), order.id])
    return { order, created: true }
  } catch (error) {
    await pool.query("UPDATE public.lead_numbers SET order_id = NULL WHERE lead_id = $1 AND order_id = 'pending'", [String(leadId)]).catch(() => undefined)
    throw error
  }
}
