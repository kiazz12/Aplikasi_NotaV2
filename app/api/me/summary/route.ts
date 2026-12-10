import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { getSql } from '@/lib/db'

function getMonthKey() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).format(new Date())
}

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const sql = getSql()
  const monthKey = getMonthKey()

  const [subRows, usageRows] = await Promise.all([
    sql`select user_id, plan, status, provider, current_period_end from subscriptions where user_id = ${user.id} limit 1`,
    sql`select transactions_count, receipt_count from monthly_usage where user_id = ${user.id} and month_key = ${monthKey} limit 1`,
  ])

  return NextResponse.json({
    user,
    subscription: (subRows[0] ?? null),
    monthlyUsage: {
      monthKey,
      transactionsCount: Number((usageRows[0] as any)?.transactions_count ?? 0),
      receiptCount: Number((usageRows[0] as any)?.receipt_count ?? 0),
    },
  })
}
