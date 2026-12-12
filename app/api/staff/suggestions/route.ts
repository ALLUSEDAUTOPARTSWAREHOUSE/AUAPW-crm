import { decideSuggestion, listMySuggestions, StaffWorkflowError, syncMySuggestions } from '@/lib/staff-ai-workflow'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'no-store' }
function failure(error: unknown) {
  if (error instanceof StaffWorkflowError) return Response.json({ error: error.message }, { status: error.status, headers })
  return Response.json({ error: 'The suggestion service is unavailable. Nothing was changed.' }, { status: 503, headers })
}
export async function GET() {
  try {
    await syncMySuggestions()
    return Response.json(await listMySuggestions(), { headers })
  } catch (error) { return failure(error) }
}
export async function POST(request: Request) {
  try {
    const raw = await request.text()
    if (raw.length > 2048) throw new StaffWorkflowError('Request is too large.', 413)
    let body: unknown
    try { body = JSON.parse(raw) } catch { throw new StaffWorkflowError('Send valid JSON.') }
    return Response.json(await decideSuggestion(body), { headers })
  } catch (error) { return failure(error) }
}
