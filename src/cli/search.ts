// npm run search -- "<query>": the BM25 ranks of every section the query's words match, over the whole index (docs,
// blog posts and code), with every code section's rank, so you can see where the code lands.
import { Bm25Index } from '../bm25.js'
import { loadCorpus } from '../corpus.js'

const query = process.argv.slice(2).join(' ').trim()
if (!query) {
  console.error('Usage: npm run search -- "how does the server get a request"')
  process.exit(1)
}
const sections = loadCorpus()
const hits = new Bm25Index(sections).search(query)
console.log(`BM25 for: ${query}`)
console.log(`${sections.length} sections indexed, ${hits.length} match at least one word.\n`)
const row = (rank: string, score: string, kind: string, id: string) => `${rank.padStart(4)}  ${score.padStart(6)}  ${kind.padEnd(5)}  ${id}`
console.log(row('rank', 'score', 'kind', 'section'))
for (const h of hits.slice(0, 15)) console.log(row(String(h.rank), h.score.toFixed(2), h.section.kind, h.section.id))
const code = sections.filter((s) => s.kind === 'code')
console.log(`\nCode sections (${code.length}):`)
for (const s of code) {
  const hit = hits.find((h) => h.section.id === s.id)
  console.log(row(hit ? String(hit.rank) : '-', hit ? hit.score.toFixed(2) : 'none', 'code', s.id))
}
