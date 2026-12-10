import 'server-only'

import { createClient } from '@/lib/supabase/server'

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
const RECEIPT_PATH = /^receipts\/([0-9a-f-]{36})\/([0-9a-f-]{36})-[a-zA-Z0-9._-]{1,100}$/i

export class ReceiptAccessError extends Error {
  constructor(readonly status: 401 | 403 | 429 | 404 | 503) {
    super('Receipt access denied')
  }
}

export async function getReceiptSession() {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getUser()
  return { supabase, user: error ? null : data.user }
}

export function isSameOriginMutation(request: Request) {
  const origin = request.headers.get('origin')
  const referer = request.headers.get('referer')
  const fetchSite = request.headers.get('sec-fetch-site')

  if (!origin || !referer || fetchSite !== 'same-origin') return false
  try {
    return new URL(referer).origin === origin
  } catch {
    return false
  }
}

export function getReceiptOwner(pathname: unknown) {
  if (typeof pathname !== 'string') return null
  return pathname.match(RECEIPT_PATH)?.[1] ?? null
}

export function isReceiptPathForUser(pathname: unknown, userId: string) {
  return getReceiptOwner(pathname) === userId
}

export async function assertReceiptUploadAllowed(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: NonNullable<Awaited<ReturnType<typeof getReceiptSession>>['user']>,
) {
  if (user.app_metadata?.role === 'admin' || user.app_metadata?.tier === 'premium') return

  const { data: subscription, error: subscriptionError } = await supabase
    .from('subscriptions')
    .select('status,current_period_end')
    .eq('user_id', user.id)
    .not('current_period_end', 'is', null)
    .order('current_period_end', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (subscriptionError) throw new ReceiptAccessError(503)
  const isPremium = Boolean(
    subscription &&
      ['active', 'trialing', 'past_due'].includes(subscription.status) &&
      subscription.current_period_end &&
      Date.parse(subscription.current_period_end) > Date.now(),
  )
  if (isPremium) return

  const { data: receiptCount, error: countError } = await supabase.rpc('current_user_month_receipt_count')
  if (countError || receiptCount === null) throw new ReceiptAccessError(503)
  if (Number(receiptCount) >= 3) throw new ReceiptAccessError(429)
}

export async function canReadReceipt(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: NonNullable<Awaited<ReturnType<typeof getReceiptSession>>['user']>,
  pathname: string,
) {
  const ownerId = getReceiptOwner(pathname)
  if (!ownerId) return false
  if (ownerId === user.id) return true
  if (user.app_metadata?.role !== 'admin') return false

  const { data, error } = await supabase
    .from('transactions')
    .select('id')
    .eq('receipt_path', pathname)
    .limit(1)
    .maybeSingle()

  return !error && Boolean(data)
}

export function isAllowedReceiptType(contentType: string) {
  return IMAGE_TYPES.includes(contentType as (typeof IMAGE_TYPES)[number])
}
