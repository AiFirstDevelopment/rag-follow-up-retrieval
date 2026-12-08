// The golden set's shape, its loading and checking, and the scoring of one turn. No model here: the tests use it too.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Answer } from '../src/answer.js'
import type { Section } from '../src/types.js'

export type Expect = {
  /** true: a real answer is expected; false: the fallback is. */
  answered: boolean
  /** At least one cited section must match one of these: an id, or a prefix ending in "#" (any section of that file). */
  must_cite?: string[]
  /** The answer's fenced code must define one of these functions. */
  shows_code?: string[]
}

/** The answer a turn had when the conversation really happened. Given, the later turns see it in the history in place of
 * the answer the run got, so a follow-up is asked after what it was really a reply to. */
export type Replay = { answer: string; cited: string[] }

export type GoldenCase = { id: string; note?: string; turns: { question: string; expect: Expect; replay?: Replay }[] }

export const GOLDEN_PATH = fileURLToPath(new URL('../../evals/golden.jsonl', import.meta.url))

export function loadGolden(path = GOLDEN_PATH): GoldenCase[] {
  return readFileSync(path, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as GoldenCase)
}

const matches = (id: string, pattern: string) => (pattern.endsWith('#') ? id.startsWith(pattern) : id === pattern)

/** Problems with the golden set against the corpus: duplicate ids, must_cite entries that name no section. */
export function checkGolden(cases: GoldenCase[], sections: Section[]): string[] {
  const problems: string[] = []
  const ids = new Set<string>()
  for (const c of cases) {
    if (ids.has(c.id)) problems.push(`duplicate case id ${c.id}`)
    ids.add(c.id)
    for (const t of c.turns) {
      for (const p of t.expect.must_cite ?? []) if (!sections.some((s) => matches(s.id, p))) problems.push(`${c.id}: no section matches ${p}`)
      for (const id of t.replay?.cited ?? []) if (!sections.some((s) => s.id === id)) problems.push(`${c.id}: the replayed answer cites ${id}, which is no section`)
      for (const f of t.expect.shows_code ?? []) if (!sections.some((s) => s.name === f)) problems.push(`${c.id}: no function ${f}`)
    }
  }
  return problems
}

export type Score = {
  answered: boolean
  answered_ok: boolean
  must_cite: boolean | null
  /** Every citation the model wrote was found word for word in its section (none dropped). Null for a fallback. */
  quotes_verified: boolean | null
  shows_code: boolean | null
  pass: boolean
}

/** The functions defined in the answer's fenced code blocks. */
export function functionsShown(text: string): string[] {
  const fences = [...text.matchAll(/```\w*\n([\s\S]*?)```/g)].map((m) => m[1]).join('\n')
  return [...fences.matchAll(/function\s+(\w+)/g)].map((m) => m[1])
}

export function scoreTurn(expect: Expect, answer: Answer): Score {
  const answered = !answer.fallback
  const answered_ok = answered === expect.answered
  const must_cite = expect.must_cite ? answer.cited.some((id) => expect.must_cite!.some((p) => matches(id, p))) : null
  const quotes_verified = answered ? answer.dropped.length === 0 : null
  const shown = functionsShown(answer.text)
  const shows_code = expect.shows_code ? expect.shows_code.some((f) => shown.includes(f)) : null
  const pass = answered_ok && must_cite !== false && quotes_verified !== false && shows_code !== false
  return { answered, answered_ok, must_cite, quotes_verified, shows_code, pass }
}
