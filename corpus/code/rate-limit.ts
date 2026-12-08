// A token bucket per bearer token: 10 credits, one more each second.
const BUCKET_SIZE = 10
const REFILL_PER_SECOND = 1

const buckets = new Map<string, { credits: number; at: number }>()

/**
 * Takes one credit from the token's bucket and returns 0, or the seconds to wait when the bucket is empty.
 */
export function takeCredit(tokenId: string, now = Date.now()): number {
  const bucket = buckets.get(tokenId) ?? { credits: BUCKET_SIZE, at: now }
  const refilled = Math.min(BUCKET_SIZE, bucket.credits + ((now - bucket.at) / 1000) * REFILL_PER_SECOND)
  if (refilled < 1) {
    buckets.set(tokenId, { credits: refilled, at: now })
    return Math.ceil((1 - refilled) / REFILL_PER_SECOND)
  }
  buckets.set(tokenId, { credits: refilled - 1, at: now })
  return 0
}

/**
 * Answers 429 with a Retry-After header.
 */
export function tooManyRequests(seconds: number): Response {
  return new Response(JSON.stringify({ error: 'rate_limited' }), {
    status: 429,
    headers: { 'Content-Type': 'application/json', 'Retry-After': String(seconds) },
  })
}
