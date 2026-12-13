import { NextResponse } from 'next/server'
import { STAFF_COOKIE } from '@/lib/staff-auth'
import { ADMIN_COOKIE } from '@/lib/admin-auth'
import { authCookieOptions } from '@/lib/session-cookie'
import { postShiftReport } from '@/lib/staff-ai-workflow'
export async function POST() {
  // Post the shift report while the session is still valid. A failure never blocks sign-out.
  try { await postShiftReport() } catch {}
  const response = NextResponse.json({ success: true })
  response.cookies.set(STAFF_COOKIE, '', authCookieOptions(0))
  response.cookies.set(ADMIN_COOKIE, '', authCookieOptions(0))
  return response
}
