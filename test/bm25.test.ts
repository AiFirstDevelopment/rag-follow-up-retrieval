import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Bm25Index, tokenize } from '../src/bm25.js'
import { CONVERSATION, HANDLER_ID } from '../src/conversation.js'
import { loadCorpus } from '../src/corpus.js'
import type { Section } from '../src/types.js'

const doc = (id: string, text: string): Section => ({ id, kind: 'docs', file: `${id}.md`, title: id, text })

test('words are lowercase runs of letters and digits; an identifier stays one word', () => {
  assert.deepEqual(tokenize('How does handleRequest get the 401?'), ['handlerequest', 'get', '401'])
})

test('BM25 ranks the section with the rarer matching word first, and saturates repeated words', () => {
  const index = new Bm25Index([
    doc('a', 'ferry ferry ferry ferry ferry ferry timetable'),
    doc('b', 'ferry gangway'),
    doc('c', 'ferry harbour'),
    doc('d', 'ferry harbour'),
  ])
  const hits = index.search('ferry gangway')
  assert.equal(hits[0].section.id, 'b')
  assert.deepEqual(hits.map((h) => h.rank), [1, 2, 3, 4])
  const a = hits.find((h) => h.section.id === 'a')!
  assert.ok(a.score < hits[0].score)
  assert.equal(index.search('nothing matches').length, 0)
})

test('a search within given sections ranks only those', () => {
  const index = new Bm25Index([doc('a', 'ferry'), doc('b', 'ferry ferry'), doc('c', 'ferry')])
  assert.deepEqual(index.search('ferry', new Set(['a', 'c'])).map((h) => h.section.id), ['a', 'c'])
})

test('the corpus reproduces the failure: for question 2 the 401 helper\'s snippet outranks the request handler, which ranks low', () => {
  const index = new Bm25Index(loadCorpus())
  const hits = index.search(CONVERSATION[1])
  const rank = (id: string) => hits.find((h) => h.section.id === id)?.rank ?? Infinity
  const snippet = rank('blog/2026-04-02-first-request-401#what-the-server-sends-back')
  const handler = rank(HANDLER_ID)
  assert.ok(snippet <= 3, `the 401 snippet ranks ${snippet}`)
  assert.ok(handler > 20, `handleRequest ranks ${handler}`)
})
