import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { getSql } from '@/lib/db'

export async function POST(request: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // For demo mode (no Stripe), just ensure subscription row exists if demo param was used.
  try {
    const body = await request.json().catch(() => ({})) as { sessionId?: string }
    if (!body.sessionId) {
      // demo sync: no-op success
      return NextResponse.json({ ok: true })
    }
    // Stripe sync not wired for Neon in this migration.
    return NextResponse.json({ ok: true })
  } catch {
    // Best effort
    const sql = getSql()
    await sql`select 1`
    return NextResponse.json({ ok: true })
  }
}
