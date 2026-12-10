import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { getSql } from '@/lib/db'
import { stripe } from '@/lib/stripe'

export async function POST(request: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Masuk ke akun terlebih dahulu.' }, { status: 401 })

  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    return NextResponse.json({ error: 'Portal billing Stripe belum dikonfigurasi. Mode demo aktif.' }, { status: 400 })
  }

  const sql = getSql()
  const rows = await sql`
    select provider_customer_id from subscriptions where user_id = ${user.id} limit 1
  `
  const customerId = (rows[0] as { provider_customer_id?: string | null } | undefined)?.provider_customer_id
  if (!customerId) {
    return NextResponse.json({ error: 'Langganan Stripe tidak ditemukan untuk akun ini.' }, { status: 404 })
  }

  const origin = new URL(request.url).origin
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: `${origin}/`,
  })

  return NextResponse.json({ url: session.url })
}
