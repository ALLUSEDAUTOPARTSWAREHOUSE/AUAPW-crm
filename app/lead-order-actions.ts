"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getAdminSession } from "@/lib/admin-auth"
import { sendCustomerOrderInvoice } from "@/lib/followup-notify"
import { createOrderFromLead, LeadOrderError } from "@/lib/lead-order"
import { SITE_URL } from "@/lib/merchant"

/** Admin only. Creates the order for a quoted lead under the lead's own number and emails the invoice once; pressing it again just reports the existing order. */
export async function makeOrderFromLead(formData: FormData): Promise<void> {
  const admin = await getAdminSession()
  if (!admin) redirect("/admin/login")
  const view = formData.get("view") === "table" ? "table" : "board"
  let message: string
  try {
    const { order, created } = await createOrderFromLead(Number(formData.get("id")))
    if (!created) message = `Order ${order.orderNumber} already exists for this lead.`
    else {
      const sent = await sendCustomerOrderInvoice(order, SITE_URL).catch(() => ({ ok: false as const, error: "the email service did not answer" }))
      message = sent.ok ? `Order ${order.orderNumber} created and the invoice was emailed.` : `Order ${order.orderNumber} created, but the invoice email was not sent: ${sent.error}`
    }
  } catch (caught) {
    message = caught instanceof LeadOrderError ? caught.message : "The order could not be created. Try again."
  }
  revalidatePath("/admin/leads"); revalidatePath("/admin/orders")
  redirect(`/admin/leads?view=${view}&error=${encodeURIComponent(message)}`)
}
