import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Answer } from '../src/answer.js'
import { loadCorpus } from '../src/corpus.js'
import { checkGolden, functionsShown, loadGolden, scoreTurn } from '../evals/golden.js'

const base: Answer = { text: '', raw: '', kept: [], dropped: [], fallback: false, cited: [] }

test('every case in the golden set names sections and functions that exist', () => {
  const cases = loadGolden()
  assert.ok(cases.length >= 8 && cases.length <= 15, `${cases.length} cases`)
  assert.deepEqual(checkGolden(cases, loadCorpus()), [])
  assert.ok(cases.some((c) => c.turns.length === 3), 'the three-turn conversation')
  // Its third question replies to the 401 code turn 2 really showed, so the run replays that answer.
  const conversation = cases.find((c) => c.id === 'conversation-mcp-requests')!
  assert.match(conversation.turns[1].replay?.answer ?? '', /export function unauthorized\(/)
  assert.deepEqual(checkGolden([{ id: 'x', turns: [{ question: 'q', expect: { answered: true }, replay: { answer: 'a', cited: ['no/such#section'] } }] }], loadCorpus()), ['x: the replayed answer cites no/such#section, which is no section'])
  assert.ok(cases.some((c) => c.turns.some((t) => !t.expect.answered)), 'a question the documents do not answer')
  assert.ok(cases.some((c) => c.turns.length === 1 && c.turns[0].expect.shows_code), 'code asked for with no conversation')
})

test('a turn is scored on answered, must cite, quotes verified and shows code', () => {
  const good = scoreTurn(
    { answered: true, must_cite: ['code/server#handleRequest'], shows_code: ['handleRequest'] },
    { ...base, text: '```ts\nexport async function handleRequest(req: Request) {\n}\n```', cited: ['code/server#handleRequest'] },
  )
  assert.deepEqual(good, { answered: true, answered_ok: true, must_cite: true, quotes_verified: true, shows_code: true, pass: true })
  const wrongCode = scoreTurn(
    { answered: true, must_cite: ['blog/2026-04-02-first-request-401#'], shows_code: ['handleRequest'] },
    { ...base, text: '```ts\nexport function unauthorized() {}\n```', cited: ['blog/2026-04-02-first-request-401#what-the-server-sends-back'], dropped: [{ id: 'x', quote: 'y' }] },
  )
  assert.equal(wrongCode.must_cite, true)
  assert.equal(wrongCode.shows_code, false)
  assert.equal(wrongCode.quotes_verified, false)
  assert.equal(wrongCode.pass, false)
  const fallback = scoreTurn({ answered: false }, { ...base, fallback: true })
  assert.deepEqual(fallback, { answered: false, answered_ok: true, must_cite: null, quotes_verified: null, shows_code: null, pass: true })
  assert.deepEqual(functionsShown('no code'), [])
})
