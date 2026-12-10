import { NextResponse } from 'next/server'
import { getSql } from '@/lib/db'
import { hashPassword, isValidEmail, normalizeEmail, setSessionCookie, type SessionUser } from '@/lib/auth'

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as { email?: string; password?: string; displayName?: string } | null
    const email = normalizeEmail(String(body?.email ?? ''))
    const password = String(body?.password ?? '')
    const displayName = String(body?.displayName ?? '').trim().slice(0, 80)

    if (!isValidEmail(email)) {
      return NextResponse.json({ error: 'Format email tidak valid.' }, { status: 400 })
    }
    if (password.length < 6) {
      return NextResponse.json({ error: 'Kata sandi minimal 6 karakter.' }, { status: 400 })
    }

    const sql = getSql()
    const existing = await sql`select id from users where email = ${email} limit 1`
    if (existing.length > 0) {
      return NextResponse.json({ error: 'Email ini sudah terdaftar. Silakan masuk.' }, { status: 409 })
    }

    const passwordHash = await hashPassword(password)
    const name = displayName || email.split('@')[0] || 'Pengguna'
    const rows = await sql`
      insert into users (email, password_hash, display_name)
      values (${email}, ${passwordHash}, ${name})
      returning id, email, display_name, role
    `

    const user = rows[0] as SessionUser | undefined
    if (!user) {
      return NextResponse.json({ error: 'Pendaftaran gagal. Coba lagi.' }, { status: 500 })
    }

    await setSessionCookie(user)
    return NextResponse.json({ user })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message.includes('DATABASE_URL')) {
      return NextResponse.json({ error: 'Konfigurasi database belum lengkap (DATABASE_URL).' }, { status: 500 })
    }
    if (message.includes('AUTH_SECRET')) {
      return NextResponse.json({ error: 'Konfigurasi auth belum lengkap (AUTH_SECRET).' }, { status: 500 })
    }
    return NextResponse.json({ error: 'Pendaftaran gagal. Coba lagi.' }, { status: 500 })
  }
}
