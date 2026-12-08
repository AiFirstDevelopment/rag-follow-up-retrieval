// The Ferrylog MCP server's HTTP entry point and JSON-RPC dispatch.
import { authenticate, unauthorized } from './auth.js'
import { takeCredit, tooManyRequests } from './rate-limit.js'
import { callTool, toolList } from './tools.js'

const RESOURCE_METADATA_URL = 'https://ferrylog.example/.well-known/oauth-protected-resource'
const PROTOCOL_REVISIONS = ['2025-11-25', '2025-06-18']

type JsonRpcMessage = { jsonrpc: '2.0'; id?: number | string; method: string; params?: Record<string, unknown> }

/**
 * Receives each HTTP request sent to /mcp, authenticates it, applies the rate limit and dispatches its JSON-RPC message.
 */
export async function handleRequest(req: Request): Promise<Response> {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  const caller = await authenticate(req.headers.get('Authorization'))
  if (!caller) return unauthorized(RESOURCE_METADATA_URL)
  const wait = takeCredit(caller.tokenId)
  if (wait > 0) return tooManyRequests(wait)
  const message = await readJsonRpc(req)
  if ('error' in message) return Response.json(message)
  const result = await dispatch(message, caller.scopes)
  if (message.id === undefined) return new Response(null, { status: 202 })
  return Response.json({ jsonrpc: '2.0', id: message.id, ...result })
}

/**
 * Parses the body as one JSON-RPC 2.0 message, or returns the parse error -32700.
 */
export async function readJsonRpc(req: Request): Promise<JsonRpcMessage | { jsonrpc: '2.0'; id: null; error: { code: number; message: string } }> {
  try {
    const body = await req.json()
    if (body?.jsonrpc !== '2.0' || typeof body.method !== 'string') throw new Error('not JSON-RPC')
    return body as JsonRpcMessage
  } catch {
    return jsonRpcError(null, -32700, 'Parse error')
  }
}

/**
 * Runs the method a JSON-RPC message names: initialize, tools/list or tools/call.
 */
export async function dispatch(message: JsonRpcMessage, scopes: string[]): Promise<{ result: unknown } | { error: { code: number; message: string } }> {
  switch (message.method) {
    case 'initialize': {
      const asked = String(message.params?.protocolVersion ?? '')
      const protocolVersion = PROTOCOL_REVISIONS.includes(asked) ? asked : PROTOCOL_REVISIONS[0]
      return { result: { protocolVersion, serverInfo: { name: 'ferrylog', version: '1.4.0' }, capabilities: { tools: {} } } }
    }
    case 'tools/list':
      return { result: { tools: toolList() } }
    case 'tools/call':
      if (!scopes.includes('timetable:read')) return { error: { code: -32001, message: 'insufficient_scope' } }
      return { result: await callTool(String(message.params?.name), message.params?.arguments) }
    default:
      return { error: { code: -32601, message: `Method not found: ${message.method}` } }
  }
}

/**
 * Builds a JSON-RPC error object with the given code.
 */
export function jsonRpcError(id: number | string | null, code: number, message: string) {
  return { jsonrpc: '2.0' as const, id, error: { code, message } }
}
