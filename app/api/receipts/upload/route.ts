import { put } from '@vercel/blob'
import { NextResponse, type NextRequest } from 'next/server'
import { getSessionUser } from '@/lib/auth'

const MAX_FILE_SIZE = 5 * 1024 * 1024
const ALLOWED_TYPES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
])

export async function POST(request: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    return NextResponse.json({ error: 'Penyimpanan bukti (Vercel Blob) belum dikonfigurasi.' }, { status: 500 })
  }

  try {
    const formData = await request.formData()
    const file = formData.get('file')

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Bukti transaksi wajib berupa gambar.' }, { status: 400 })
    }

    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json({ error: 'Format bukti harus JPG, PNG, atau WEBP.' }, { status: 400 })
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'Ukuran bukti maksimal 5 MB.' }, { status: 400 })
    }

    const ext = ALLOWED_TYPES.get(file.type) || 'jpg'
    const safeName = (file.name || `receipt.${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80)
    const path = `receipts/${user.id}/${crypto.randomUUID()}-${safeName}`

    const blob = await put(path, file, {
      access: 'public',
      contentType: file.type,
      addRandomSuffix: false,
    })

    return NextResponse.json({ url: blob.url, name: safeName })
  } catch (error) {
    console.error('Receipt upload failed:', error)
    return NextResponse.json({ error: 'Bukti transaksi gagal diunggah. Coba lagi.' }, { status: 500 })
  }
}
