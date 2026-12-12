import { readTeamChat, StaffWorkflowError } from '@/lib/staff-ai-workflow'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'no-store' }
export async function GET() {
  try { return Response.json(await readTeamChat(), { headers }) }
  catch (error) {
    if (error instanceof StaffWorkflowError) return Response.json({ error: error.message }, { status: error.status, headers })
    return Response.json({ error: 'Team chat is unavailable.' }, { status: 503, headers })
  }
}
