import { neon } from '@neondatabase/serverless'

export function getSql() {
  const url = process.env.DATABASE_URL?.trim()
  if (!url) {
    throw new Error('Konfigurasi database belum lengkap. Isi DATABASE_URL.')
  }
  return neon(url)
}
