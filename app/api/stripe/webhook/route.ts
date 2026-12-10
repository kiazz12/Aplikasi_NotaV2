import { NextResponse } from 'next/server'

export async function POST() {
  // Stripe webhook is not wired to Neon in this migration.
  return NextResponse.json({ received: true })
}
