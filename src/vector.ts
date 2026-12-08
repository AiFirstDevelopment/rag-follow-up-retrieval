// Optional vector search, off by default. Give the pipeline an Embedder and its results are fused with BM25's by
// reciprocal rank fusion.
import { RRF_K } from './config.js'
import type { Section } from './types.js'

/** Anything that turns texts into vectors: an embeddings API, a local model. One vector per text, same order. */
export type Embedder = { embed(texts: string[]): Promise<number[][]> }

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0
}

export class VectorIndex {
  private constructor(private readonly embedder: Embedder, private readonly rows: { section: Section; vector: number[] }[]) {}

  static async build(sections: Section[], embedder: Embedder): Promise<VectorIndex> {
    const vectors = await embedder.embed(sections.map((s) => `${s.title}\n${s.text}`))
    return new VectorIndex(embedder, sections.map((section, i) => ({ section, vector: vectors[i] })))
  }

  /** Section ids, nearest first. */
  async search(query: string, limit: number, within?: ReadonlySet<string>): Promise<string[]> {
    const [q] = await this.embedder.embed([query])
    return this.rows
      .filter((r) => !within || within.has(r.section.id))
      .map((r) => ({ id: r.section.id, score: cosine(q, r.vector) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((r) => r.id)
  }
}

/**
 * Reciprocal rank fusion: each list is ids best first; an id's fused score is the sum over the lists of
 * 1 / (k + its rank in that list), rank counted from 1. Returns ids, best first.
 */
export function rrf(lists: string[][], k = RRF_K): { id: string; score: number }[] {
  const scores = new Map<string, number>()
  for (const list of lists) list.forEach((id, i) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + i + 1)))
  return [...scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}
