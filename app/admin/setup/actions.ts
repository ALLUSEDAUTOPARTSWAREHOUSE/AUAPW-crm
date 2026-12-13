"use server"

import { redirect } from "next/navigation"
import { getAdminSession } from "@/lib/admin-auth"
import { isSetupStep, runSetupStep } from "@/lib/integration-setup"

/** Runs one known setup step from the submitted `formData`; always redirects back to the Setup page with the result. */
export async function runSetup(formData: FormData): Promise<void> {
  if (!(await getAdminSession())) redirect("/admin/login")
  const step = formData.get("step")
  if (!isSetupStep(step)) redirect("/admin/setup?result=invalid")
  let result = "done"
  try { await runSetupStep(step) } catch { result = "failed" }
  redirect(`/admin/setup?result=${result}&step=${step}`)
}
