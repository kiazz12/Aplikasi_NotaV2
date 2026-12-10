import { NextResponse } from 'next/server'
import { getSql } from '@/lib/db'
import { isValidEmail, normalizeEmail, setSessionCookie, verifyPassword, type SessionUser } from '@/lib/auth'

type UserRow = SessionUser & { password_hash: string }

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as { email?: string; password?: string } | null
    const email = normalizeEmail(String(body?.email ?? ''))
    const password = String(body?.password ?? '')

    if (!isValidEmail(email) || !password) {
      return NextResponse.json({ error: 'Email atau kata sandi tidak sesuai.' }, { status: 401 })
    }

    const sql = getSql()
    const rows = await sql`
      select id, email, display_name, role, password_hash
      from users
      where email = ${email}
      limit 1
    `
    const user = rows[0] as UserRow | undefined
    if (!user) {
      return NextResponse.json({ error: 'Email atau kata sandi tidak sesuai.' }, { status: 401 })
    }

    const ok = await verifyPassword(password, user.password_hash)
    if (!ok) {
      return NextResponse.json({ error: 'Email atau kata sandi tidak sesuai.' }, { status: 401 })
    }

    const sessionUser: SessionUser = {
      id: user.id,
      email: user.email,
      display_name: user.display_name,
      role: user.role,
    }
    await setSessionCookie(sessionUser)
    return NextResponse.json({ user: sessionUser })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message.includes('DATABASE_URL') || message.includes('AUTH_SECRET')) {
      return NextResponse.json({ error: 'Konfigurasi server belum lengkap.' }, { status: 500 })
    }
    return NextResponse.json({ error: 'Gagal masuk. Coba lagi.' }, { status: 500 })
  }
}
