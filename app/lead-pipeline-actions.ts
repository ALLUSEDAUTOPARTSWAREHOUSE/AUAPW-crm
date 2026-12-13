"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getAdminSession } from "@/lib/admin-auth"
import { getStaffSession } from "@/lib/staff-auth"
import { activityActorFromAdminSession } from "@/lib/record-activity"
import { PipelineError, setLeadStage, setLeadTag, type PipelineScope } from "@/lib/lead-pipeline"

const PAGES = ["/admin/leads", "/staff/leads"] as const

/** Admins act on every lead. A limited sales agent acts only on leads assigned to them (checked again in SQL). */
async function scopeFor(page: string): Promise<PipelineScope | null> {
  if (page === "/admin/leads") {
    const admin = await getAdminSession()
    const actor = admin ? activityActorFromAdminSession(admin) : null
    return admin && actor ? { kind: "admin", email: admin.email, actor } : null
  }
  const staff = await getStaffSession()
  return staff && staff.accessLevel !== "all" && staff.role === "sales_agent" ? { kind: "staff", staffId: staff.id, email: staff.email, actor: { id: staff.id, name: staff.name, role: staff.role, accessLevel: "limited" } } : null
}

const pageOf = (formData: FormData) => (PAGES as readonly string[]).find(page => page === formData.get("page")) ?? null
const back = (page: string, view: string, error?: string): never => redirect(`${page}?view=${view === "table" ? "table" : "board"}${error ? `&error=${encodeURIComponent(error)}` : ""}`)

async function run(formData: FormData, change: (scope: PipelineScope, id: number) => Promise<void>): Promise<void> {
  const page = pageOf(formData)
  if (!page) return
  const view = String(formData.get("view") ?? "board")
  const scope = await scopeFor(page)
  if (!scope) return back(page, view, "Please sign in again.")
  let error: string | undefined
  try {
    await change(scope, Number(formData.get("id")))
  } catch (caught) {
    error = caught instanceof PipelineError ? caught.message : "The change could not be saved. Run Setup and try again."
  }
  revalidatePath(page)
  back(page, view, error)
}

/** Moves one lead to another stage. Marking a lead lost needs a reason. */
export async function changeLeadStage(formData: FormData): Promise<void> {
  await run(formData, (scope, id) => setLeadStage(id, formData.get("stage"), formData.get("reason"), scope))
}

/** Adds or removes one tag. */
export async function changeLeadTag(formData: FormData): Promise<void> {
  await run(formData, (scope, id) => setLeadTag(id, formData.get("tag"), formData.get("on") === "1", scope))
}
