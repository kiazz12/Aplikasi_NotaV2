import { NextResponse } from 'next/server'
import { put } from '@vercel/blob'
import { getSessionUser } from '@/lib/auth'

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_BYTES = 5 * 1024 * 1024

export async function POST(request: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'File bukti transaksi wajib diunggah.' }, { status: 400 })
    }

    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json({ error: 'Tipe file harus JPG, PNG, atau WEBP.' }, { status: 400 })
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'Ukuran file maksimal 5 MB.' }, { status: 400 })
    }

    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `receipts/${user.id}/${crypto.randomUUID()}.${ext}`

    const blob = await put(path, file, {
      access: 'public',
      contentType: file.type,
      addRandomSuffix: false,
    })

    return NextResponse.json({ url: blob.url, name: file.name })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message.includes('BLOB_READ_WRITE_TOKEN')) {
      return NextResponse.json({ error: 'Konfigurasi Vercel Blob belum lengkap (BLOB_READ_WRITE_TOKEN).' }, { status: 500 })
    }
    return NextResponse.json({ error: 'Gagal mengunggah bukti transaksi.' }, { status: 500 })
  }
}
