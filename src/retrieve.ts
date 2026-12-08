// Retrieval, both ways. 'before' is the search that failed: the questions' words through BM25 over the docs and
// posts, top 8. 'after' adds the fix: the rewrite and the code catalog, the follow-on search within the sections the
// last answer cited, and the caps on code and blog passages.
import { Bm25Index, type Hit } from './bm25.js'
import { buildCatalog, type CatalogEntry } from './catalog.js'
import { BLOG_CAP, CODE_CAP, FOLLOW_ON_PASSAGES, PASSAGES, REWRITE_TIMEOUT_MS } from './config.js'
import type { Model } from './model.js'
import { asksAboutBlog, codeWanted, needsRewrite, rewrite, type Rewrite, type Turn } from './rewrite.js'
import type { Mode, Passage, Section, Via } from './types.js'
import { rrf, type VectorIndex } from './vector.js'

export type Retrieval = {
  mode: Mode
  /** What was searched: the rewritten query, or the questions' words. */
  query: string
  rewrite?: Rewrite
  /** Why the rewrite was not used, when it was tried and failed. */
  rewriteFailed?: string
  codeWanted: boolean
  blogWanted: boolean
  /** The passages for the answer prompt, in order. */
  passages: Passage[]
  /** The search's ranked list (BM25, or fused with vectors), for --trace. */
  ranked: { section: Section; rank: number }[]
}

export type RetrieverOptions = {
  /** Optional vector search; when given, its ranks are fused with BM25's by reciprocal rank fusion. */
  vectors?: VectorIndex
  rewriteTimeoutMs?: number
}

export class Retriever {
  readonly index: Bm25Index
  readonly catalog: CatalogEntry[]
  private readonly byId: Map<string, Section>
  /** Before the fix, the code was not indexed. */
  private readonly textOnly: ReadonlySet<string>

  constructor(readonly sections: Section[], private readonly options: RetrieverOptions = {}) {
    this.index = new Bm25Index(sections)
    this.catalog = buildCatalog(sections)
    this.byId = new Map(sections.map((s) => [s.id, s]))
    this.textOnly = new Set(sections.filter((s) => s.kind !== 'code').map((s) => s.id))
  }

  /** Section ids best first: BM25's, fused with the vector search's when there is one. */
  async rank(query: string, within?: ReadonlySet<string>): Promise<{ section: Section; rank: number }[]> {
    const bm25 = this.index.search(query, within).map((h: Hit) => h.section.id)
    const ids = this.options.vectors
      ? rrf([bm25, await this.options.vectors.search(query, 50, within)]).map((r) => r.id)
      : bm25
    return ids.map((id, i) => ({ section: this.byId.get(id) as Section, rank: i + 1 }))
  }

  async retrieve(question: string, history: Turn[], mode: Mode, rewriter?: Model): Promise<Retrieval> {
    const previous = history[history.length - 1]
    const plainQuery = previous ? `${previous.question} ${question}` : question
    if (mode === 'before') {
      const ranked = await this.rank(plainQuery, this.textOnly)
      return {
        mode, query: plainQuery, codeWanted: false, blogWanted: false, ranked,
        passages: ranked.slice(0, PASSAGES).map((r) => ({ section: r.section, via: 'search' as Via, rank: r.rank })),
      }
    }

    const wantCode = codeWanted(question, history)
    const wantBlog = asksAboutBlog(question) || (!!previous && asksAboutBlog(previous.question))
    let query = plainQuery
    let rewritten: Rewrite | undefined
    let rewriteFailed: string | undefined
    if (rewriter && needsRewrite(question, history)) {
      const result = await rewrite(rewriter, question, history, wantCode ? this.catalog : [], this.options.rewriteTimeoutMs ?? REWRITE_TIMEOUT_MS)
      if (result.ok) {
        rewritten = result.rewrite
        query = result.rewrite.query
      } else rewriteFailed = result.reason
    }

    const ranked = await this.rank(query)
    const rankOf = new Map(ranked.map((r) => [r.section.id, r.rank]))
    const candidates: Passage[] = []
    for (const name of rewritten?.functions ?? []) {
      const entry = this.catalog.find((c) => c.name === name)
      if (entry) candidates.push({ section: this.byId.get(entry.id) as Section, via: 'picked function', rank: rankOf.get(entry.id) ?? 0 })
    }
    const cited = new Set((previous?.cited ?? []).filter((id) => this.byId.has(id)))
    if (cited.size) {
      for (const r of (await this.rank(query, cited)).slice(0, FOLLOW_ON_PASSAGES)) {
        candidates.push({ section: r.section, via: 'follow-on', rank: rankOf.get(r.section.id) ?? 0 })
      }
    }
    for (const r of ranked) candidates.push({ section: r.section, via: 'search', rank: r.rank })

    return {
      mode, query, rewrite: rewritten, rewriteFailed, codeWanted: wantCode, blogWanted: wantBlog, ranked,
      passages: applyCaps(candidates, { code: wantCode ? Infinity : CODE_CAP, blog: wantBlog ? Infinity : BLOG_CAP }),
    }
  }
}

/** Keeps candidates in order, each section once, at most `limits.code` code and `limits.blog` blog passages, `total` in all. */
export function applyCaps(candidates: Passage[], limits: { code: number; blog: number }, total = PASSAGES): Passage[] {
  const out: Passage[] = []
  const seen = new Set<string>()
  const count = { code: 0, blog: 0, docs: 0 }
  for (const p of candidates) {
    if (out.length >= total) break
    if (seen.has(p.section.id)) continue
    const kind = p.section.kind
    if ((kind === 'code' || kind === 'blog') && count[kind] >= limits[kind]) continue
    seen.add(p.section.id)
    count[kind]++
    out.push(p)
  }
  return out
}
