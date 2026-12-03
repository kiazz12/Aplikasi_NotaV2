import 'server-only'

import type Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/admin'

export async function persistStripeSubscription(subscription: Stripe.Subscription, userId?: string) {
  const admin = createAdminClient()
  let resolvedUserId = userId ?? subscription.metadata.userId

  if (!resolvedUserId) {
    const { data: existing, error } = await admin
      .from('subscriptions')
      .select('user_id')
      .eq('stripe_subscription_id', subscription.id)
      .maybeSingle()
    if (error) throw new Error('Could not look up the subscription owner.')
    resolvedUserId = existing?.user_id
  }

  if (!resolvedUserId) throw new Error('Subscription is missing its account reference.')

  const primaryItem = subscription.items.data[0]
  if (!primaryItem) throw new Error('Subscription is missing its billing item.')

  const recurringInterval = primaryItem.price.recurring?.interval
  const planInterval = subscription.metadata.planInterval === 'year' || recurringInterval === 'year' ? 'year' : 'month'
  const customerId = typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id

  const { error } = await admin.from('subscriptions').upsert({
    user_id: resolvedUserId,
    stripe_customer_id: customerId,
    stripe_subscription_id: subscription.id,
    plan_interval: planInterval,
    status: subscription.status,
    current_period_start: new Date(primaryItem.current_period_start * 1000).toISOString(),
    current_period_end: new Date(primaryItem.current_period_end * 1000).toISOString(),
    cancel_at_period_end: subscription.cancel_at_period_end,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'stripe_subscription_id' })

  if (error) throw new Error('Could not save the subscription state.')
}
