import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { stripe } from '@/lib/stripe'
import { PRO_PLANS } from '@/lib/products'

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'Permintaan tidak valid.' }, { status: 403 })
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Masuk ke akun terlebih dahulu.' }, { status: 401 })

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

  if (user.app_metadata?.role === 'admin') {
    return NextResponse.json({ error: 'Akun admin sudah memiliki akses tanpa batas.' }, { status: 403 })
  }
  if (user.app_metadata?.tier === 'premium') {
    return NextResponse.json({ error: 'Akun ini sudah memiliki akses Pro.' }, { status: 409 })
  }

  const [{ data: activeSubscription, error: activeError }, { data: priorSubscription, error: historyError }] = await Promise.all([
    supabase
      .from('subscriptions')
      .select('id')
      .eq('user_id', user.id)
      .in('status', ['active', 'trialing', 'past_due'])
      .gt('current_period_end', new Date().toISOString())
      .limit(1)
      .maybeSingle(),
    supabase.from('subscriptions').select('id').eq('user_id', user.id).limit(1).maybeSingle(),
  ])

  if (activeError || historyError) {
    return NextResponse.json({ error: 'Status uji coba belum dapat diperiksa. Coba lagi sebentar.' }, { status: 503 })
  }

  if (activeSubscription) {
    return NextResponse.json({ error: 'Paket Pro Anda masih aktif.' }, { status: 409 })
  }

  const trialAvailable = !priorSubscription

  try {
    const origin = new URL(request.url).origin
    const session = await stripe.checkout.sessions.create({
      ui_mode: 'hosted_page',
      mode: 'subscription',
      line_items: [{
        price_data: {
          currency: plan.currency,
          product_data: {
            name: plan.name,
            description: plan.description,
          },
          unit_amount: plan.amount,
          recurring: { interval: plan.interval },
        },
        quantity: 1,
      }],
      client_reference_id: user.id,
      customer_email: user.email ?? undefined,
      metadata: { userId: user.id, planInterval: plan.interval },
      subscription_data: {
        metadata: { userId: user.id, planInterval: plan.interval },
        ...(trialAvailable ? { trial_period_days: 7 } : {}),
      },
      success_url: `${origin}/?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?billing=cancelled`,
    }, { idempotencyKey: `${user.id}:${body.idempotencyKey}` })

    if (!session.url) return NextResponse.json({ error: 'Halaman pembayaran belum tersedia.' }, { status: 502 })
    return NextResponse.json({ url: session.url })
  } catch {
    return NextResponse.json({ error: 'Checkout belum dapat dibuat. Coba lagi sebentar.' }, { status: 502 })
  }
}
