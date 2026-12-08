// The answer step: the answer model sees only the retrieved passages and cites each fact as
// [section-id "exact sentence"]. The citations are then checked in code: a quote must appear word for word in the
// section it names, which must be one of the passages, or the citation is dropped. With no citation left, the answer
// is replaced by the one fixed fallback.
import { ANSWER_MODEL, FALLBACK } from './config.js'
import type { Model } from './model.js'
import type { Turn } from './rewrite.js'
import type { Passage } from './types.js'

export type Citation = { id: string; quote: string }

export type Answer = {
  /** What the person sees: the model's answer without its dropped citations, or the fallback. */
  text: string
  /** The model's reply as it came. */
  raw: string
  kept: Citation[]
  dropped: Citation[]
  fallback: boolean
  /** Ids of the sections the kept citations name, for the next turn's follow-on search. */
  cited: string[]
}

export const ANSWER_SYSTEM = [
  'You answer questions about Ferrylog from the passages in the last message, and from nothing else.',
  'After each fact, cite the passage it comes from as [section-id "sentence"], where sentence is one sentence or one',
  'line of code copied character for character from that passage (backticks and punctuation included, no double',
  'quotes inside it).',
  'When the person asks for code, show the code from a passage in a fenced block, copied exactly, and cite that',
  'passage with its first line of code.',
  `If the passages do not answer the question, reply with exactly: ${FALLBACK}`,
  'Answer in a few sentences.',
].join(' ')

export function passagesBlock(passages: Passage[]): string {
  return passages.map((p) => `<passage id="${p.section.id}" title="${p.section.title}">\n${p.section.text}\n</passage>`).join('\n\n')
}

export function answerMessages(question: string, history: Turn[], passages: Passage[]) {
  const messages: { role: 'user' | 'assistant'; content: string }[] = []
  for (const t of history) messages.push({ role: 'user', content: t.question }, { role: 'assistant', content: t.answer })
  messages.push({ role: 'user', content: `<passages>\n${passagesBlock(passages)}\n</passages>\n\nQuestion: ${question}` })
  return messages
}

const CITATION = /\s?\[([A-Za-z0-9_./#-]+) "([^"\]]+)"\]/g

const squash = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Keeps each citation whose quote is in the named passage word for word (runs of whitespace compared as one space). */
export function checkCitations(raw: string, passages: Passage[]): { text: string; kept: Citation[]; dropped: Citation[] } {
  const byId = new Map(passages.map((p) => [p.section.id, squash(p.section.text)]))
  const kept: Citation[] = []
  const dropped: Citation[] = []
  const text = raw.replace(CITATION, (match, id: string, quote: string) => {
    const body = byId.get(id)
    if (body !== undefined && squash(quote).length > 0 && body.includes(squash(quote))) {
      kept.push({ id, quote })
      return match
    }
    dropped.push({ id, quote })
    return ''
  })
  return { text: text.trim(), kept, dropped }
}

export async function answer(model: Model, question: string, history: Turn[], passages: Passage[]): Promise<Answer> {
  if (passages.length === 0) return { text: FALLBACK, raw: '', kept: [], dropped: [], fallback: true, cited: [] }
  const reply = await model.complete({ model: ANSWER_MODEL, system: ANSWER_SYSTEM, messages: answerMessages(question, history, passages), maxTokens: 4_000 })
  const checked = checkCitations(reply.text, passages)
  if (checked.kept.length === 0) return { text: FALLBACK, raw: reply.text, kept: [], dropped: checked.dropped, fallback: true, cited: [] }
  return { ...checked, raw: reply.text, fallback: false, cited: [...new Set(checked.kept.map((c) => c.id))] }
}
