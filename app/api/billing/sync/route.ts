import { NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createClient } from '@/lib/supabase/server'
import { stripe } from '@/lib/stripe'
import { persistStripeSubscription } from '@/lib/billing/subscription'

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'Permintaan tidak valid.' }, { status: 403 })
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Masuk ke akun terlebih dahulu.' }, { status: 401 })

  let sessionId: unknown
  try {
    sessionId = (await request.json()).sessionId
  } catch {
    return NextResponse.json({ error: 'Sesi pembayaran tidak valid.' }, { status: 400 })
  }

  if (typeof sessionId !== 'string' || !sessionId.startsWith('cs_') || sessionId.length > 255) {
    return NextResponse.json({ error: 'Sesi pembayaran tidak valid.' }, { status: 400 })
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['subscription'] })
    if (session.client_reference_id !== user.id || session.mode !== 'subscription' || session.status !== 'complete') {
      return NextResponse.json({ error: 'Pembayaran belum terverifikasi untuk akun ini.' }, { status: 403 })
    }

    const subscription = session.subscription
    if (!subscription || typeof subscription === 'string') {
      return NextResponse.json({ error: 'Status langganan belum siap disinkronkan.' }, { status: 409 })
    }

    await persistStripeSubscription(subscription as Stripe.Subscription, user.id)
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Status pembayaran belum dapat disinkronkan.' }, { status: 502 })
  }
}
