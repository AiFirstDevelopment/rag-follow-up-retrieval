import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Retriever } from '../src/retrieve.js'
import type { Section } from '../src/types.js'
import { cosine, rrf, VectorIndex, type Embedder } from '../src/vector.js'

test('reciprocal rank fusion sums 1 / (60 + rank) over the lists', () => {
  const fused = rrf([['a', 'b', 'c'], ['c', 'a']])
  const score = Object.fromEntries(fused.map((f) => [f.id, f.score]))
  assert.equal(score.a, 1 / 61 + 1 / 62)
  assert.equal(score.b, 1 / 62)
  assert.equal(score.c, 1 / 63 + 1 / 61)
  assert.deepEqual(fused.map((f) => f.id), ['a', 'c', 'b'])
})

test('a section near the top of both lists beats one at the top of only one', () => {
  const fused = rrf([['solo', 'both'], ['both', 'x', 'y']])
  assert.equal(fused[0].id, 'both')
})

test('the constant k changes how much the top ranks weigh', () => {
  assert.equal(rrf([['a']], 0)[0].score, 1)
  assert.equal(rrf([['a']])[0].score, 1 / 61)
})

/** Maps a few words to dimensions; "boat" and "ferry" share one, as an embedding would place them close. */
const embedder: Embedder = {
  async embed(texts) {
    const dims: Record<string, number> = { ferry: 0, boat: 0, fare: 1, ticket: 1, token: 2 }
    return texts.map((t) => {
      const v = [0, 0, 0]
      for (const w of t.toLowerCase().match(/[a-z]+/g) ?? []) if (w in dims) v[dims[w]]++
      return v
    })
  },
}

test('with an Embedder, the retriever fuses vector ranks with BM25, so a section with no matching word can be found', async () => {
  assert.equal(cosine([1, 0], [1, 0]), 1)
  const sections: Section[] = [
    { id: 'docs/a#ferry', kind: 'docs', file: 'docs/a.md', title: 'Sailings', text: 'The ferry leaves at noon.' },
    { id: 'docs/a#token', kind: 'docs', file: 'docs/a.md', title: 'Tokens', text: 'A token lasts one hour.' },
  ]
  const plain = new Retriever(sections)
  assert.deepEqual(await plain.rank('boat'), [])
  const vectors = await VectorIndex.build(sections, embedder)
  const fused = new Retriever(sections, { vectors })
  assert.equal((await fused.rank('boat'))[0].section.id, 'docs/a#ferry')
})
