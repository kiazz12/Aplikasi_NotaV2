import bcrypt from 'bcryptjs'
import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'

export const SESSION_COOKIE = 'nota_session'
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7

export type SessionUser = {
  id: string
  email: string
  display_name: string
  role: 'user' | 'admin'
}

type SessionPayload = {
  sub: string
  email: string
  role: 'user' | 'admin'
  name: string
}

function getAuthSecret() {
  const secret = process.env.AUTH_SECRET?.trim()
  if (!secret) {
    throw new Error('Konfigurasi auth belum lengkap. Isi AUTH_SECRET.')
  }
  return new TextEncoder().encode(secret)
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10)
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash)
}

export async function createSessionToken(user: SessionUser) {
  const secret = getAuthSecret()
  return new SignJWT({ email: user.email, role: user.role, name: user.display_name } satisfies Omit<SessionPayload, 'sub'>)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secret)
}

export async function readSessionToken(token: string) {
  const secret = getAuthSecret()
  const { payload } = await jwtVerify(token, secret)
  const sub = payload.sub
  const email = payload.email
  const role = payload.role
  const name = payload.name
  if (typeof sub !== 'string' || typeof email !== 'string' || (role !== 'user' && role !== 'admin') || typeof name !== 'string') {
    return null
  }
  return { id: sub, email, role, display_name: name } satisfies SessionUser
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE)?.value
  if (!token) return null
  try {
    return await readSessionToken(token)
  } catch {
    return null
  }
}

export async function setSessionCookie(user: SessionUser) {
  const token = await createSessionToken(user)
  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  })
}

export async function clearSessionCookie() {
  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase()
}

export function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}
