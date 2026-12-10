import { neon } from '@neondatabase/serverless'
import fs from 'fs'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL belum diisi')
  process.exit(1)
}

const schema = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8')
const sql = neon(url)

const statements = schema
  .split(/;\s*\n/)
  .map((s) => s.trim())
  .filter((s) => s && !s.startsWith('--'))

for (const statement of statements) {
  await sql.query(statement)
}

console.log('Schema Neon berhasil diterapkan.')
