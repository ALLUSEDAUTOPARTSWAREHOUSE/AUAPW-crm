"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getAdminSession } from "@/lib/admin-auth"
import { setLeadApprovalRequired } from "@/lib/lead-approval"
import { setRoutingSettings } from "@/lib/work-routing"
import { scheduleWorkRouting } from "@/lib/work-routing-schedule"
import { scheduleOrderOperationsRouting } from "@/lib/order-operations-schedule"

const back = (result: "saved" | "failed", what: string): never => redirect(`/admin/connections?result=${result}&what=${what}`)

/** Admin only. Turns automatic assignment of new quotes, orders and chats on or off (checkbox `enabled`). */
export async function saveAutoAssignment(formData: FormData): Promise<void> {
  if (!(await getAdminSession())) redirect("/admin/login")
  let ok = true
  try {
    const result = await setRoutingSettings({ enabled: formData.get("enabled") === "on" })
    if (result.settings.enabled) { scheduleWorkRouting(); scheduleOrderOperationsRouting() }
  } catch { ok = false }
  revalidatePath("/admin/connections")
  back(ok ? "saved" : "failed", "assignment")
}

/** Admin only. Turns the manager approval step for new leads on or off (checkbox `required`). */
export async function saveApprovalGate(formData: FormData): Promise<void> {
  const session = await getAdminSession()
  if (!session) redirect("/admin/login")
  let ok = true
  try { await setLeadApprovalRequired(formData.get("required") === "on", session.email) } catch { ok = false }
  revalidatePath("/admin/connections")
  back(ok ? "saved" : "failed", "approval")
}

