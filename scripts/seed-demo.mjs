import { neon } from '@neondatabase/serverless'
import bcrypt from 'bcryptjs'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL belum diisi')
  process.exit(1)
}

const sql = neon(url)

async function upsertUser({ email, password, displayName, role }) {
  const passwordHash = await bcrypt.hash(password, 10)
  const rows = await sql`
    insert into users (email, password_hash, display_name, role)
    values (${email.toLowerCase()}, ${passwordHash}, ${displayName}, ${role})
    on conflict (email) do update set
      password_hash = excluded.password_hash,
      display_name = excluded.display_name,
      role = excluded.role
    returning id, email, display_name, role
  `
  return rows[0]
}

async function upsertSubscription({ userId, plan, status }) {
  const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
  await sql`
    insert into subscriptions (user_id, plan, status, provider, current_period_end, updated_at)
    values (${userId}, ${plan}, ${status}, 'demo', ${periodEnd}, now())
    on conflict (user_id) do update set
      plan = excluded.plan,
      status = excluded.status,
      provider = excluded.provider,
      current_period_end = excluded.current_period_end,
      updated_at = now()
  `
}

const pro = await upsertUser({
  email: 'pro@nota.demo',
  password: 'demo12345',
  displayName: 'Demo Pro',
  role: 'user',
})
await upsertSubscription({ userId: pro.id, plan: 'pro', status: 'active' })

const free = await upsertUser({
  email: 'free@nota.demo',
  password: 'demo12345',
  displayName: 'Demo Free',
  role: 'user',
})
await sql`delete from subscriptions where user_id = ${free.id}`

console.log('Seed selesai:')
console.log('- Pro : pro@nota.demo / demo12345')
console.log('- Free: free@nota.demo / demo12345')
