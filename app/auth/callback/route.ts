import type { EmailOtpType } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const supportedOtpTypes = new Set<EmailOtpType>([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
  'phone_change',
])

export async function GET(request: Request) {
  const url = new URL(request.url)
  const code = url.searchParams.get('code')
  const tokenHash = url.searchParams.get('token_hash')
  const otpType = url.searchParams.get('type')
  const hasSupportedOtp = Boolean(tokenHash && otpType && supportedOtpTypes.has(otpType as EmailOtpType))
  if (!code && !hasSupportedOtp) {
    return NextResponse.redirect(new URL('/?auth=error', url.origin))
  }

  const supabase = await createClient()
  let verificationError: { message: string } | null = null
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    verificationError = error
  } else if (tokenHash && otpType && supportedOtpTypes.has(otpType as EmailOtpType)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType as EmailOtpType,
    })
    verificationError = error
  }

  if (verificationError) {
    return NextResponse.redirect(new URL('/?auth=error', url.origin))
  }

  const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' })
  if (signOutError) {
    return NextResponse.redirect(new URL('/?auth=error', url.origin))
  }

  return NextResponse.redirect(new URL('/?auth=confirmed', url.origin))
}
