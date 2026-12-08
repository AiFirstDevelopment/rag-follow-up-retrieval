// What the chat and the demo share: choosing the models, and printing an answer and its trace.
import type { Answer } from '../answer.js'
import { AnthropicModel, Meter, type Model } from '../model.js'
import type { Retrieval } from '../retrieve.js'
import { scriptedAnswerer, scriptedRewriter } from '../scripted.js'

export type Models = { rewriter: Model; answerer: Model; scripted: boolean; meter?: Meter }

/**
 * The offline stand-ins with --scripted, or when no key is set and `requireKey` is false; Claude otherwise. With
 * `requireKey` and no key, it stops with a message.
 */
export function chooseModels(args: string[], requireKey: boolean): Models {
  const scripted = args.includes('--scripted') || (!requireKey && !process.env.ANTHROPIC_API_KEY)
  if (scripted) return { rewriter: scriptedRewriter(), answerer: scriptedAnswerer(), scripted: true }
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('ANTHROPIC_API_KEY is not set. Set it, or add --scripted to run offline with the scripted models.')
    process.exit(1)
  }
  const meter = new Meter(new AnthropicModel())
  return { rewriter: meter, answerer: meter, scripted: false, meter }
}

/** The name of the first function in the answer's first fenced block, 'code' for a block with none, null for no block. */
export function codeShown(text: string): string | null {
  const fence = /```\w*\n([\s\S]*?)```/.exec(text)?.[1]
  if (!fence) return null
  return /function\s+(\w+)/.exec(fence)?.[1] ?? 'code'
}

export function printAnswer(answer: Answer): void {
  console.log(answer.text)
  console.log(answer.fallback ? '(fallback: no citation survived the check)' : `Cited: ${answer.cited.join(', ')}`)
  if (answer.dropped.length) console.log(`Dropped citations: ${answer.dropped.map((c) => `${c.id} "${c.quote}"`).join('; ')}`)
}

export function printTrace(r: Retrieval): void {
  console.log(`  query: ${r.query}${r.rewrite ? ' (rewritten)' : ''}`)
  if (r.rewriteFailed) console.log(`  rewrite failed (${r.rewriteFailed}); searched the plain question`)
  if (r.mode === 'after') {
    console.log(`  code wanted: ${r.codeWanted}, blog wanted: ${r.blogWanted}, picked functions: ${r.rewrite?.functions.join(', ') || 'none'}`)
  }
  console.log('  passages:')
  r.passages.forEach((p, i) => {
    console.log(`   ${String(i + 1).padStart(2)}. ${p.via.padEnd(15)} search rank ${String(p.rank || '-').padStart(3)}  ${p.section.id}`)
  })
}
