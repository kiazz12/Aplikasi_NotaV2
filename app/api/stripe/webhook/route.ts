import { NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { stripe } from '@/lib/stripe'
import { persistStripeSubscription } from '@/lib/billing/subscription'

export async function POST(request: Request) {
  const signature = request.headers.get('stripe-signature')
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!signature || !webhookSecret) {
    return NextResponse.json({ error: 'Webhook signature is not configured.' }, { status: 400 })
  }

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(await request.text(), signature, webhookSecret)
  } catch {
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 400 })
  }

  if (event.type.startsWith('customer.subscription.')) {
    try {
      await persistStripeSubscription(event.data.object as Stripe.Subscription)
    } catch {
      return NextResponse.json({ error: 'Subscription state could not be saved.' }, { status: 500 })
    }
  }

  return NextResponse.json({ received: true })
}
