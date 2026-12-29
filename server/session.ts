import { createHmac, timingSafeEqual } from 'node:crypto'

export const SESSION_COOKIE = 'foolscap_session'
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

const sign = (payload: string, secret: string) =>
  createHmac('sha256', secret).update(payload).digest('base64url')

/** Stateless signed token: `<userId>.<expiry>.<signature>`. */
export function createSessionToken(userId: string, secret: string, now = Date.now()) {
  const payload = `${userId}.${now + SESSION_TTL_MS}`
  return `${payload}.${sign(payload, secret)}`
}

export function readSessionToken(token: string, secret: string, now = Date.now()): string | null {
  const [userId, expiry, signature] = token.split('.')
  if (!userId || !expiry || !signature) return null
  const expected = Buffer.from(sign(`${userId}.${expiry}`, secret))
  const actual = Buffer.from(signature)
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
  return Number(expiry) > now ? userId : null
}

export function readCookie(header: string | undefined, name: string): string | null {
  for (const part of header?.split(';') ?? []) {
    const [key, ...value] = part.trim().split('=')
    if (key === name) return value.join('=')
  }
  return null
}
