import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { getSql } from '@/lib/db'
import { stripe } from '@/lib/stripe'
import { PRO_PLANS } from '@/lib/products'

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'Permintaan tidak valid.' }, { status: 403 })
  }

  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Masuk ke akun terlebih dahulu.' }, { status: 401 })
  if (user.role === 'admin') {
    return NextResponse.json({ error: 'Akun admin sudah memiliki akses tanpa batas.' }, { status: 403 })
  }

  let body: { planId?: string; idempotencyKey?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Permintaan paket tidak valid.' }, { status: 400 })
  }

  const plan = Object.values(PRO_PLANS).find((item) => item.id === body.planId)
  if (!plan || !body.idempotencyKey || !/^[\da-f-]{36}$/i.test(body.idempotencyKey)) {
    return NextResponse.json({ error: 'Pilih paket yang tersedia dan coba lagi.' }, { status: 400 })
  }

  const sql = getSql()
  const existing = await sql`
    select plan, status, current_period_end from subscriptions where user_id = ${user.id} limit 1
  `
  const sub = existing[0] as { plan: string; status: string; current_period_end: string | null } | undefined
  const isActive = !!sub && ['active', 'trialing', 'past_due'].includes(sub.status) && (!sub.current_period_end || new Date(sub.current_period_end) > new Date())
  if (isActive && (sub?.plan === 'pro' || sub?.plan === 'premium')) {
    return NextResponse.json({ error: 'Paket Pro Anda masih aktif.' }, { status: 409 })
  }

  // Demo mode (no Stripe key configured): activate locally so subscription feature works.
  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    const periodEnd = new Date(Date.now() + (plan.interval === 'year' ? 365 : 30) * 24 * 60 * 60 * 1000).toISOString()
    await sql`
      insert into subscriptions (user_id, plan, status, provider, current_period_end, updated_at)
      values (${user.id}, 'pro', 'active', 'demo', ${periodEnd}, now())
      on conflict (user_id) do update set
        plan = 'pro',
        status = 'active',
        provider = 'demo',
        current_period_end = excluded.current_period_end,
        updated_at = now()
    `
    const origin = new URL(request.url).origin
    return NextResponse.json({ url: `${origin}/?billing=success&demo=1` })
  }

  try {
    const origin = new URL(request.url).origin
    const session = await stripe.checkout.sessions.create({
      ui_mode: 'hosted_page',
      mode: 'subscription',
      line_items: [{
        price_data: {
          currency: plan.currency,
          product_data: { name: plan.name, description: plan.description },
          unit_amount: plan.amount,
          recurring: { interval: plan.interval },
        },
        quantity: 1,
      }],
      client_reference_id: user.id,
      customer_email: user.email ?? undefined,
      metadata: { userId: user.id, planInterval: plan.interval },
      subscription_data: { metadata: { userId: user.id, planInterval: plan.interval } },
      success_url: `${origin}/?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?billing=cancelled`,
    }, { idempotencyKey: `${user.id}:${body.idempotencyKey}` })

    if (!session.url) return NextResponse.json({ error: 'Halaman pembayaran belum tersedia.' }, { status: 502 })
    return NextResponse.json({ url: session.url })
  } catch {
    return NextResponse.json({ error: 'Checkout belum dapat dibuat. Coba lagi sebentar.' }, { status: 502 })
  }
}
