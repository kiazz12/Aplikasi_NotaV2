import { handleUpload, type HandleUploadBody } from '@vercel/blob/client'
import { NextResponse, type NextRequest } from 'next/server'
import {
  assertReceiptUploadAllowed,
  getReceiptSession,
  isReceiptPathForUser,
  isSameOriginMutation,
  ReceiptAccessError,
} from '@/lib/receipts/server'

export async function POST(request: NextRequest) {
  try {
    const body: HandleUploadBody = await request.json()
    const response = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!isSameOriginMutation(request)) throw new ReceiptAccessError(403)
        const { supabase, user } = await getReceiptSession()
        if (!user) throw new ReceiptAccessError(401)
        if (!isReceiptPathForUser(pathname, user.id)) throw new ReceiptAccessError(403)
        await assertReceiptUploadAllowed(supabase, user)

        return {
          allowedContentTypes: ['image/jpeg', 'image/png', 'image/webp'],
          maximumSizeInBytes: 5 * 1024 * 1024,
          validUntil: Date.now() + 5 * 60 * 1000,
        }
      },
    })

    return NextResponse.json(response)
  } catch (error) {
    if (error instanceof ReceiptAccessError) {
      return NextResponse.json(
        { error: 'Tidak diizinkan mengunggah bukti transaksi.' },
        { status: error.status },
      )
    }
    console.error('Receipt upload token request failed:', error)
    return NextResponse.json({ error: 'Unggahan bukti transaksi gagal.' }, { status: 400 })
  }
}
