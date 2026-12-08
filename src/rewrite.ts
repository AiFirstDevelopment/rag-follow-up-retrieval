// The rewrite: before searching, a small model turns a follow-up, or a question that asks for code, into one
// standalone search query, and when code is wanted picks up to two functions from the code catalog. Any failure
// (an error, a timeout, a reply that does not parse) returns null, and the pipeline searches with the plain question.
import { type CatalogEntry, catalogText } from './catalog.js'
import { MAX_PICKED_FUNCTIONS, REWRITE_MODEL, REWRITE_TIMEOUT_MS } from './config.js'
import type { Model } from './model.js'

export type Turn = { question: string; answer: string; cited: string[] }
export type Rewrite = { query: string; functions: string[] }

export const REWRITE_SCHEMA = {
  type: 'object',
  properties: {
    query: { type: 'string', description: 'One standalone search query, in the words the documents would use.' },
    functions: { type: 'array', items: { type: 'string' }, description: 'Up to two function names from the catalog, or none.' },
  },
  required: ['query', 'functions'],
  additionalProperties: false,
}

export function asksForCode(text: string): boolean {
  return /\b(code|snippets?|source|functions?|implementation|handler)\b/i.test(text)
}

export function asksAboutBlog(text: string): boolean {
  return /\b(blog|posts?|articles?)\b/i.test(text)
}

/** Code is wanted when the question asks for it, or the question before it did (a complaint about the code shown). */
export function codeWanted(question: string, history: Turn[]): boolean {
  return asksForCode(question) || (history.length > 0 && asksForCode(history[history.length - 1].question))
}

/** A follow-up, or a question that asks for code, is rewritten; a first question that does not is searched as it is. */
export function needsRewrite(question: string, history: Turn[]): boolean {
  return history.length > 0 || asksForCode(question)
}

/** Reads the model's JSON. Keeps only names that are in the catalog, at most two. Null when it does not parse. */
export function parseRewrite(text: string, catalog: CatalogEntry[]): Rewrite | null {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  const v = value as { query?: unknown; functions?: unknown }
  if (typeof v?.query !== 'string' || !v.query.trim() || !Array.isArray(v.functions)) return null
  const known = new Set(catalog.map((c) => c.name))
  const functions = [...new Set(v.functions.filter((f): f is string => typeof f === 'string' && known.has(f)))]
  return { query: v.query.trim(), functions: functions.slice(0, MAX_PICKED_FUNCTIONS) }
}

export const REWRITE_SYSTEM = [
  'You prepare a search over a set of documents: documentation pages, blog posts and the source code of one server.',
  'Given a conversation and its last question, write one standalone search query that says what the last question',
  'is looking for, with the subject words from earlier turns filled in, in the words the documents would use.',
  'If a code catalog is given and the question wants code, put in "functions" the names (at most two) of the',
  'functions whose code answers it; otherwise "functions" is an empty list. Never invent a name.',
].join(' ')

export function rewritePrompt(question: string, history: Turn[], catalog: CatalogEntry[]): string {
  const turns = history.map((t, i) => `Question ${i + 1}: ${t.question}\nAnswer ${i + 1}: ${t.answer.slice(0, 600)}`).join('\n\n')
  return [
    turns ? `Conversation so far:\n${turns}` : 'No earlier turns.',
    `Last question: ${question}`,
    catalog.length ? `Code catalog (name (file): what it does):\n${catalogText(catalog)}` : 'No code catalog: return "functions": [].',
  ].join('\n\n')
}

export type RewriteResult = { ok: true; rewrite: Rewrite } | { ok: false; reason: string }

export async function rewrite(model: Model, question: string, history: Turn[], catalog: CatalogEntry[], timeoutMs = REWRITE_TIMEOUT_MS): Promise<RewriteResult> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new Error(`timed out after ${timeoutMs} ms`))
    }, timeoutMs)
  })
  try {
    const reply = await Promise.race([
      model.complete({
        model: REWRITE_MODEL,
        system: REWRITE_SYSTEM,
        messages: [{ role: 'user', content: rewritePrompt(question, history, catalog) }],
        maxTokens: 1_000,
        schema: REWRITE_SCHEMA,
        signal: controller.signal,
      }),
      timeout,
    ])
    const parsed = parseRewrite(reply.text, catalog)
    return parsed ? { ok: true, rewrite: parsed } : { ok: false, reason: 'the reply did not parse' }
  } catch (error) {
    return { ok: false, reason: (error as Error).message }
  } finally {
    clearTimeout(timer)
  }
}
