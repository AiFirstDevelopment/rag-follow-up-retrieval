// Bearer token checks and the 401 reply.
import { createHash } from 'node:crypto'
import { tokenStore } from './token-store.js'

export type Caller = { tokenId: string; scopes: string[] }

/**
 * Looks up the bearer token from the Authorization header and returns the caller, or null when it is missing, unknown or expired.
 */
export async function authenticate(header: string | null): Promise<Caller | null> {
  const match = /^Bearer (\S+)$/.exec(header ?? '')
  if (!match) return null
  const tokenId = createHash('sha256').update(match[1]).digest('hex')
  const stored = await tokenStore.get(tokenId)
  if (!stored || stored.expiresAt < Date.now()) return null
  return { tokenId, scopes: stored.scopes }
}

/**
 * Answers 401 with the WWW-Authenticate header that names the protected resource metadata.
 */
export function unauthorized(resourceMetadataUrl: string): Response {
  return new Response(JSON.stringify({ error: 'unauthorized' }), {
    status: 401,
    headers: {
      'Content-Type': 'application/json',
      'WWW-Authenticate': `Bearer resource_metadata="${resourceMetadataUrl}"`,
    },
  })
}
