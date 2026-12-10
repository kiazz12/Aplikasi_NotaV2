import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'

export async function POST(request: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Masuk ke akun terlebih dahulu.' }, { status: 401 })

  // Demo/local mode: no Stripe billing portal.
  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    return NextResponse.json({ error: 'Portal billing Stripe belum dikonfigurasi. Mode demo aktif.' }, { status: 400 })
  }

  return NextResponse.json({ error: 'Portal billing belum dikonfigurasi di mode ini.' }, { status: 501 })
}
