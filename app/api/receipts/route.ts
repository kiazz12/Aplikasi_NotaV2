import { del } from '@vercel/blob'
import { NextResponse, type NextRequest } from 'next/server'
import {
  getReceiptSession,
  isReceiptPathForUser,
  isSameOriginMutation,
} from '@/lib/receipts/server'

export async function DELETE(request: NextRequest) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { user } = await getReceiptSession()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const body: unknown = await request.json()
    const pathname =
      body && typeof body === 'object' && 'pathname' in body
        ? body.pathname
        : null
    if (typeof pathname !== 'string' || !isReceiptPathForUser(pathname, user.id)) {
      return new NextResponse('Not found', { status: 404 })
    }

    await del(pathname)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Private receipt cleanup failed:', error)
    return NextResponse.json({ error: 'Bukti transaksi tidak dapat dihapus.' }, { status: 500 })
  }
}
