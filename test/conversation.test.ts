// The whole conversation, end to end, with scripted models: the rewrite returns what the small model is asked for,
// and the answer model only records its prompt and answers from it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chatbot } from '../src/chatbot.js'
import { CONVERSATION, HANDLER_ID } from '../src/conversation.js'
import { ScriptedModel, scriptedAnswerer } from '../src/scripted.js'
import type { Mode } from '../src/types.js'

const HANDLER_CODE = 'export async function handleRequest(req: Request): Promise<Response> {'

/** The rewrite the small model is expected to give for each question of the conversation. */
const REWRITES: Record<string, string> = {
  [CONVERSATION[1]]: '{"query":"code of the MCP server function that receives an HTTP request","functions":["handleRequest"]}',
  [CONVERSATION[2]]: '{"query":"MCP server code that receives a request from an MCP host and dispatches it","functions":["handleRequest","dispatch"]}',
}
const rewriter = () => new ScriptedModel((r) => REWRITES[/Last question: (.*)/.exec(r.messages[0].content)?.[1] ?? ''] ?? '{"query":"x","functions":[]}')

async function run(mode: Mode, rewrite = rewriter()) {
  const answerer = scriptedAnswerer()
  const bot = new Chatbot({ mode, rewriter: rewrite, answerer, rewriteTimeoutMs: 50 })
  const turns = []
  for (const q of CONVERSATION) turns.push(await bot.ask(q))
  return { turns, prompts: answerer.requests.map((r) => r.messages.at(-1)!.content) }
}

test('after the fix, the request handler\'s code reaches the answer prompt for questions 2 and 3, and the answer shows it', async () => {
  const { turns, prompts } = await run('after')
  assert.ok(prompts[1].includes(HANDLER_CODE))
  assert.ok(prompts[2].includes(HANDLER_CODE))
  assert.equal(turns[2].retrieval.passages[0].section.id, HANDLER_ID)
  assert.ok(turns[2].answer.text.includes(HANDLER_CODE))
  assert.deepEqual(turns[2].answer.cited, [HANDLER_ID])
})

test('before the fix, the handler never reaches the prompt: question 2 shows the 401 helper, question 3 falls back', async () => {
  const { turns, prompts } = await run('before')
  for (const p of prompts) assert.ok(!p.includes(HANDLER_CODE))
  assert.match(turns[1].answer.text, /export function unauthorized/)
  assert.equal(turns[2].answer.fallback, true)
})

test('if the rewrite times out on question 3, the follow-on search still brings the handler the last answer cited', async () => {
  const hangsOnThird = new ScriptedModel((r) =>
    r.messages[0].content.includes(`Last question: ${CONVERSATION[2]}`) ? new Promise<string>(() => {}) : rewriter().complete(r).then((x) => x.text))
  const { turns, prompts } = await run('after', hangsOnThird)
  assert.match(turns[2].retrieval.rewriteFailed ?? '', /timed out/)
  assert.ok(prompts[2].includes(HANDLER_CODE))
  assert.equal(turns[2].retrieval.passages.find((p) => p.section.id === HANDLER_ID)?.via, 'follow-on')
})
