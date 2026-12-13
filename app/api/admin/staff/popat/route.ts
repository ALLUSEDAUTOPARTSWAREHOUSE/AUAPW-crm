import { z } from 'zod'
import { staffIdSchema } from '@/lib/staff-access'
import { requireStaffAdministrator } from '@/lib/staff-management'
import { readStaffManagementJson, staffErrorResponse, staffResponseHeaders } from '@/lib/staff-management-http'
import { readPopatChoices, savePopatChoice } from '@/lib/popat'

export const runtime = 'nodejs'
const choiceSchema = z.object({ staffId: staffIdSchema, enabled: z.boolean() }).strict()

/** Who has Popat: { choices: { [staffId]: boolean } }. A person with no entry has it. */
export async function GET() {
  try {
    await requireStaffAdministrator()
    return Response.json({ success: true, choices: await readPopatChoices() }, { headers: staffResponseHeaders })
  } catch (error) { return staffErrorResponse(error) }
}

/** Gives Popat to one staff member or takes it away. Repeating the same call is safe. */
export async function PUT(request: Request) {
  try {
    const actor = await requireStaffAdministrator()
    const input = await readStaffManagementJson(request, choiceSchema, { maxBytes: 1024 })
    const saved = await savePopatChoice(input.staffId, input.enabled, actor.email)
    if (!saved) return Response.json({ error: 'That staff member was not found.' }, { status: 404, headers: staffResponseHeaders })
    return Response.json({ success: true, staffId: input.staffId, enabled: input.enabled }, { headers: staffResponseHeaders })
  } catch (error) { return staffErrorResponse(error) }
}
