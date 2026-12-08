import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answer, checkCitations } from '../src/answer.js'
import { ANSWER_MODEL, FALLBACK } from '../src/config.js'
import { ScriptedModel } from '../src/scripted.js'
import type { Passage } from '../src/types.js'

const passages: Passage[] = [
  { section: { id: 'docs/auth#the-401-response', kind: 'docs', file: 'docs/auth.md', title: 'Auth', text: 'When a request has no token, the server answers 401\nUnauthorized. A token is valid for one hour.' }, via: 'search', rank: 1 },
  { section: { id: 'docs/rate-limits#the-limit', kind: 'docs', file: 'docs/rate-limits.md', title: 'Limits', text: 'Each token may send 60 requests a minute.' }, via: 'search', rank: 2 },
]

test('a citation whose quote is in its section word for word is kept, line breaks compared as spaces', () => {
  const raw = 'No token means 401 [docs/auth#the-401-response "When a request has no token, the server answers 401 Unauthorized."].'
  const checked = checkCitations(raw, passages)
  assert.deepEqual(checked.kept, [{ id: 'docs/auth#the-401-response', quote: 'When a request has no token, the server answers 401 Unauthorized.' }])
  assert.equal(checked.text, raw)
})

test('an invented quote, a quote from another section and an unknown section are dropped', () => {
  const raw = [
    'Tokens last a day [docs/auth#the-401-response "A token is valid for one day."].',
    'Sixty a minute [docs/auth#the-401-response "Each token may send 60 requests a minute."].',
    'Ships sail [docs/sailing#intro "Ships sail."].',
    'Sixty a minute [docs/rate-limits#the-limit "Each token may send 60 requests a minute."].',
  ].join(' ')
  const checked = checkCitations(raw, passages)
  assert.deepEqual(checked.kept.map((c) => c.id), ['docs/rate-limits#the-limit'])
  assert.equal(checked.dropped.length, 3)
  assert.equal(checked.text, 'Tokens last a day. Sixty a minute. Ships sail. Sixty a minute [docs/rate-limits#the-limit "Each token may send 60 requests a minute."].')
})

test('the answer keeps the model\'s text and the cited ids when a citation survives', async () => {
  const model = new ScriptedModel(() => 'One hour [docs/auth#the-401-response "A token is valid for one hour."].')
  const result = await answer(model, 'how long does a token last', [], passages)
  assert.equal(result.fallback, false)
  assert.deepEqual(result.cited, ['docs/auth#the-401-response'])
  assert.equal(model.requests[0].model, ANSWER_MODEL)
  assert.match(model.requests[0].messages.at(-1)!.content, /<passage id="docs\/auth#the-401-response"/)
})

test('with no citation left after the check, the answer is the fixed fallback', async () => {
  const invented = new ScriptedModel(() => 'Tokens last a day [docs/auth#the-401-response "Tokens last a day."].')
  const a = await answer(invented, 'how long does a token last', [], passages)
  assert.equal(a.text, FALLBACK)
  assert.equal(a.fallback, true)
  assert.equal(a.dropped.length, 1)
  const uncited = await answer(new ScriptedModel(() => 'A token lasts one hour.'), 'q', [], passages)
  assert.equal(uncited.text, FALLBACK)
  const none = new ScriptedModel(() => 'unused')
  assert.equal((await answer(none, 'q', [], [])).text, FALLBACK)
  assert.equal(none.requests.length, 0)
})
