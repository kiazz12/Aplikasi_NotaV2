import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { getSql } from '@/lib/db'

type TxRow = {
  id: string
  user_id: string
  kind: 'income' | 'expense'
  amount: string | number
  category: string
  note: string | null
  occurred_on: string
  receipt_url: string | null
  created_at: string
  display_name?: string | null
}

function monthKeyFromDate(date: string) {
  return date.slice(0, 7)
}

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const sql = getSql()
  if (user.role === 'admin') {
    const rows = await sql`
      select t.id, t.user_id, t.kind, t.amount, t.category, t.note, t.occurred_on, t.receipt_url, t.created_at, u.display_name
      from transactions t
      join users u on u.id = t.user_id
      order by t.created_at desc
      limit 500
    `
    return NextResponse.json({ transactions: rows as TxRow[] })
  }

  const rows = await sql`
    select id, user_id, kind, amount, category, note, occurred_on, receipt_url, created_at
    from transactions
    where user_id = ${user.id}
    order by created_at desc
    limit 500
  `
  return NextResponse.json({ transactions: rows as TxRow[] })
}

export async function POST(request: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const body = await request.json().catch(() => null) as {
      kind?: 'income' | 'expense'
      amount?: number
      category?: string
      note?: string
      occurredOn?: string
      receiptUrl?: string | null
      receiptName?: string | null
    } | null

    const kind = body?.kind
    const amount = Number(body?.amount)
    const category = String(body?.category ?? '').trim()
    const note = String(body?.note ?? '').trim().slice(0, 240)
    const occurredOn = String(body?.occurredOn ?? '').trim()
    const receiptUrl = body?.receiptUrl ? String(body.receiptUrl) : null
    const receiptName = body?.receiptName ? String(body.receiptName).slice(0, 255) : null

    if (kind !== 'income' && kind !== 'expense') {
      return NextResponse.json({ error: 'Jenis transaksi tidak valid.' }, { status: 400 })
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Jumlah transaksi tidak valid.' }, { status: 400 })
    }
    if (!category) {
      return NextResponse.json({ error: 'Kategori wajib diisi.' }, { status: 400 })
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(occurredOn)) {
      return NextResponse.json({ error: 'Tanggal tidak valid.' }, { status: 400 })
    }

    const sql = getSql()
    const monthKey = monthKeyFromDate(occurredOn)

    // Ensure usage row exists
    await sql`
      insert into monthly_usage (user_id, month_key, transactions_count, receipt_count)
      values (${user.id}, ${monthKey}, 0, 0)
      on conflict (user_id, month_key) do nothing
    `

    const usageRows = await sql`
      select transactions_count, receipt_count from monthly_usage
      where user_id = ${user.id} and month_key = ${monthKey}
      limit 1
    `
    const usage = usageRows[0] as { transactions_count: number; receipt_count: number } | undefined
    const txCount = Number(usage?.transactions_count ?? 0)
    const receiptCount = Number(usage?.receipt_count ?? 0)

    // Check premium status from subscriptions table
    const subRows = await sql`
      select plan, status, current_period_end from subscriptions where user_id = ${user.id} limit 1
    `
    const sub = subRows[0] as { plan: string; status: string; current_period_end: string | null } | undefined
    const isPremium = !!sub && (sub.plan === 'pro' || sub.plan === 'premium') && (sub.status === 'active' || sub.status === 'trialing') && (!sub.current_period_end || new Date(sub.current_period_end) > new Date())
    const isAdmin = user.role === 'admin'

    if (!isPremium && !isAdmin && txCount >= 10) {
      return NextResponse.json({ error: 'Batas 10 transaksi gratis bulan ini sudah tercapai.' }, { status: 403 })
    }
    if (receiptUrl && !isPremium && !isAdmin && receiptCount >= 3) {
      return NextResponse.json({ error: 'Batas 3 bukti transaksi gratis bulan ini sudah tercapai.' }, { status: 403 })
    }

    const rows = await sql`
      insert into transactions (user_id, kind, amount, category, note, occurred_on, receipt_url, receipt_name)
      values (${user.id}, ${kind}, ${amount}, ${category}, ${note}, ${occurredOn}, ${receiptUrl}, ${receiptName})
      returning id, user_id, kind, amount, category, note, occurred_on, receipt_url, created_at
    `

    await sql`
      update monthly_usage
      set transactions_count = transactions_count + 1,
          receipt_count = receipt_count + ${receiptUrl ? 1 : 0},
          updated_at = now()
      where user_id = ${user.id} and month_key = ${monthKey}
    `

    return NextResponse.json({ transaction: rows[0] })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message.includes('DATABASE_URL')) {
      return NextResponse.json({ error: 'Konfigurasi database belum lengkap (DATABASE_URL).' }, { status: 500 })
    }
    return NextResponse.json({ error: 'Gagal menyimpan transaksi.' }, { status: 500 })
  }
}
