import crypto from 'node:crypto'
import { getAddress, isAddress } from 'viem'
import { AUTH_MAX_AGE_MS, buildAuthMessage } from '../src/lib/webhookAuth'
import { getClient } from './scanner'

const SESSION_MS = 60 * 60 * 1000
const sessions = new Map<string, { merchant: string; expires: number }>()
const usedSignatures = new Map<string, number>()

function sweep() {
  const now = Date.now()
  for (const [token, session] of sessions) if (session.expires < now) sessions.delete(token)
  for (const [key, expires] of usedSignatures) if (expires < now) usedSignatures.delete(key)
}

export class AuthError extends Error {}

/** Verifies a wallet signature (EOA or smart wallet) and opens a one hour session. */
export async function signIn(input: { address?: unknown; issuedAt?: unknown; signature?: unknown }): Promise<{ token: string; merchant: string; expiresAt: number }> {
  const { address, issuedAt, signature } = input
  if (typeof address !== 'string' || !isAddress(address) || typeof issuedAt !== 'string' || typeof signature !== 'string') {
    throw new AuthError('Invalid sign-in request.')
  }
  const issued = Date.parse(issuedAt)
  if (Number.isNaN(issued) || Math.abs(Date.now() - issued) > AUTH_MAX_AGE_MS) throw new AuthError('The sign-in request expired. Try again.')

  const key = crypto.createHash('sha256').update(signature).digest('hex')
  if (usedSignatures.has(key)) throw new AuthError('This signature was already used.')

  const checksummed = getAddress(address)
  let valid = false
  try {
    valid = await getClient().verifyMessage({ address: checksummed, message: buildAuthMessage(checksummed, issuedAt), signature: signature as `0x${string}` })
  } catch {
    valid = false
  }
  if (!valid) throw new AuthError('The signature does not match this wallet.')

  sweep()
  usedSignatures.set(key, Date.now() + AUTH_MAX_AGE_MS * 2)
  const token = crypto.randomBytes(32).toString('hex')
  const expires = Date.now() + SESSION_MS
  sessions.set(token, { merchant: checksummed.toLowerCase(), expires })
  return { token, merchant: checksummed.toLowerCase(), expiresAt: expires }
}

export function sessionFor(header: string | undefined): string | undefined {
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined
  if (!token) return undefined
  const session = sessions.get(token)
  if (!session || session.expires < Date.now()) {
    sessions.delete(token)
    return undefined
  }
  return session.merchant
}
