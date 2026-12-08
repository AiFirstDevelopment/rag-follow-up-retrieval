// npm run demo: the three-question conversation, before the fix and after it, then a table. With ANTHROPIC_API_KEY
// set it calls Claude; without it, or with --scripted, it uses the offline stand-ins.
import { Chatbot } from '../chatbot.js'
import { CONVERSATION, HANDLER_ID } from '../conversation.js'
import type { Mode } from '../types.js'
import { chooseModels, codeShown, printAnswer, printTrace } from './shared.js'

const args = process.argv.slice(2)
const models = chooseModels(args, false)
console.log(models.scripted
  ? 'Scripted models (offline): the retrieval is real; the answers come from a word-overlap stand-in for Claude.'
  : 'Claude: claude-haiku-5-5 for the rewrite, claude-sonnet-5-5 for the answers.')

const rows: string[][] = []
for (const mode of ['before', 'after'] as Mode[]) {
  console.log(`\n=== ${mode} the fix ===`)
  const bot = new Chatbot({ mode, rewriter: models.rewriter, answerer: models.answerer })
  for (const [i, question] of CONVERSATION.entries()) {
    console.log(`\nQ${i + 1}: ${question}`)
    const { answer, retrieval } = await bot.ask(question)
    printTrace(retrieval)
    printAnswer(answer)
    const handler = retrieval.passages.find((p) => p.section.id === HANDLER_ID)
    rows.push([
      `Q${i + 1}`, mode, answer.fallback ? 'fallback' : 'answered', codeShown(answer.text) ?? '-',
      handler ? `yes, ${handler.via}${handler.rank ? ` (search rank ${handler.rank})` : ''}` : 'no',
      answer.cited.join(', ') || '-',
    ])
  }
}

const head = ['Turn', 'Mode', 'Result', 'Code shown', 'handleRequest in the prompt', 'Cited']
const widths = head.map((h, c) => Math.max(h.length, ...rows.map((r) => r[c].length)))
const line = (cells: string[]) => `| ${cells.map((cell, c) => cell.padEnd(widths[c])).join(' | ')} |`
console.log(`\n${line(head)}\n|${widths.map((w) => '-'.repeat(w + 2)).join('|')}|`)
for (const row of rows.sort((a, b) => a[0].localeCompare(b[0]))) console.log(line(row))
if (models.meter) console.log(`\nSpent: $${models.meter.spent.toFixed(4)} in ${models.meter.calls} calls.`)
