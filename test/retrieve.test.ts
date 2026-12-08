import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BLOG_CAP, CODE_CAP, PASSAGES } from '../src/config.js'
import { CONVERSATION, HANDLER_ID } from '../src/conversation.js'
import { loadCorpus } from '../src/corpus.js'
import { applyCaps, Retriever } from '../src/retrieve.js'
import { ScriptedModel } from '../src/scripted.js'
import type { Kind, Passage, Section } from '../src/types.js'

const corpus = loadCorpus()
const failing = new ScriptedModel(() => {
  throw new Error('down')
})

test('follow-on: the sections the last answer cited are searched again, so a cited section the search ranks low still reaches the prompt', async () => {
  const retriever = new Retriever(corpus)
  const history = [{ question: CONVERSATION[1], answer: 'The handler.', cited: [HANDLER_ID] }]
  const r = await retriever.retrieve(CONVERSATION[2], history, 'after', failing)
  const handler = r.passages.find((p) => p.section.id === HANDLER_ID)
  assert.ok(handler, 'handleRequest is a passage')
  assert.equal(handler.via, 'follow-on')
  assert.ok(handler.rank > PASSAGES, `the search alone ranks it ${handler.rank}`)
})

test('the picked functions are added whole and first, whatever their search rank', async () => {
  const retriever = new Retriever(corpus)
  const rewriter = new ScriptedModel(() => '{"query":"ferry timetable","functions":["handleRequest","dispatch"]}')
  const r = await retriever.retrieve('show me the code that receives a request', [], 'after', rewriter)
  assert.deepEqual(r.passages.slice(0, 2).map((p) => [p.section.id, p.via]), [
    [HANDLER_ID, 'picked function'],
    ['code/server#dispatch', 'picked function'],
  ])
  assert.equal(r.passages[0].section.text, corpus.find((s) => s.id === HANDLER_ID)?.text)
})

const section = (id: string, kind: Kind, text: string): Section => ({ id, kind, file: id, title: id, text })
const flooded: Section[] = [
  ...Array.from({ length: 5 }, (_, i) => section(`code/f#fn${i}`, 'code', 'ferry ferry ferry departures departures')),
  ...Array.from({ length: 5 }, (_, i) => section(`blog/p#s${i}`, 'blog', 'ferry ferry departures departures')),
  ...Array.from({ length: 5 }, (_, i) => section(`docs/d#s${i}`, 'docs', 'ferry departures and other words about the harbour today')),
]
const kinds = (passages: Passage[]) => passages.reduce((n, p) => ({ ...n, [p.section.kind]: (n[p.section.kind] ?? 0) + 1 }), {} as Record<string, number>)

test('caps: at most 2 code and 2 blog passages unless the question asks for code or the blog', async () => {
  const retriever = new Retriever(flooded)
  const plain = kinds((await retriever.retrieve('ferry departures', [], 'after')).passages)
  assert.deepEqual(plain, { code: CODE_CAP, blog: BLOG_CAP, docs: PASSAGES - CODE_CAP - BLOG_CAP })
  const code = kinds((await retriever.retrieve('ferry departures code', [], 'after')).passages)
  assert.ok(code.code > CODE_CAP, JSON.stringify(code))
  const blog = kinds((await retriever.retrieve('ferry departures blog post', [], 'after')).passages)
  assert.ok(blog.blog > BLOG_CAP, JSON.stringify(blog))
})

test('applyCaps keeps order, drops repeats and stops at the total', () => {
  const p = (id: string, kind: Kind): Passage => ({ section: section(id, kind, ''), via: 'search', rank: 1 })
  const out = applyCaps([p('c1', 'code'), p('c1', 'code'), p('c2', 'code'), p('c3', 'code'), p('d1', 'docs'), p('d2', 'docs')], { code: 2, blog: 2 }, 3)
  assert.deepEqual(out.map((x) => x.section.id), ['c1', 'c2', 'd1'])
})

test('before the fix: the questions\' words, no model call, no code indexed, no caps, no follow-on', async () => {
  const retriever = new Retriever(flooded)
  const model = new ScriptedModel(() => '{"query":"x","functions":["fn0"]}')
  const history = [{ question: 'sailings', answer: 'x', cited: ['docs/d#s4'] }]
  const r = await retriever.retrieve('ferry departures', history, 'before', model)
  assert.equal(model.requests.length, 0)
  assert.equal(r.query, 'sailings ferry departures')
  assert.equal(kinds(r.passages).code, undefined)
  assert.equal(kinds(r.passages).blog, 5)
  assert.ok(r.passages.every((p) => p.via === 'search'))
})
