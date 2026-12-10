import { NextResponse } from 'next/server'
import { stripe } from '@/lib/stripe'
import { getSql } from '@/lib/db'

export const runtime = 'nodejs'

async function upsertSubscription(params: {
  userId: string
  status: string
  plan: string
  providerCustomerId?: string | null
  providerSubscriptionId?: string | null
  currentPeriodEnd?: string | null
  cancelAtPeriodEnd?: boolean
}) {
  const sql = getSql()
  await sql`
    insert into subscriptions (
      user_id, plan, status, provider, provider_customer_id, provider_subscription_id, current_period_end, cancel_at_period_end, updated_at
    ) values (
      ${params.userId}, ${params.plan}, ${params.status}, 'stripe', ${params.providerCustomerId ?? null}, ${params.providerSubscriptionId ?? null},
      ${params.currentPeriodEnd ?? null}, ${params.cancelAtPeriodEnd ?? false}, now()
    )
    on conflict (user_id) do update set
      plan = excluded.plan,
      status = excluded.status,
      provider = 'stripe',
      provider_customer_id = coalesce(excluded.provider_customer_id, subscriptions.provider_customer_id),
      provider_subscription_id = coalesce(excluded.provider_subscription_id, subscriptions.provider_subscription_id),
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      updated_at = now()
  `
}

function toIso(unixSeconds?: number | null) {
  if (!unixSeconds) return null
  return new Date(unixSeconds * 1000).toISOString()
}

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim()
  if (!secret) {
    return NextResponse.json({ error: 'STRIPE_WEBHOOK_SECRET belum dikonfigurasi.' }, { status: 500 })
  }

  const signature = request.headers.get('stripe-signature')
  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature header.' }, { status: 400 })
  }

  const body = await request.text()

  let event
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid signature'
    return NextResponse.json({ error: `Webhook Error: ${message}` }, { status: 400 })
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as any
        const userId = session.metadata?.userId || session.client_reference_id
        if (userId) {
          let currentPeriodEnd: string | null = null
          let cancelAtPeriodEnd = false
          let subId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id
          if (subId) {
            const sub = await stripe.subscriptions.retrieve(subId) as any
            currentPeriodEnd = toIso(sub.current_period_end)
            cancelAtPeriodEnd = Boolean(sub.cancel_at_period_end)
          }
          await upsertSubscription({
            userId,
            status: 'active',
            plan: 'pro',
            providerCustomerId: typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null,
            providerSubscriptionId: subId ?? null,
            currentPeriodEnd,
            cancelAtPeriodEnd,
          })
        }
        break
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const sub = event.data.object as any
        const userId = sub.metadata?.userId
        if (userId) {
          const status = sub.status === 'canceled' ? 'canceled' : sub.status
          const plan = ['active', 'trialing', 'past_due'].includes(status) ? 'pro' : 'free'
          await upsertSubscription({
            userId,
            status,
            plan,
            providerCustomerId: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id ?? null,
            providerSubscriptionId: sub.id ?? null,
            currentPeriodEnd: toIso(sub.current_period_end),
            cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
          })
        }
        break
      }
      case 'invoice.paid': {
        const invoice = event.data.object as any
        const subId = typeof invoice.subscription === 'string' ? invoice.subscription : invoice.subscription?.id
        if (subId) {
          const sub = await stripe.subscriptions.retrieve(subId) as any
          const userId = sub.metadata?.userId
          if (userId) {
            await upsertSubscription({
              userId,
              status: sub.status || 'active',
              plan: ['active', 'trialing', 'past_due'].includes(sub.status) ? 'pro' : 'free',
              providerCustomerId: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id ?? null,
              providerSubscriptionId: sub.id ?? null,
              currentPeriodEnd: toIso(sub.current_period_end),
              cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
            })
          }
        }
        break
      }
      default:
        break
    }
  } catch (error) {
    console.error('Stripe webhook handling failed:', error)
    return NextResponse.json({ error: 'Webhook handler failed.' }, { status: 500 })
  }

  return NextResponse.json({ received: true })
}
