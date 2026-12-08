// BM25 over the sections' titles and text. Words are lowercase runs of letters and digits; an identifier such as
// handleRequest is one word, "handlerequest", which no question contains. That is why code ranks low.
import { BM25_B, BM25_K1 } from './config.js'
import type { Section } from './types.js'

const STOPWORDS = new Set(
  'a an and are as at be but by can do does for from how i in is it its me my of on or so that the this to want what when where which who why with you your'.split(' '),
)

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !STOPWORDS.has(w))
}

export type Hit = { section: Section; score: number; rank: number }

export class Bm25Index {
  private readonly docs: { section: Section; tf: Map<string, number>; length: number }[]
  private readonly df = new Map<string, number>()
  private readonly avgLength: number

  constructor(readonly sections: Section[]) {
    this.docs = sections.map((section) => {
      const words = tokenize(`${section.title}\n${section.text}`)
      const tf = new Map<string, number>()
      for (const w of words) tf.set(w, (tf.get(w) ?? 0) + 1)
      for (const w of tf.keys()) this.df.set(w, (this.df.get(w) ?? 0) + 1)
      return { section, tf, length: words.length }
    })
    this.avgLength = this.docs.reduce((sum, d) => sum + d.length, 0) / Math.max(1, this.docs.length)
  }

  private idf(word: string): number {
    const n = this.docs.length
    const df = this.df.get(word) ?? 0
    return Math.log(1 + (n - df + 0.5) / (df + 0.5))
  }

  /**
   * Every section with a score above zero, best first, ranked from 1. `within` limits the candidates to those ids
   * (the word statistics stay the whole index's).
   */
  search(query: string, within?: ReadonlySet<string>): Hit[] {
    const words = [...new Set(tokenize(query))]
    const hits: Hit[] = []
    for (const doc of this.docs) {
      if (within && !within.has(doc.section.id)) continue
      let score = 0
      for (const w of words) {
        const f = doc.tf.get(w)
        if (!f) continue
        score += this.idf(w) * ((f * (BM25_K1 + 1)) / (f + BM25_K1 * (1 - BM25_B + (BM25_B * doc.length) / this.avgLength)))
      }
      if (score > 0) hits.push({ section: doc.section, score, rank: 0 })
    }
    hits.sort((a, b) => b.score - a.score || a.section.id.localeCompare(b.section.id))
    hits.forEach((h, i) => (h.rank = i + 1))
    return hits
  }
}
