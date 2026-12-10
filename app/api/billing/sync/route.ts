import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { getSql } from '@/lib/db'
import { stripe } from '@/lib/stripe'

function toIso(unixSeconds?: number | null) {
  if (!unixSeconds) return null
  return new Date(unixSeconds * 1000).toISOString()
}

export async function POST(request: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const body = await request.json().catch(() => ({})) as { sessionId?: string }
    const sessionId = body.sessionId

    if (!sessionId) {
      // Demo/local activation already handled by checkout route.
      return NextResponse.json({ ok: true })
    }

    if (!process.env.STRIPE_SECRET_KEY?.trim()) {
      return NextResponse.json({ ok: true })
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['subscription'],
    }) as any

    const ownerId = session.metadata?.userId || session.client_reference_id
    if (!ownerId || ownerId !== user.id) {
      return NextResponse.json({ error: 'Sesi checkout tidak valid.' }, { status: 403 })
    }

    if (session.payment_status !== 'paid' && session.status !== 'complete') {
      return NextResponse.json({ ok: false, pending: true })
    }

    const subObj = typeof session.subscription === 'object' ? session.subscription : null
    const subId = typeof session.subscription === 'string' ? session.subscription : subObj?.id ?? null
    let currentPeriodEnd: string | null = toIso(subObj?.current_period_end ?? null)
    let cancelAtPeriodEnd = Boolean(subObj?.cancel_at_period_end)
    let status = subObj?.status || 'active'

    if (!currentPeriodEnd && subId) {
      const sub = await stripe.subscriptions.retrieve(subId) as any
      currentPeriodEnd = toIso(sub.current_period_end)
      cancelAtPeriodEnd = Boolean(sub.cancel_at_period_end)
      status = sub.status || status
    }

    const sql = getSql()
    await sql`
      insert into subscriptions (
        user_id, plan, status, provider, provider_customer_id, provider_subscription_id, current_period_end, cancel_at_period_end, updated_at
      ) values (
        ${user.id}, 'pro', ${status || 'active'}, 'stripe',
        ${typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null},
        ${subId},
        ${currentPeriodEnd},
        ${cancelAtPeriodEnd},
        now()
      )
      on conflict (user_id) do update set
        plan = 'pro',
        status = excluded.status,
        provider = 'stripe',
        provider_customer_id = coalesce(excluded.provider_customer_id, subscriptions.provider_customer_id),
        provider_subscription_id = coalesce(excluded.provider_subscription_id, subscriptions.provider_subscription_id),
        current_period_end = excluded.current_period_end,
        cancel_at_period_end = excluded.cancel_at_period_end,
        updated_at = now()
    `

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('Billing sync failed:', error)
    return NextResponse.json({ error: 'Sinkronisasi billing gagal.' }, { status: 500 })
  }
}
