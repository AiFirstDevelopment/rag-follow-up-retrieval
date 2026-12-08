// Scripted models: deterministic stand-ins for Haiku and Sonnet, so the tests, `npm run demo -- --scripted` and
// `npm run chat -- --scripted` run offline with no key. They answer from the prompt they are given, the way the real
// models are asked to, with simple word overlap instead of judgement. They show what retrieval hands the models;
// they say nothing about how well the real models answer (that is the eval's job).
import { FALLBACK } from './config.js'
import type { Model, ModelReply, ModelRequest } from './model.js'
import { asksForCode } from './rewrite.js'

/** A model whose reply is whatever `reply` returns for the request; every request is kept in `requests`. */
export class ScriptedModel implements Model {
  readonly requests: ModelRequest[] = []
  constructor(private readonly reply: (request: ModelRequest) => string | Promise<string>) {}

  async complete(request: ModelRequest): Promise<ModelReply> {
    this.requests.push(request)
    const text = await this.reply(request)
    return { text, inputTokens: Math.ceil(JSON.stringify(request.messages).length / 4), outputTokens: Math.ceil(text.length / 4) }
  }
}

const STOP = new Set('a an and are as at be but by can do does for from how i in is it its me my not of on or so that the this to want what when where which who why with you your see show shows example'.split(' '))

/** Content words, lowercase, a trailing "s" removed: "gets requests" -> get, request. */
export function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w))
}

const overlap = (a: string[], b: string[]) => {
  const set = new Set(b)
  return new Set(a.filter((w) => set.has(w))).size
}

/** Stand-in for the rewrite: the question's words plus the earlier questions', and the catalog functions that share two or more words with them. */
export function scriptedRewriter(): ScriptedModel {
  return new ScriptedModel((request) => {
    const prompt = request.messages[request.messages.length - 1].content
    const last = /Last question: (.*)/.exec(prompt)?.[1] ?? ''
    const earlier = [...prompt.matchAll(/Question \d+: (.*)/g)].map((m) => m[1])
    const subject = words([...earlier, last].join(' '))
    const query = [...new Set(subject)].join(' ')
    const catalog = [...prompt.matchAll(/^(\w+) \(([^)]+)\): (.*)$/gm)].map((m) => ({ name: m[1], text: `${m[1]} ${m[3]}` }))
    const lastWords = words(`${earlier.at(-1) ?? ''} ${last}`)
    const functions = catalog
      .map((c) => ({ name: c.name, score: overlap(lastWords, words(c.text)) }))
      .filter((c) => c.score >= 2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map((c) => c.name)
    return JSON.stringify({ query, functions })
  })
}

type ParsedPassage = { id: string; text: string }

export function parsePassages(content: string): ParsedPassage[] {
  return [...content.matchAll(/<passage id="([^"]+)" title="[^"]*">\n([\s\S]*?)\n<\/passage>/g)].map((m) => ({ id: m[1], text: m[2] }))
}

/** The code a passage holds: a code section whole, or the first fenced block of a Markdown passage. */
function codeOf(p: ParsedPassage): string | null {
  if (p.id.startsWith('code/')) return p.text
  return /```\w*\n([\s\S]*?)\n```/.exec(p.text)?.[1] ?? null
}

/**
 * Stand-in for the answer model. Asked for code, it shows the first passage that holds code and cites its first
 * `export` line (or first line). Otherwise it quotes the first sentence of the passage that shares the most words with
 * the question, if it shares at least two. Else the fallback.
 */
export function scriptedAnswerer(): ScriptedModel {
  return new ScriptedModel((request) => {
    const last = request.messages[request.messages.length - 1].content
    const question = /\nQuestion: ([\s\S]*)$/.exec(last)?.[1] ?? ''
    const earlier = request.messages.filter((m) => m.role === 'user').slice(0, -1).at(-1)?.content ?? ''
    const passages = parsePassages(last)
    if (asksForCode(question) || asksForCode(earlier)) {
      for (const p of passages) {
        const code = codeOf(p)
        if (!code) continue
        const line = code.split('\n').find((l) => l.startsWith('export')) ?? code.split('\n')[0]
        return `This code from ${p.id} shows it:\n\n\`\`\`ts\n${code}\n\`\`\`\n\n[${p.id} "${line.trim()}"]`
      }
      return FALLBACK
    }
    const q = words(question)
    const best = passages
      .map((p) => ({ p, score: overlap(q, words(p.text)) }))
      .sort((a, b) => b.score - a.score)[0]
    if (!best || best.score < 2) return FALLBACK
    const sentence = best.p.text.split(/(?<=\.)\s+/).find((s) => !s.startsWith('```') && !s.includes('"')) ?? ''
    return sentence ? `${sentence} [${best.p.id} "${sentence}"]` : FALLBACK
  })
}
