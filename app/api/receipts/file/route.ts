import { get } from '@vercel/blob'
import { NextResponse, type NextRequest } from 'next/server'
import {
  canReadReceipt,
  getReceiptSession,
  isAllowedReceiptType,
} from '@/lib/receipts/server'

export async function GET(request: NextRequest) {
  const { supabase, user } = await getReceiptSession()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const pathname = request.nextUrl.searchParams.get('pathname')
  if (!pathname || !(await canReadReceipt(supabase, user, pathname))) {
    return new NextResponse('Not found', { status: 404 })
  }

  try {
    const result = await get(pathname, {
      access: 'public',
      ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
    })
    if (!result) return new NextResponse('Not found', { status: 404 })
    if (result.statusCode === 304) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: result.blob.etag,
          'Cache-Control': 'private, no-cache',
        },
      })
    }
    if (!isAllowedReceiptType(result.blob.contentType)) {
      return new NextResponse('Not found', { status: 404 })
    }

    return new NextResponse(result.stream, {
      headers: {
        'Content-Type': result.blob.contentType,
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
        ETag: result.blob.etag,
        'Cache-Control': 'private, no-cache',
      },
    })
  } catch (error) {
    console.error('Private receipt read failed:', error)
    return NextResponse.json({ error: 'Bukti transaksi tidak dapat dimuat.' }, { status: 500 })
  }
}
