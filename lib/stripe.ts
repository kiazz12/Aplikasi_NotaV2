import 'server-only'

import Stripe from 'stripe'

let _stripe: Stripe | undefined

function getStripeClient() {
  if (!_stripe) {
    const key = process.env.STRIPE_SECRET_KEY?.trim()
    if (!key) {
      throw new Error('Konfigurasi Stripe belum lengkap. Isi STRIPE_SECRET_KEY di environment server.')
    }
    _stripe = new Stripe(key)
  }
  return _stripe
}

export const stripe = new Proxy({} as Stripe, {
  get(_target, prop) {
    const client = getStripeClient() as unknown as Record<PropertyKey, unknown>
    const value = client[prop]
    return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(client) : value
  },
})
