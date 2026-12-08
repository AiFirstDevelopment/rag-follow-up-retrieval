import { test } from 'node:test'
import assert from 'node:assert/strict'
import Anthropic from '@anthropic-ai/sdk'
import { buildCatalog, catalogText } from '../src/catalog.js'
import { ANSWER_MODEL, REWRITE_MODEL } from '../src/config.js'
import { loadCorpus } from '../src/corpus.js'
import { AnthropicModel, cost, Meter } from '../src/model.js'
import { Retriever } from '../src/retrieve.js'
import { codeWanted, needsRewrite, parseRewrite, REWRITE_SCHEMA, rewrite } from '../src/rewrite.js'
import { ScriptedModel } from '../src/scripted.js'

const sections = loadCorpus()
const catalog = buildCatalog(sections)

test('the code catalog has one line per function: name, file and the first sentence of its JSDoc', () => {
  assert.equal(catalog.length, sections.filter((s) => s.kind === 'code').length)
  const lines = catalogText(catalog).split('\n')
  assert.equal(lines.length, catalog.length)
  assert.ok(lines.includes('handleRequest (code/server.ts): Receives each HTTP request sent to /mcp, authenticates it, applies the rate limit and dispatches its JSON-RPC message.'))
  assert.ok(lines.includes('unauthorized (code/auth.ts): Answers 401 with the WWW-Authenticate header that names the protected resource metadata.'))
})

test('the rewrite reply is parsed: names outside the catalog dropped, at most two kept', () => {
  assert.deepEqual(parseRewrite('{"query":" mcp request handler ","functions":["handleRequest","madeUp","dispatch","readJsonRpc"]}', catalog), {
    query: 'mcp request handler',
    functions: ['handleRequest', 'dispatch'],
  })
  assert.equal(parseRewrite('not json', catalog), null)
  assert.equal(parseRewrite('{"functions":[]}', catalog), null)
  assert.equal(parseRewrite('{"query":"","functions":[]}', catalog), null)
  assert.equal(parseRewrite('{"query":"q","functions":"handleRequest"}', catalog), null)
})

test('which questions are rewritten, and when code is wanted', () => {
  const turn = { question: 'show me the code that gets a request', answer: 'x', cited: [] }
  assert.equal(needsRewrite('what does a fare cost', []), false)
  assert.equal(needsRewrite('show me the code', []), true)
  assert.equal(needsRewrite('and for a child?', [turn]), true)
  assert.equal(codeWanted('this is not what I asked', [turn]), true)
  assert.equal(codeWanted('what does a fare cost', []), false)
})

test('the rewrite asks the small model for JSON in the schema and returns its query and functions', async () => {
  const model = new ScriptedModel(() => '{"query":"server receives request","functions":["handleRequest"]}')
  const result = await rewrite(model, 'show me the code', [], catalog)
  assert.deepEqual(result, { ok: true, rewrite: { query: 'server receives request', functions: ['handleRequest'] } })
  assert.equal(model.requests[0].model, REWRITE_MODEL)
  assert.deepEqual(model.requests[0].schema, REWRITE_SCHEMA)
})

test('a rewrite that throws, or does not parse, fails without throwing', async () => {
  const failing = new ScriptedModel(() => {
    throw new Error('overloaded')
  })
  assert.deepEqual(await rewrite(failing, 'q', [], catalog), { ok: false, reason: 'overloaded' })
  assert.deepEqual(await rewrite(new ScriptedModel(() => '{'), 'q', [], catalog), { ok: false, reason: 'the reply did not parse' })
})

test('a rewrite that takes too long is abandoned at the timeout and its request aborted', async () => {
  let signal: AbortSignal | undefined
  const slow = new ScriptedModel((request) => {
    signal = request.signal
    return new Promise<string>(() => {})
  })
  const started = Date.now()
  const result = await rewrite(slow, 'q', [], catalog, 50)
  assert.deepEqual(result, { ok: false, reason: 'timed out after 50 ms' })
  assert.ok(Date.now() - started < 1_000)
  assert.equal(signal?.aborted, true)
})

test('when the rewrite fails, retrieval searches the plain question', async () => {
  const retriever = new Retriever(sections)
  const failing = new ScriptedModel(() => {
    throw new Error('down')
  })
  const history = [{ question: 'how does a host connect', answer: 'x', cited: [] }]
  const r = await retriever.retrieve('and the first request?', history, 'after', failing)
  assert.equal(r.query, 'how does a host connect and the first request?')
  assert.equal(r.rewriteFailed, 'down')
  assert.ok(r.passages.length > 0)
})

test('the catalog goes to the rewrite only when code is wanted; a first question that does not ask for code is not rewritten', async () => {
  const retriever = new Retriever(sections)
  const model = new ScriptedModel(() => '{"query":"q","functions":[]}')
  await retriever.retrieve('what does a fare cost', [], 'after', model)
  assert.equal(model.requests.length, 0)
  await retriever.retrieve('and for a child?', [{ question: 'what does a fare cost', answer: 'x', cited: [] }], 'after', model)
  assert.match(model.requests[0].messages[0].content, /No code catalog/)
  await retriever.retrieve('show me the code that answers a request', [], 'after', model)
  assert.match(model.requests[1].messages[0].content, /handleRequest \(code\/server\.ts\): Receives each HTTP request/)
})

test('the Anthropic model sends output_config.format with the JSON schema, and the meter prices the usage', async () => {
  let body: Record<string, unknown> = {}
  const client = new Anthropic({
    apiKey: 'test-key',
    fetch: async (_url, init) => {
      body = JSON.parse(String(init?.body))
      return new Response(JSON.stringify({
        id: 'msg_1', type: 'message', role: 'assistant', model: REWRITE_MODEL, stop_reason: 'end_turn', stop_sequence: null,
        content: [{ type: 'text', text: '{"query":"q","functions":[]}' }],
        usage: { input_tokens: 1_000, output_tokens: 100 },
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    },
  })
  const meter = new Meter(new AnthropicModel(client))
  const result = await rewrite(meter, 'show me the code', [], catalog)
  assert.equal(result.ok, true)
  assert.equal(body.model, 'claude-haiku-5-5')
  assert.deepEqual(body.output_config, { effort: 'low', format: { type: 'json_schema', schema: REWRITE_SCHEMA } })
  assert.equal(meter.spent, (1_000 * 0.1 + 100 * 0.5) / 1_000_000)
  assert.equal(cost(ANSWER_MODEL, 1_000_000, 1_000_000), 12)
})
